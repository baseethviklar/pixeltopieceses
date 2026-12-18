import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { PrismaClient, OrderStatus } from '@prisma/client';
import { adminAuth } from '../middleware/adminAuth';
import { OrderStateMachine } from '../services/OrderStateMachine';
import { MailhogEmailAdapter } from '../infrastructure/adapters/MailhogEmailAdapter';
import { impositionService, ImpositionCandidateItem, SheetProfileType } from '../services/ImpositionService';
import { resolveDimensionProfile } from '../services/PreflightService';
import { pdfGeneratorService } from '../services/PdfGeneratorService';
import { MinioStorageAdapter } from '../infrastructure/adapters/MinioStorageAdapter';

const router = Router();
const prisma = new PrismaClient();
const emailAdapter = new MailhogEmailAdapter();

// Ensure admin user exists in database on startup or on demand
export async function ensureAdminUser(): Promise<void> {
  const adminEmail = 'admin@pixeltopieces.local';
  try {
    const existing = await prisma.customer.findUnique({
      where: { email: adminEmail },
    });

    const passwordHash = await bcrypt.hash('AdminPassword2026!', 12);

    if (!existing) {
      await prisma.customer.create({
        data: {
          email: adminEmail,
          password_hash: passwordHash,
          name: 'Heidelberg Lead Operator',
          role: 'ADMIN',
        },
      });
      console.log('[Admin Service] Created default admin user admin@pixeltopieces.local');
    } else if (existing.role !== 'ADMIN') {
      await prisma.customer.update({
        where: { email: adminEmail },
        data: {
          role: 'ADMIN',
          password_hash: passwordHash,
        },
      });
      console.log('[Admin Service] Promoted admin@pixeltopieces.local to ADMIN role');
    }
  } catch (err) {
    console.error('[Admin Service] Error ensuring admin user:', err);
  }
}

// Auto-seed admin user
ensureAdminUser().catch((e) => console.error('Admin auto-seed error:', e));

// Public/seed endpoint to guarantee admin exists for automated test runs
router.post('/ensure-admin', async (_req: Request, res: Response): Promise<void> => {
  await ensureAdminUser();
  res.status(200).json({ success: true, message: 'Admin user ensured' });
});

// All production queue routes below are strictly guarded by adminAuth
router.use(adminAuth);

// GET /api/v1/admin/production/queue
// Query params:
//   - shape: optional ('standard', 'rounded', 'square', 'all')
//   - status: optional (single or comma-separated OrderStatus, defaults to active production states)
router.get('/production/queue', async (req: Request, res: Response): Promise<void> => {
  try {
    const { shape, status } = req.query;

    // Define active production states
    const defaultStatuses: OrderStatus[] = [
      OrderStatus.PRODUCTION_QUEUED,
      OrderStatus.PLATE_MAKING,
      OrderStatus.ON_PRESS,
      OrderStatus.DIE_CUTTING,
    ];

    let targetStatuses: OrderStatus[] = defaultStatuses;

    if (typeof status === 'string' && status.trim().length > 0) {
      if (status.toUpperCase() === 'ALL') {
        targetStatuses = Object.values(OrderStatus);
      } else {
        const parsed = status
          .split(',')
          .map((s) => s.trim().toUpperCase() as OrderStatus)
          .filter((s) => Object.values(OrderStatus).includes(s));
        if (parsed.length > 0) {
          targetStatuses = parsed;
        }
      }
    }

    // Fetch orders FIFO (createdAt ascending)
    const rawOrders = await prisma.order.findMany({
      where: {
        status: {
          in: targetStatuses,
        },
      },
      include: {
        items: true,
        address: true,
        customer: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        statusHistory: {
          orderBy: {
            createdAt: 'asc',
          },
        },
      },
      orderBy: {
        createdAt: 'asc', // FIFO priority queue
      },
    });

    // Filter by die-cut shape if requested
    let filteredOrders = rawOrders;
    if (typeof shape === 'string' && shape.trim().length > 0 && shape.toLowerCase() !== 'all') {
      const normalizedShape = shape.trim().toLowerCase();
      filteredOrders = rawOrders.filter((order) => {
        return order.items.some((item) => {
          const opts = item.options as Record<string, any> | null;
          if (!opts) return false;
          const s = String(opts.shape || opts.dieCut || opts.cut || '').toLowerCase();
          return s === normalizedShape || s.includes(normalizedShape);
        });
      });
    }

    // Attach allowedNextStates for guided UI progression
    const ordersWithAllowed = filteredOrders.map((order) => ({
      ...order,
      allowedNextStates: OrderStateMachine.getAllowedNextStates(order.status),
    }));

    // Compute live stats for the operator dashboard
    const allActiveOrders = await prisma.order.findMany({
      where: {
        status: {
          in: defaultStatuses,
        },
      },
      include: {
        items: true,
      },
    });

    const statusCounts = {
      PRODUCTION_QUEUED: 0,
      PLATE_MAKING: 0,
      ON_PRESS: 0,
      DIE_CUTTING: 0,
    };

    const shapeCounts = {
      standard: 0,
      rounded: 0,
      square: 0,
    };

    allActiveOrders.forEach((o) => {
      if (statusCounts[o.status as keyof typeof statusCounts] !== undefined) {
        statusCounts[o.status as keyof typeof statusCounts]++;
      }
      o.items.forEach((item) => {
        const opts = item.options as Record<string, any> | null;
        const s = String(opts?.shape || opts?.dieCut || '').toLowerCase();
        if (s.includes('round')) {
          shapeCounts.rounded++;
        } else if (s.includes('square')) {
          shapeCounts.square++;
        } else {
          shapeCounts.standard++;
        }
      });
    });

    res.status(200).json({
      orders: ordersWithAllowed,
      totalCount: ordersWithAllowed.length,
      queueStats: {
        totalActive: allActiveOrders.length,
        byStatus: statusCounts,
        byShape: shapeCounts,
      },
    });
  } catch (error) {
    console.error('[Admin Production Queue Error]', error);
    res.status(500).json({ error: 'Failed to retrieve production queue' });
  }
});

// Helper for status updates with state machine validation and audit logging
async function handleStatusUpdate(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { status, notes } = req.body;

    if (!status || !Object.values(OrderStatus).includes(status)) {
      res.status(400).json({
        error: `Invalid status. Must be one of: ${Object.values(OrderStatus).join(', ')}`,
      });
      return;
    }

    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        items: true,
        address: true,
      },
    });

    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    // Validate allowable transition sequences via OrderStateMachine
    const validation = OrderStateMachine.validateTransition(order.status, status);
    if (!validation.valid) {
      res.status(400).json({
        error: validation.error,
        allowed: validation.allowedNextStates,
        currentStatus: order.status,
        targetStatus: status,
      });
      return;
    }

    // Determine operator identifier from session or request header
    const operatorEmail = req.customer?.email || 'admin@pixeltopieces.local';

    // Execute state update and audit history creation in a single transaction
    const [updatedOrder, historyItem] = await prisma.$transaction([
      prisma.order.update({
        where: { id },
        data: { status },
        include: {
          items: true,
          address: true,
          statusHistory: {
            orderBy: {
              createdAt: 'asc',
            },
          },
        },
      }),
      prisma.orderStatusHistory.create({
        data: {
          orderId: id,
          fromStatus: order.status,
          toStatus: status,
          operatorEmail,
          notes: typeof notes === 'string' && notes.trim() ? notes.trim() : null,
        },
      }),
    ]);

    res.status(200).json({
      success: true,
      order: updatedOrder,
      historyItem,
      allowedNextStates: OrderStateMachine.getAllowedNextStates(updatedOrder.status),
    });
  } catch (error: any) {
    if (error.code === 'P2025') {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    console.error('[Admin Update Status Error]', error);
    res.status(500).json({ error: 'Failed to update order status' });
  }
}

// Support both route paths: /production/orders/:id/status AND /orders/:id/status
router.patch('/production/orders/:id/status', handleStatusUpdate);
router.patch('/orders/:id/status', handleStatusUpdate);

// GET /api/v1/admin/production/orders/:id/timeline (and /orders/:id/timeline)
// Chronological operator audit history log for a specific order
async function handleOrderTimeline(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;

    const order = await prisma.order.findUnique({
      where: { id },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        createdAt: true,
      },
    });

    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const history = await prisma.orderStatusHistory.findMany({
      where: { orderId: id },
      orderBy: { createdAt: 'asc' },
    });

    res.status(200).json({
      orderId: order.id,
      orderNumber: order.orderNumber,
      currentStatus: order.status,
      createdAt: order.createdAt,
      timeline: history,
    });
  } catch (error) {
    console.error('[Admin Order Timeline Error]', error);
    res.status(500).json({ error: 'Failed to retrieve order timeline' });
  }
}

router.get('/production/orders/:id/timeline', handleOrderTimeline);
router.get('/orders/:id/timeline', handleOrderTimeline);

// --------------------------------------------------------------------------
// POST /api/v1/admin/production/orders/:id/ship (and /orders/:id/ship)
// Fulfillment & carrier dispatch endpoint: records carrier, tracking ID,
// transitions status to SHIPPED, logs audit timeline, and dispatches email.
// --------------------------------------------------------------------------
async function handleOrderShip(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { carrier, trackingNumber, notes } = req.body;

    if (!carrier || typeof carrier !== 'string' || !carrier.trim()) {
      res.status(400).json({ error: 'Carrier name is required and cannot be empty' });
      return;
    }

    if (!trackingNumber || typeof trackingNumber !== 'string' || !trackingNumber.trim()) {
      res.status(400).json({ error: 'Tracking number is required and cannot be empty' });
      return;
    }

    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        items: true,
        address: true,
      },
    });

    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    if (order.status !== OrderStatus.READY_TO_SHIP) {
      res.status(400).json({
        error: `Cannot ship order in '${order.status}' status. Order must strictly be in '${OrderStatus.READY_TO_SHIP}' to be dispatched.`,
        currentStatus: order.status,
        requiredStatus: OrderStatus.READY_TO_SHIP,
      });
      return;
    }

    const trimmedCarrier = carrier.trim();
    const trimmedTracking = trackingNumber.trim();
    const operatorEmail = req.customer?.email || 'admin@pixeltopieces.local';
    const dispatchTimestamp = new Date();

    const auditNotes = notes && typeof notes === 'string' && notes.trim()
      ? `${notes.trim()} (Carrier: ${trimmedCarrier}, Tracking: ${trimmedTracking})`
      : `Dispatched via ${trimmedCarrier} (Tracking: ${trimmedTracking})`;

    // Atomically update order status to SHIPPED, store fulfillment fields, and create status history
    const [updatedOrder, historyItem] = await prisma.$transaction([
      prisma.order.update({
        where: { id },
        data: {
          status: OrderStatus.SHIPPED,
          carrier: trimmedCarrier,
          trackingNumber: trimmedTracking,
          shippedAt: dispatchTimestamp,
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
          orderId: id,
          fromStatus: OrderStatus.READY_TO_SHIP,
          toStatus: OrderStatus.SHIPPED,
          operatorEmail,
          notes: auditNotes,
          createdAt: dispatchTimestamp,
        },
      }),
    ]);

    // Construct and dispatch dispatch email via Mailhog
    const itemsTable = updatedOrder.items
      .map(
        (it) =>
          `- ${it.productName} (${it.quantity.toLocaleString()} units) @ ₹${Number(it.unitPrice).toFixed(2)}/card: ₹${Number(it.totalPrice).toFixed(2)}`
      )
      .join('\n');

    const addressText = updatedOrder.address
      ? `${updatedOrder.address.street}${updatedOrder.address.landmark ? ', ' + updatedOrder.address.landmark : ''}, ${updatedOrder.address.city}, ${updatedOrder.address.state} - ${updatedOrder.address.pincode}`
      : 'Customer Delivery Address on File';

    const dispatchSubject = `Dispatched: Your PixelToPieces Order ${updatedOrder.orderNumber} is on the way!`;
    const dispatchBody = [
      `PIXELTOPIECES COMMERCIAL OFFSET PRINTING`,
      `Official Consignment Dispatch & Carrier Tracking Notice`,
      `======================================================`,
      `Order Number:       ${updatedOrder.orderNumber}`,
      `Carrier Partner:    ${trimmedCarrier}`,
      `Tracking Number:    ${trimmedTracking}`,
      `Dispatch Timestamp: ${dispatchTimestamp.toISOString()}`,
      `Customer:           ${updatedOrder.customerName} (${updatedOrder.customerEmail})`,
      `Phone:              ${updatedOrder.customerPhone}`,
      ``,
      `DELIVERY DESTINATION:`,
      `${addressText}`,
      `Shipping Method:    ${updatedOrder.shippingMethod.toUpperCase()}`,
      ``,
      `PRINT PACKAGES ENCLOSED:`,
      `${itemsTable}`,
      ``,
      `LOGISTICS & CONSIGNMENT TRACKING:`,
      `Your commercial offset print job has completed all automated pre-flight, CTP plate exposure, press run, and precision die-cutting stages. It has now been packaged and handed over to ${trimmedCarrier}.`,
      `Please use tracking number ${trimmedTracking} on the ${trimmedCarrier} portal to monitor real-time road freight/air cargo movements.`,
      ``,
      `Facility Origin:    Bangalore Commercial Press Hub`,
      `======================================================`,
      `Thank you for choosing PixelToPieces In-House Heidelberg Facility.`,
    ].join('\n');

    try {
      // Send to customer
      await emailAdapter.sendEmail(
        updatedOrder.customerEmail,
        dispatchSubject,
        dispatchBody,
        'dispatch@pixeltopieces.local'
      );
      // Also notify internal press dispatch team
      await emailAdapter.sendEmail(
        'teampixeltopieces@gmail.com',
        `[PRESS NOTIFICATION] ${dispatchSubject}`,
        dispatchBody,
        'dispatch@pixeltopieces.local'
      );
    } catch (emailErr) {
      console.error('[Mailhog Dispatch Email Send Error]', emailErr);
    }

    res.status(200).json({
      message: 'Order dispatched successfully',
      order: updatedOrder,
      historyItem,
    });
  } catch (error) {
    console.error('[Admin Order Ship Error]', error);
    res.status(500).json({ error: 'Failed to dispatch order' });
  }
}

router.post('/production/orders/:id/ship', handleOrderShip);
router.post('/orders/:id/ship', handleOrderShip);

/**
 * Helper to extract or normalize substrate name from order item
 */
function extractItemSubstrate(item: any): string {
  const options = (typeof item.options === 'object' && item.options !== null ? item.options : {}) as Record<string, any>;
  if (options.gsm) return String(options.gsm);
  if (options.paper) {
    const p = String(options.paper).toLowerCase();
    if (p.includes('350')) return '350 GSM Artboard';
    if (p.includes('100')) return '100 GSM Bond';
    if (p.includes('120')) return '120 GSM Executive Bond';
    if (p.includes('130')) return '130 GSM Gloss Art';
    if (p.includes('170')) return '170 GSM Matte Art';
    return String(options.paper);
  }
  const sku = (item.sku || '').toUpperCase();
  if (sku.includes('LETTERHEAD')) return '100 GSM Bond';
  if (sku.includes('FLYER')) return '130 GSM Gloss Art';
  if (sku.includes('ENVELOPE')) return '100 GSM Royal Bond';
  return '350 GSM Artboard';
}

/**
 * POST /api/v1/admin/production/imposition/calculate & /api/v1/admin/production/impose
 * Generates gang-run layout and vector SVG on Heidelberg sheets
 */
async function handleImpositionCalculate(req: Request, res: Response): Promise<void> {
  try {
    const { substrate, orderIds, sheetProfile = 'SM74_HALF', gutterMm } = req.body || {};

    if (sheetProfile && !['SM74_HALF', 'CD102_FULL'].includes(sheetProfile)) {
      res.status(400).json({
        error: `Invalid sheetProfile '${sheetProfile}'. Supported profiles: SM74_HALF, CD102_FULL`,
      });
      return;
    }

    let orders;
    if (Array.isArray(orderIds) && orderIds.length > 0) {
      orders = await prisma.order.findMany({
        where: { id: { in: orderIds } },
        include: { items: true },
        orderBy: { createdAt: 'asc' },
      });
    } else {
      orders = await prisma.order.findMany({
        where: {
          status: {
            in: [OrderStatus.PRODUCTION_QUEUED, OrderStatus.PLATE_MAKING],
          },
        },
        include: { items: true },
        orderBy: { createdAt: 'asc' },
      });
    }

    const candidateItems: ImpositionCandidateItem[] = [];

    for (const order of orders) {
      for (const item of order.items) {
        const itemSubstrate = extractItemSubstrate(item);
        const options = (typeof item.options === 'object' && item.options !== null ? item.options : {}) as Record<string, any>;
        const profile = resolveDimensionProfile(item.sku, {
          size: typeof options.size === 'string' ? options.size : undefined,
          bindingEdge: typeof options.bindingEdge === 'string' ? options.bindingEdge : undefined,
        });

        candidateItems.push({
          orderId: order.id,
          orderNumber: order.orderNumber,
          itemId: item.id,
          productName: item.productName,
          sku: item.sku,
          customerName: order.customerName,
          customerEmail: order.customerEmail,
          artworkFileId: item.artworkFileId,
          shape: options.shape || 'standard',
          substrate: itemSubstrate,
          trimWidthMm: profile.trimWidthMm,
          trimHeightMm: profile.trimHeightMm,
          bleedMm: profile.bleedMm,
          quantity: item.quantity,
        });
      }
    }

    const result = impositionService.calculateImposition(candidateItems, {
      sheetProfile: sheetProfile as SheetProfileType,
      targetSubstrate: substrate,
      gutterMm: typeof gutterMm === 'number' ? gutterMm : undefined,
    });

    res.status(200).json(result);
  } catch (err: any) {
    console.error('[Admin Imposition Calculate Error]', err);
    res.status(500).json({ error: 'Failed to calculate gang-run imposition layout' });
  }
}

router.post('/production/imposition/calculate', handleImpositionCalculate);
router.post('/production/impose', handleImpositionCalculate);

/**
 * POST /api/v1/admin/production/imposition/batch-advance
 * Batch advances orders included in an imposition layout to PLATE_MAKING
 */
router.post('/production/imposition/batch-advance', async (req: Request, res: Response): Promise<void> => {
  try {
    const { orderIds, targetStatus = OrderStatus.PLATE_MAKING } = req.body || {};

    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      res.status(400).json({ error: 'orderIds array must be provided and non-empty' });
      return;
    }

    const orders = await prisma.order.findMany({
      where: { id: { in: orderIds } },
    });

    if (orders.length === 0) {
      res.status(404).json({ error: 'No matching orders found' });
      return;
    }

    const operatorEmail = (req as any).customer?.email || 'admin@pixeltopieces.local';

    const updates = orders.map((order) =>
      prisma.order.update({
        where: { id: order.id },
        data: {
          status: targetStatus,
          updatedAt: new Date(),
        },
      })
    );

    const histories = orders.map((order) =>
      prisma.orderStatusHistory.create({
        data: {
          orderId: order.id,
          fromStatus: order.status,
          toStatus: targetStatus,
          operatorEmail,
          notes: 'Gang-run imposition layout generated (Heidelberg CTP Plate Making)',
        },
      })
    );

    await prisma.$transaction([...updates, ...histories]);

    res.status(200).json({
      success: true,
      count: orders.length,
      targetStatus,
      orderIds: orders.map((o) => o.id),
    });
  } catch (err: any) {
    console.error('[Admin Imposition Batch Advance Error]', err);
    res.status(500).json({ error: 'Failed to batch advance orders' });
  }
});

/**
 * GET /api/v1/admin/production/orders/:orderId/items/:itemId/pdf
 * Streams or generates a press-ready CMYK PDF with crop marks and embedded bleed
 */
async function handleOrderItemPrintPdf(req: Request, res: Response): Promise<void> {
  try {
    const { orderId, itemId } = req.params;

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });

    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const item = order.items.find((it) => it.id === itemId);
    if (!item) {
      res.status(404).json({ error: 'Order item not found' });
      return;
    }

    const bucketName = process.env.MINIO_BUCKET || 'pixeltopieces';
    const storageAdapter = new MinioStorageAdapter();

    let pdfBuffer: Buffer;
    let fileName = `pxp-print-${order.orderNumber}-${item.sku || 'item'}.pdf`;

    if (item.printPdfFileId && (await storageAdapter.fileExists(bucketName, item.printPdfFileId))) {
      pdfBuffer = await storageAdapter.getFileBuffer(bucketName, item.printPdfFileId);
    } else {
      const result = await pdfGeneratorService.generatePrintReadyPdf({
        artworkFileId: item.artworkFileId,
        sku: item.sku,
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        options: item.options as Record<string, any>,
      });

      pdfBuffer = result.buffer;
      fileName = result.fileName;

      await prisma.orderItem.update({
        where: { id: item.id },
        data: { printPdfFileId: result.fileId },
      });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.status(200).send(pdfBuffer);
  } catch (err: any) {
    console.error('[Admin Print PDF Error]', err);
    res.status(500).json({ error: 'Failed to generate or retrieve print-ready PDF' });
  }
}

router.get('/production/orders/:orderId/items/:itemId/pdf', handleOrderItemPrintPdf);
router.get('/orders/:orderId/items/:itemId/pdf', handleOrderItemPrintPdf);

export default router;
