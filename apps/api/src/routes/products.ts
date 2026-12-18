import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { PrismaClient, ProductCategory } from '@prisma/client';
import {
  getProductQuantityRule,
  validateQuantityForRule,
} from '../utils/quantityRules';
import { calculateBillBookPricing } from '../utils/billBookPricing';

const router = Router();
const prisma = new PrismaClient();

const productQuerySchema = z.object({
  category: z.string().optional(),
});

// GET /api/v1/products
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const query = productQuerySchema.parse(req.query);

    let categoryFilter: ProductCategory | undefined = undefined;
    if (query.category) {
      const cat = query.category.toLowerCase().replace(/-/g, '_');
      if (cat in ProductCategory) {
        categoryFilter = cat as ProductCategory;
      } else if (cat === 'stationery') {
        categoryFilter = ProductCategory.stationery_letterheads;
      } else if (cat === 'marketing') {
        categoryFilter = ProductCategory.marketing_flyers;
      }
    }

    const products = await prisma.product.findMany({
      where: {
        ...(categoryFilter ? { category: categoryFilter } : {}),
        active: true,
      },
      select: {
        id: true,
        sku: true,
        category: true,
        name: true,
        slug: true,
        base_price: true,
        trimWidthMm: true,
        trimHeightMm: true,
        bleedMm: true,
        defaultDpi: true,
        pricingMatrix: true,
        spec: true,
        active: true,
      },
      orderBy: { sku: 'asc' },
    });

    res.json(products);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid query parameters', details: (error as any).issues || (error as any).errors });
      return;
    }
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/v1/products/:slug
router.get('/:slug', async (req: Request, res: Response): Promise<void> => {
  try {
    const { slug } = req.params;

    const product = await prisma.product.findFirst({
      where: {
        OR: [
          { slug },
          { sku: slug.toUpperCase().replace(/-/g, '_') },
          ...(slug === 'letterheads' || slug === 'letterhead' ? [{ slug: 'letterheads-a4' }] : []),
          ...(slug === 'flyers' || slug === 'flyer' ? [{ slug: 'flyers-a5' }] : []),
          ...(slug === 'envelopes' || slug === 'envelope' || slug === 'dl' ? [{ slug: 'envelopes-dl' }] : []),
        ],
        active: true,
      },
      include: {
        variants: true,
        quantityTiers: {
          orderBy: { min_quantity: 'asc' },
        },
      },
    });

    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    res.json(product);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

const calculateSchema = z.object({
  quantity: z.number().int().positive(),
  options: z.record(z.string(), z.string()).optional(),
});

// POST /api/v1/products/:slug/calculate
router.post('/:slug/calculate', async (req: Request, res: Response): Promise<void> => {
  try {
    const { slug } = req.params;
    const { quantity, options = {} } = calculateSchema.parse(req.body);

    const product = await prisma.product.findFirst({
      where: {
        OR: [
          { slug },
          { sku: slug.toUpperCase().replace(/-/g, '_') },
          ...(slug === 'letterheads' || slug === 'letterhead' ? [{ slug: 'letterheads-a4' }] : []),
          ...(slug === 'flyers' || slug === 'flyer' ? [{ slug: 'flyers-a5' }] : []),
          ...(slug === 'envelopes' || slug === 'envelope' || slug === 'dl' ? [{ slug: 'envelopes-dl' }] : []),
        ],
        active: true,
      },
      include: {
        variants: true,
        quantityTiers: true,
      },
    });

    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    const baseTiers = product.quantityTiers.filter((t) => t.variant_option_id === null);
    if (baseTiers.length === 0) {
      res.status(400).json({ error: 'No pricing tiers configured for product' });
      return;
    }

    const rule = getProductQuantityRule(
      { sku: product.sku, slug: product.slug, category: product.category },
      baseTiers.map((t) => t.min_quantity),
    );
    const validation = validateQuantityForRule(quantity, rule);
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    if (product.sku === 'BILL_BOOK') {
      try {
        const billBookResult = calculateBillBookPricing(quantity, options);
        res.json({
          unit_price: billBookResult.unit_price,
          total: billBookResult.total,
          breakdown: billBookResult.breakdown,
          unit_weight_g: billBookResult.unit_weight_g,
          total_weight_g: billBookResult.total_weight_g,
          setsPerBook: billBookResult.setsPerBook,
          copyMultiplier: billBookResult.copyMultiplier,
          totalSheets: billBookResult.totalSheets,
        });
      } catch (billBookErr: any) {
        res.status(400).json({ error: billBookErr.message });
      }
      return;
    }

    const sortedTiers = [...baseTiers].sort((a, b) => b.min_quantity - a.min_quantity);
    const baseTier =
      sortedTiers.find((t) => quantity >= t.min_quantity) ||
      sortedTiers[sortedTiers.length - 1];

    let unitPrice = Number(baseTier.unit_price);
    const breakdown: Record<string, number> = {
      base_tier: unitPrice,
    };

    for (const [axis, value] of Object.entries(options)) {
      const variantOpt = product.variants.find((v) => v.axis === axis && v.value === value);
      if (!variantOpt) {
        res.status(400).json({ error: `Invalid option: ${axis}=${value}` });
        return;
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

    res.json({
      unit_price: unitPrice,
      total,
      breakdown,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid request body', details: (error as any).issues || (error as any).errors });
      return;
    }
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
