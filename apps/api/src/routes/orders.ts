import { Router, Request, Response } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { PrismaClient, OrderStatus } from '@prisma/client';
import { loadCart, clearCartKey } from './cart';
import { requireAuth } from '../middleware/requireAuth';
import { PreflightService } from '../services/PreflightService';
import { MinioStorageAdapter } from '../infrastructure/adapters/MinioStorageAdapter';
import { MailhogEmailAdapter } from '../infrastructure/adapters/MailhogEmailAdapter';

const router = Router();
const prisma = new PrismaClient();
const preflightService = new PreflightService(new MinioStorageAdapter());
const emailAdapter = new MailhogEmailAdapter();

function getCartKey(req: Request): string {
  const customerId = (req.session as any)?.customerId;
  if (customerId) {
    return `cart:${customerId}`;
  }
  return `cart:${req.sessionID}`;
}

const createOrderSchema = z.object({
  customerName: z.string().min(1, 'Name is required'),
  customerEmail: z.string().email('Valid email is required'),
  customerPhone: z.string().min(10, 'Valid 10-digit phone number is required'),
  shippingAddress: z.object({
    street: z.string().min(1, 'Street address is required'),
    landmark: z.string().optional(),
    city: z.string().min(1, 'City is required'),
    state: z.string().min(1, 'State is required'),
    pincode: z.string().regex(/^\d{6}$/, 'Valid 6-digit PIN code is required'),
    gstin: z.string().regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, 'Invalid GSTIN format').optional().or(z.literal('')),
  }),
  shippingMethod: z.enum(['standard', 'express']),
});

// 1. POST /api/v1/orders: Create order from active cart
router.post('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const parseResult = createOrderSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: 'Validation error', details: parseResult.error.flatten() });
      return;
    }

    const { customerName, customerEmail, customerPhone, shippingAddress, shippingMethod } = parseResult.data;

    const cartKey = getCartKey(req);
    const items = await loadCart(cartKey);

    if (items.length === 0) {
      res.status(400).json({ error: 'Cannot create order: Cart is empty' });
      return;
    }

    const subtotal = Math.round(items.reduce((sum, it) => sum + it.total, 0) * 100) / 100;
    
    // Freight calculation
    let shippingFee = 0;
    if (shippingMethod === 'express') {
      shippingFee = 350;
    } else {
      shippingFee = subtotal >= 3000 ? 0 : 150;
    }

    // 18% GST calculation on Subtotal + Shipping
    const taxAmount = Math.round((subtotal + shippingFee) * 0.18 * 100) / 100;
    const grandTotal = Math.round((subtotal + shippingFee + taxAmount) * 100) / 100;

    // Generate formatted Order Number: PXP-2026-XXXX
    const existingCount = await prisma.order.count();
    const orderNumber = `PXP-2026-${String(1001 + existingCount).padStart(4, '0')}`;

    const customerId = (req.session as any)?.customerId || null;

    // Execute pre-flight artwork analysis for each item using product SKU profile
    const itemsWithReports = await Promise.all(
      items.map(async (it) => {
        let preflightReport = null;
        let productSku = 'VISITING_CARD';
        try {
          const prod = await prisma.product.findFirst({
            where: {
              OR: [
                { id: it.productId },
                { slug: it.productId },
                { name: it.productName },
              ],
            },
          });
          if (prod?.sku) {
            productSku = prod.sku;
          }
        } catch (e) {
          console.error('[Error resolving product SKU for order item]', e);
        }

        if (it.artworkFileId && it.artworkFileId !== 'NO_ARTWORK_REQUIRED' && productSku !== 'SAMPLE_KIT') {
          try {
            const opts = (it.options || {}) as Record<string, string>;
            preflightReport = await preflightService.inspectArtwork(it.artworkFileId, productSku, {
              size: opts.size,
              bindingEdge: opts.bindingEdge,
            });
          } catch (e) {
            console.error('[Preflight Inspection Error during Order Creation]', e);
          }
        }
        if (it.backArtworkFileId) {
          try {
            const backReport = await preflightService.inspectArtwork(it.backArtworkFileId, productSku);
            if (preflightReport) {
              preflightReport = {
                ...preflightReport,
                backStatus: backReport.status,
                backDpi: backReport.dpi,
                backBleedCompliant: backReport.bleedCompliant,
                warnings: [
                  ...preflightReport.warnings,
                  ...backReport.warnings.map((w) => `Back side: ${w}`),
                ],
                errors: [
                  ...preflightReport.errors,
                  ...backReport.errors.map((err) => `Back side: ${err}`),
                ],
                status:
                  preflightReport.status === 'FAILED' || backReport.status === 'FAILED'
                    ? 'FAILED'
                    : preflightReport.status === 'WARNING' || backReport.status === 'WARNING'
                      ? 'WARNING'
                      : 'PASSED',
              } as any;
            } else {
              preflightReport = backReport;
            }
          } catch (e) {
            console.error('[Back Side Preflight Inspection Error during Order Creation]', e);
          }
        }
        return {
          productId: it.productId,
          productName: it.productName,
          sku: productSku,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          totalPrice: it.total,
          options: it.options,
          artworkFileId: it.artworkFileId,
          backArtworkFileId: it.backArtworkFileId || null,
          preflightReport: preflightReport ? (preflightReport as any) : undefined,
        };
      })
    );

    // Database persistence via Prisma transaction
    const order = await prisma.order.create({
      data: {
        orderNumber,
        customerId,
        customerEmail,
        customerName,
        customerPhone,
        status: OrderStatus.PENDING_PAYMENT,
        subtotal,
        shippingFee,
        taxAmount,
        grandTotal,
        shippingMethod,
        paymentMethod: 'SIMULATED_PAYMENT',
        items: {
          create: itemsWithReports,
        },
        address: {
          create: {
            street: shippingAddress.street,
            landmark: shippingAddress.landmark || null,
            city: shippingAddress.city,
            state: shippingAddress.state,
            pincode: shippingAddress.pincode,
            gstin: shippingAddress.gstin || null,
          },
        },
        statusHistory: {
          create: {
            fromStatus: 'NONE',
            toStatus: OrderStatus.PENDING_PAYMENT,
            operatorEmail: customerEmail,
            notes: 'Commercial print order placed by customer',
          },
        },
      },
      include: {
        items: true,
        address: true,
        statusHistory: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    res.status(201).json({
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      subtotal: Number(order.subtotal),
      shippingFee: Number(order.shippingFee),
      taxAmount: Number(order.taxAmount),
      grandTotal: Number(order.grandTotal),
      paymentMethod: order.paymentMethod,
      itemsCount: order.items.length,
      items: order.items,
      statusHistory: order.statusHistory,
    });
  } catch (err: any) {
    console.error('[POST /api/v1/orders Error]', err);
    res.status(500).json({ error: 'Failed to create order' });
  }
});

// 2. POST /api/v1/orders/:orderId/simulate-payment: Execute test payment sandbox
const simulatePaymentSchema = z.object({
  action: z.enum(['approve', 'decline']),
});

router.post('/:orderId/simulate-payment', async (req: Request, res: Response): Promise<void> => {
  try {
    const { orderId } = req.params;
    const parseResult = simulatePaymentSchema.safeParse(req.body);

    if (!parseResult.success) {
      res.status(400).json({ error: 'Invalid action. Must be "approve" or "decline"' });
      return;
    }

    const { action } = parseResult.data;

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: true,
        address: true,
      },
    });

    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    if (order.status === OrderStatus.PAID || order.status === OrderStatus.PRODUCTION_QUEUED) {
      res.status(400).json({ error: 'Order has already been paid and queued for production' });
      return;
    }

    // Handle Payment Decline
    if (action === 'decline') {
      const [updatedOrder] = await prisma.$transaction([
        prisma.order.update({
          where: { id: orderId },
          data: { status: OrderStatus.CANCELLED },
        }),
        prisma.orderStatusHistory.create({
          data: {
            orderId,
            fromStatus: order.status,
            toStatus: OrderStatus.CANCELLED,
            operatorEmail: 'system@pixeltopieces.local',
            notes: 'Simulated payment declined by card network or bank issuer',
          },
        }),
      ]);

      res.status(400).json({
        error: 'Simulated payment declined by card network or issuer',
        orderId: updatedOrder.id,
        orderNumber: updatedOrder.orderNumber,
        status: updatedOrder.status,
      });
      return;
    }

    // Handle Payment Approval
    const paymentId = `PAY_SIM_${crypto.randomBytes(8).toString('hex').toUpperCase()}`;

    // Update order status to PRODUCTION_QUEUED and create audit history atomically
    const [updatedOrder, historyItem] = await prisma.$transaction([
      prisma.order.update({
        where: { id: orderId },
        data: {
          status: OrderStatus.PRODUCTION_QUEUED,
          paymentId,
          updatedAt: new Date(),
        },
        include: {
          items: true,
          address: true,
          statusHistory: {
            orderBy: { createdAt: 'asc' },
          },
        },
      }),
      prisma.orderStatusHistory.create({
        data: {
          orderId,
          fromStatus: order.status,
          toStatus: OrderStatus.PRODUCTION_QUEUED,
          operatorEmail: 'system@pixeltopieces.local',
          notes: 'Online simulated payment approved - Job queued for gang-run production',
        },
      }),
    ]);

    // Clear active cart from Redis
    const cartKey = getCartKey(req);
    await clearCartKey(cartKey);

    // Format and send confirmation invoice email via Mailhog
    const itemsTable = updatedOrder.items
      .map(
        (it) =>
          `- ${it.productName} (${it.quantity.toLocaleString()} units) @ ₹${Number(it.unitPrice).toFixed(2)}/card: ₹${Number(it.totalPrice).toFixed(2)} [Proof: ${it.artworkFileId}${it.backArtworkFileId ? ` | Back Proof: ${it.backArtworkFileId}` : ''}]`
      )
      .join('\n');

    const addressText = updatedOrder.address
      ? `${updatedOrder.address.street}${updatedOrder.address.landmark ? ', ' + updatedOrder.address.landmark : ''}, ${updatedOrder.address.city}, ${updatedOrder.address.state} - ${updatedOrder.address.pincode}${updatedOrder.address.gstin ? ' | GSTIN: ' + updatedOrder.address.gstin : ''}`
      : 'N/A';

    const emailSubject = `Order Confirmed - ${updatedOrder.orderNumber} | PixelToPieces Commercial Press`;
    const emailBody = [
      `PIXELTOPIECES COMMERCIAL OFFSET PRINTING`,
      `Official Order Confirmation & Invoice`,
      `======================================================`,
      `Order Number:       ${updatedOrder.orderNumber}`,
      `Payment Reference:  ${updatedOrder.paymentId}`,
      `Date:               ${updatedOrder.createdAt.toISOString()}`,
      `Customer:           ${updatedOrder.customerName} (${updatedOrder.customerEmail})`,
      `Phone:              ${updatedOrder.customerPhone}`,
      ``,
      `DELIVERY DESTINATION:`,
      `${addressText}`,
      `Shipping Method:    ${updatedOrder.shippingMethod.toUpperCase()}`,
      ``,
      `PRINT SPECIFICATIONS & RUN BREAKDOWN:`,
      `${itemsTable}`,
      ``,
      `COMMERCIAL INVOICE TOTALS:`,
      `Subtotal:           ₹${Number(updatedOrder.subtotal).toFixed(2)}`,
      `Shipping Freight:   ₹${Number(updatedOrder.shippingFee).toFixed(2)}`,
      `GST (18%):          ₹${Number(updatedOrder.taxAmount).toFixed(2)}`,
      `Grand Total:        ₹${Number(updatedOrder.grandTotal).toFixed(2)}`,
      ``,
      `PRODUCTION STATUS:   ${updatedOrder.status}`,
      `Next Stage:          Automated Pre-Flight & CTP Plate Gang-Run Scheduling`,
      `Facility:            Bangalore Commercial Press Hub`,
      `======================================================`,
      `Thank you for printing with PixelToPieces In-House Heidelberg Facility.`,
    ].join('\n');

    try {
      await emailAdapter.sendEmail(
        updatedOrder.customerEmail,
        emailSubject,
        emailBody,
        'orders@pixeltopieces.local'
      );
    } catch (emailErr) {
      console.error('[Mailhog Invoice Send Error]', emailErr);
    }

    res.status(200).json({
      success: true,
      orderId: updatedOrder.id,
      orderNumber: updatedOrder.orderNumber,
      status: updatedOrder.status,
      paymentId: updatedOrder.paymentId,
      subtotal: Number(updatedOrder.subtotal),
      shippingFee: Number(updatedOrder.shippingFee),
      taxAmount: Number(updatedOrder.taxAmount),
      grandTotal: Number(updatedOrder.grandTotal),
      historyItem,
    });
  } catch (err: any) {
    console.error('[POST /orders/:orderId/simulate-payment Error]', err);
    res.status(500).json({ error: 'Failed to process simulated payment' });
  }
});

// 3. GET /api/v1/orders/my-orders: Retrieve authenticated customer's orders
router.get('/my-orders', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const customerId = req.customer?.id || (req.session as any)?.customerId;
    if (!customerId) {
      res.status(401).json({ error: 'Unauthorized: Please log in' });
      return;
    }

    const orders = await prisma.order.findMany({
      where: { customerId },
      include: {
        items: true,
        address: true,
        statusHistory: {
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.status(200).json({
      orders: orders.map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        customerId: order.customerId,
        customerEmail: order.customerEmail,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        status: order.status,
        subtotal: Number(order.subtotal),
        shippingFee: Number(order.shippingFee),
        taxAmount: Number(order.taxAmount),
        grandTotal: Number(order.grandTotal),
        shippingMethod: order.shippingMethod,
        paymentMethod: order.paymentMethod,
        paymentId: order.paymentId,
        gatewayOrderId: order.gatewayOrderId || null,
        paymentSignature: order.paymentSignature || null,
        carrier: order.carrier || null,
        trackingNumber: order.trackingNumber || null,
        shippedAt: order.shippedAt ? order.shippedAt.toISOString() : null,
        createdAt: order.createdAt.toISOString(),
        updatedAt: order.updatedAt.toISOString(),
        items: order.items.map((it) => ({
          id: it.id,
          productId: it.productId,
          productName: it.productName,
          sku: (it as any).sku || null,
          quantity: it.quantity,
          unitPrice: Number(it.unitPrice),
          totalPrice: Number(it.totalPrice),
          options: it.options,
          artworkFileId: it.artworkFileId,
          backArtworkFileId: it.backArtworkFileId || null,
          printPdfFileId: (it as any).printPdfFileId || null,
          preflightReport: it.preflightReport,
        })),
        address: order.address
          ? {
              street: order.address.street,
              landmark: order.address.landmark,
              city: order.address.city,
              state: order.address.state,
              pincode: order.address.pincode,
              gstin: order.address.gstin,
            }
          : null,
        statusHistory: (order as any).statusHistory || [],
      })),
    });
  } catch (err: any) {
    console.error('[GET /orders/my-orders Error]', err);
    res.status(500).json({ error: 'Failed to retrieve customer orders' });
  }
});

// 4. GET /api/v1/orders/:orderId: Retrieve full order details
router.get('/:orderId', async (req: Request, res: Response): Promise<void> => {
  try {
    const { orderId } = req.params;

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: true,
        address: true,
        statusHistory: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    res.status(200).json({
      id: order.id,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      customerEmail: order.customerEmail,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      status: order.status,
      subtotal: Number(order.subtotal),
      shippingFee: Number(order.shippingFee),
      taxAmount: Number(order.taxAmount),
      grandTotal: Number(order.grandTotal),
      shippingMethod: order.shippingMethod,
      paymentMethod: order.paymentMethod,
      paymentId: order.paymentId,
      gatewayOrderId: order.gatewayOrderId || null,
      paymentSignature: order.paymentSignature || null,
      carrier: order.carrier || null,
      trackingNumber: order.trackingNumber || null,
      shippedAt: order.shippedAt ? order.shippedAt.toISOString() : null,
      createdAt: order.createdAt.toISOString(),
      updatedAt: order.updatedAt.toISOString(),
      items: order.items.map((it) => ({
        id: it.id,
        productId: it.productId,
        productName: it.productName,
        sku: (it as any).sku || null,
        quantity: it.quantity,
        unitPrice: Number(it.unitPrice),
        totalPrice: Number(it.totalPrice),
        options: it.options,
        artworkFileId: it.artworkFileId,
        backArtworkFileId: it.backArtworkFileId || null,
        printPdfFileId: (it as any).printPdfFileId || null,
        preflightReport: it.preflightReport,
      })),
      address: order.address
        ? {
            street: order.address.street,
            landmark: order.address.landmark,
            city: order.address.city,
            state: order.address.state,
            pincode: order.address.pincode,
            gstin: order.address.gstin,
          }
        : null,
      statusHistory: (order as any).statusHistory || [],
    });
  } catch (err: any) {
    console.error('[GET /orders/:orderId Error]', err);
    res.status(500).json({ error: 'Failed to retrieve order' });
  }
});

export default router;
