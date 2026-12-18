import { Router, Request, Response } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { PrismaClient } from '@prisma/client';
import { createClient } from 'redis';
import { MinioStorageAdapter } from '../infrastructure/adapters/MinioStorageAdapter';
import {
  getProductQuantityRule,
  validateQuantityForRule,
} from '../utils/quantityRules';
import { calculateBillBookPricing } from '../utils/billBookPricing';

const router = Router();
const prisma = new PrismaClient();
const storageAdapter = new MinioStorageAdapter();

// 7-day sliding TTL in seconds (604,800s)
const CART_TTL_SECONDS = 7 * 24 * 60 * 60;

// Initialize dedicated Redis client for cart operations
const redisUrl = process.env.REDIS_URL || 'redis://redis:6379';
export const redisClient = createClient({
  url: redisUrl,
  socket: {
    reconnectStrategy: (retries) => Math.min(retries * 50, 1000),
  },
});
redisClient.connect().catch((err) => {
  console.error('[Cart Redis] Connection error:', err);
});

export async function ensureRedisConnected(): Promise<boolean> {
  if (redisClient.isOpen) return true;
  try {
    await redisClient.connect();
    return true;
  } catch (err) {
    console.error('[Cart Redis] Connection retry failed:', err);
    return false;
  }
}

export interface CartItem {
  id: string;
  productId: string;
  sku?: string | null;
  productSlug: string;
  productName: string;
  category: string;
  quantity: number;
  minQuantity?: number;
  quantityStep?: number;
  options: Record<string, string>;
  unitPrice: number;
  total: number;
  priceBreakdown: Record<string, number>;
  artworkFileId: string;
  backArtworkFileId?: string | null;
  addedAt: string;
  updatedAt: string;
}

export interface CartData {
  items: CartItem[];
  subtotal: number;
  itemCount: number;
  updatedAt: string;
}

// Key format per directive: cart:{sessionId} or cart:{customerId}
export function getCartKey(req: Request): string {
  if (req.session && (req.session as any).customerId) {
    return `cart:${(req.session as any).customerId}`;
  }
  return `cart:${req.sessionID}`;
}

export async function loadCart(cartKey: string): Promise<CartItem[]> {
  await ensureRedisConnected();
  if (!redisClient.isOpen) return [];
  try {
    const raw = await redisClient.get(cartKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveCart(cartKey: string, items: CartItem[]): Promise<CartData> {
  const subtotal = Math.round(items.reduce((sum, item) => sum + item.total, 0) * 100) / 100;
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const updatedAt = new Date().toISOString();

  await ensureRedisConnected();
  if (redisClient.isOpen) {
    await redisClient.set(cartKey, JSON.stringify(items), { EX: CART_TTL_SECONDS });
  }

  return {
    items,
    subtotal,
    itemCount,
    updatedAt,
  };
}

export async function clearCartKey(cartKey: string): Promise<void> {
  await ensureRedisConnected();
  if (redisClient.isOpen) {
    await redisClient.del(cartKey);
  }
}

export function calculateCartTotals(items: CartItem[]): CartData {
  const normalizedItems = items.map((item) => {
    const rule = getProductQuantityRule({
      sku: item.sku,
      productSlug: item.productSlug,
      category: item.category,
      minQuantity: item.minQuantity,
      quantityStep: item.quantityStep,
    });
    return {
      ...item,
      minQuantity: rule.minQuantity,
      quantityStep: rule.step,
      backArtworkFileId: item.backArtworkFileId ?? null,
    };
  });
  const subtotal = Math.round(normalizedItems.reduce((sum, item) => sum + item.total, 0) * 100) / 100;
  const itemCount = normalizedItems.reduce((sum, item) => sum + item.quantity, 0);
  return {
    items: normalizedItems,
    subtotal,
    itemCount,
    updatedAt: normalizedItems.length > 0 ? normalizedItems[normalizedItems.length - 1].updatedAt : new Date().toISOString(),
  };
}

// Server-side authoritative pricing engine
export async function calculateItemPrice(
  productIdOrSlug: string,
  quantity: number,
  options: Record<string, string> = {}
): Promise<{
  product: any;
  unitPrice: number;
  total: number;
  priceBreakdown: Record<string, number>;
}> {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productIdOrSlug);

  const product = await prisma.product.findFirst({
    where: isUuid ? { id: productIdOrSlug } : { slug: productIdOrSlug },
    include: {
      variants: true,
      quantityTiers: true,
    },
  });

  if (!product) {
    throw new Error('PRODUCT_NOT_FOUND');
  }

  const baseTiers = product.quantityTiers.filter((t) => t.variant_option_id === null);
  if (baseTiers.length === 0) {
    throw new Error('NO_PRICING_TIERS_CONFIGURED');
  }

  const rule = getProductQuantityRule(
    { sku: product.sku, slug: product.slug, category: product.category },
    baseTiers.map((t) => t.min_quantity),
  );
  const validation = validateQuantityForRule(quantity, rule);
  if (!validation.valid) {
    throw new Error(`INVALID_QUANTITY: ${validation.error}`);
  }

  if (product.sku === 'BILL_BOOK') {
    const billBookResult = calculateBillBookPricing(quantity, options);
    return {
      product,
      unitPrice: billBookResult.unit_price,
      total: billBookResult.total,
      priceBreakdown: billBookResult.breakdown,
    };
  }

  const sortedTiers = [...baseTiers].sort((a, b) => b.min_quantity - a.min_quantity);
  const baseTier = sortedTiers.find((t) => quantity >= t.min_quantity) || sortedTiers[sortedTiers.length - 1];

  let unitPrice = Number(baseTier.unit_price);
  const breakdown: Record<string, number> = {
    base_tier: unitPrice,
  };

  for (const [axis, value] of Object.entries(options)) {
    const variantOpt = product.variants.find((v) => v.axis === axis && v.value === value);
    if (!variantOpt) {
      throw new Error(`INVALID_OPTION: Option ${axis}=${value} is not valid for product ${product.slug}`);
    }

    const variantTier = product.quantityTiers.find(
      (t) => t.variant_option_id === variantOpt.id && t.min_quantity === baseTier.min_quantity
    );

    let delta = 0;
    if (variantTier) {
      delta = Number(variantTier.unit_price) - Number(baseTier.unit_price);
    } else {
      delta = Number(variantOpt.price_delta);
    }

    delta = Math.round(delta * 100) / 100;
    unitPrice += delta;
    breakdown[`variant_${axis}`] = delta;
  }

  unitPrice = Math.round(unitPrice * 100) / 100;
  const total = Math.round(unitPrice * quantity * 100) / 100;

  return {
    product,
    unitPrice,
    total,
    priceBreakdown: breakdown,
  };
}

// Guest-to-Customer Cart Merging
export async function mergeGuestCart(guestSessionId: string, customerId: string): Promise<void> {
  if (!guestSessionId || !customerId) return;
  const guestKey = `cart:${guestSessionId}`;
  const customerKey = `cart:${customerId}`;

  const guestItems = await loadCart(guestKey);
  if (!guestItems || guestItems.length === 0) return;

  const customerItems = await loadCart(customerKey);

  for (const gItem of guestItems) {
    const existingIndex = customerItems.findIndex(
      (cItem) =>
        cItem.productId === gItem.productId &&
        cItem.artworkFileId === gItem.artworkFileId &&
        (cItem.backArtworkFileId || null) === (gItem.backArtworkFileId || null) &&
        JSON.stringify(cItem.options) === JSON.stringify(gItem.options)
    );

    if (existingIndex !== -1) {
      const mergedQty = customerItems[existingIndex].quantity + gItem.quantity;
      const pricing = await calculateItemPrice(
        customerItems[existingIndex].productId,
        mergedQty,
        customerItems[existingIndex].options
      );
      customerItems[existingIndex].quantity = mergedQty;
      customerItems[existingIndex].unitPrice = pricing.unitPrice;
      customerItems[existingIndex].total = pricing.total;
      customerItems[existingIndex].priceBreakdown = pricing.priceBreakdown;
      customerItems[existingIndex].updatedAt = new Date().toISOString();
    } else {
      const pricing = await calculateItemPrice(gItem.productId, gItem.quantity, gItem.options);
      customerItems.push({
        ...gItem,
        id: crypto.randomUUID(),
        backArtworkFileId: gItem.backArtworkFileId ?? null,
        unitPrice: pricing.unitPrice,
        total: pricing.total,
        priceBreakdown: pricing.priceBreakdown,
        updatedAt: new Date().toISOString(),
      });
    }
  }

  await saveCart(customerKey, customerItems);
  await redisClient.del(guestKey);
}

// -------------------------------------------------------------
// ROUTES
// -------------------------------------------------------------

router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    if (!(req.session as any).cartVisited) {
      (req.session as any).cartVisited = true;
    }

    const cartKey = getCartKey(req);
    const items = await loadCart(cartKey);

    if (items.length > 0) {
      await redisClient.expire(cartKey, CART_TTL_SECONDS);
    }

    res.status(200).json(calculateCartTotals(items));
  } catch (err: any) {
    console.error('[GET /cart Error]', err);
    res.status(500).json({ error: 'Failed to retrieve cart' });
  }
});

const addItemSchema = z.object({
  productId: z.string().min(1, 'productId is required'),
  quantity: z
    .number()
    .int('quantity must be an integer')
    .positive('Quantity must be positive'),
  options: z.record(z.string(), z.string()).optional().default({}),
  artworkFileId: z.string().optional().default(''),
  backArtworkFileId: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .optional()
    .transform((v) => v || null),
});

router.post('/items', async (req: Request, res: Response): Promise<void> => {
  try {
    if (!(req.session as any).cartVisited) {
      (req.session as any).cartVisited = true;
    }

    const parseResult = addItemSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: 'Validation error', details: parseResult.error.flatten() });
      return;
    }

    const { productId, quantity, options, artworkFileId, backArtworkFileId } = parseResult.data;

    let pricing;
    try {
      pricing = await calculateItemPrice(productId, quantity, options);
    } catch (pricingErr: any) {
      if (pricingErr.message === 'PRODUCT_NOT_FOUND') {
        res.status(404).json({ error: 'Product not found' });
        return;
      }
      res.status(400).json({ error: pricingErr.message });
      return;
    }

    const requiresArtwork = (pricing.product.spec as any)?.requiresArtwork !== false;
    const resolvedArtworkFileId = artworkFileId?.trim() || (requiresArtwork ? '' : 'NO_ARTWORK_REQUIRED');

    const bucketName = process.env.MINIO_BUCKET || 'pixeltopieces';
    if (requiresArtwork) {
      if (!resolvedArtworkFileId) {
        res.status(400).json({ error: 'artworkFileId is required for this product' });
        return;
      }
      const artworkExists = await storageAdapter.fileExists(bucketName, resolvedArtworkFileId);
      if (!artworkExists) {
        res.status(400).json({ error: 'Invalid artworkFileId: File not found in storage' });
        return;
      }
    }

    if (backArtworkFileId) {
      const backArtworkExists = await storageAdapter.fileExists(bucketName, backArtworkFileId);
      if (!backArtworkExists) {
        res.status(400).json({ error: 'Invalid backArtworkFileId: File not found in storage' });
        return;
      }
    }

    const normalizedOptions =
      pricing.product.sku === 'BILL_BOOK'
        ? calculateBillBookPricing(quantity, options).normalizedOptions
        : options;

    const cartKey = getCartKey(req);
    const items = await loadCart(cartKey);

    const existingIndex = items.findIndex(
      (it) =>
        it.productId === pricing.product.id &&
        it.artworkFileId === resolvedArtworkFileId &&
        (it.backArtworkFileId || null) === (backArtworkFileId || null) &&
        JSON.stringify(it.options) === JSON.stringify(normalizedOptions)
    );

    if (existingIndex !== -1) {
      const mergedQty = items[existingIndex].quantity + quantity;
      const mergedPricing = await calculateItemPrice(pricing.product.id, mergedQty, normalizedOptions);

      items[existingIndex].quantity = mergedQty;
      items[existingIndex].unitPrice = mergedPricing.unitPrice;
      items[existingIndex].total = mergedPricing.total;
      items[existingIndex].priceBreakdown = mergedPricing.priceBreakdown;
      items[existingIndex].updatedAt = new Date().toISOString();
    } else {
      const rule = getProductQuantityRule(
        {
          sku: pricing.product.sku,
          slug: pricing.product.slug,
          category: pricing.product.category,
        },
        pricing.product.quantityTiers
          .filter((t: any) => t.variant_option_id === null)
          .map((t: any) => t.min_quantity),
      );
      const newItem: CartItem = {
        id: crypto.randomUUID(),
        productId: pricing.product.id,
        sku: pricing.product.sku || null,
        productSlug: pricing.product.slug,
        productName: pricing.product.name,
        category: pricing.product.category,
        quantity,
        minQuantity: rule.minQuantity,
        quantityStep: rule.step,
        options: normalizedOptions,
        unitPrice: pricing.unitPrice,
        total: pricing.total,
        priceBreakdown: pricing.priceBreakdown,
        artworkFileId: resolvedArtworkFileId,
        backArtworkFileId: backArtworkFileId || null,
        addedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      items.push(newItem);
    }

    const updatedCart = await saveCart(cartKey, items);
    res.status(201).json(updatedCart);
  } catch (err: any) {
    console.error('[POST /cart/items Error]', err);
    res.status(500).json({ error: 'Failed to add item to cart' });
  }
});

const updateItemSchema = z.object({
  quantity: z
    .number()
    .int('quantity must be an integer')
    .positive('Quantity must be positive'),
});

router.patch('/items/:itemId', async (req: Request, res: Response): Promise<void> => {
  try {
    const { itemId } = req.params;
    const parseResult = updateItemSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: 'Validation error', details: parseResult.error.flatten() });
      return;
    }

    const { quantity } = parseResult.data;
    const cartKey = getCartKey(req);
    const items = await loadCart(cartKey);

    const item = items.find((it) => it.id === itemId);
    if (!item) {
      res.status(404).json({ error: 'Item not found in cart' });
      return;
    }

    let pricing;
    try {
      pricing = await calculateItemPrice(item.productId, quantity, item.options);
    } catch (pricingErr: any) {
      if (pricingErr.message === 'PRODUCT_NOT_FOUND') {
        res.status(404).json({ error: 'Product not found' });
        return;
      }
      res.status(400).json({ error: pricingErr.message });
      return;
    }

    const rule = getProductQuantityRule(
      {
        sku: pricing.product.sku,
        slug: pricing.product.slug,
        category: pricing.product.category,
      },
      pricing.product.quantityTiers
        .filter((t: any) => t.variant_option_id === null)
        .map((t: any) => t.min_quantity),
    );
    item.sku = pricing.product.sku || item.sku || null;
    item.minQuantity = rule.minQuantity;
    item.quantityStep = rule.step;
    item.quantity = quantity;
    item.unitPrice = pricing.unitPrice;
    item.total = pricing.total;
    item.priceBreakdown = pricing.priceBreakdown;
    item.updatedAt = new Date().toISOString();

    const updatedCart = await saveCart(cartKey, items);
    res.status(200).json(updatedCart);
  } catch (err: any) {
    console.error('[PATCH /cart/items/:itemId Error]', err);
    res.status(500).json({ error: 'Failed to update cart item' });
  }
});

router.delete('/items/:itemId', async (req: Request, res: Response): Promise<void> => {
  try {
    const { itemId } = req.params;
    const cartKey = getCartKey(req);
    const items = await loadCart(cartKey);

    const itemIndex = items.findIndex((it) => it.id === itemId);
    if (itemIndex === -1) {
      res.status(404).json({ error: 'Item not found in cart' });
      return;
    }

    items.splice(itemIndex, 1);
    const updatedCart = await saveCart(cartKey, items);
    res.status(200).json(updatedCart);
  } catch (err: any) {
    console.error('[DELETE /cart/items/:itemId Error]', err);
    res.status(500).json({ error: 'Failed to remove item from cart' });
  }
});

router.delete('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const cartKey = getCartKey(req);
    await redisClient.del(cartKey);

    res.status(200).json({
      message: 'Cart cleared successfully',
      items: [],
      subtotal: 0,
      itemCount: 0,
      updatedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error('[DELETE /cart Error]', err);
    res.status(500).json({ error: 'Failed to clear cart' });
  }
});

export default router;
