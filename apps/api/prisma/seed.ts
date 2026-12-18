import { PrismaClient, ProductCategory, VariantAxis } from '@prisma/client';
import {
  BILL_BOOK_CMYK_SURCHARGE,
  BILL_BOOK_PRICE_MATRIX,
  BILL_BOOK_WEIGHT_G,
} from '../src/utils/billBookPricing';

const prisma = new PrismaClient();

async function main() {
  console.log('--- Starting Multi-Product Commercial Catalog Seed ---');

  // Clean up any test slugs
  await prisma.product.deleteMany({ where: { slug: 'test-slug' } });

  // 1. VISITING CARDS (VISITING_CARD)
  console.log('Seeding / Updating: Visiting Cards (VISITING_CARD)...');
  const visitingCardSpec = {
    trim_size_mm: '85x55',
    bleed_mm: '3',
    safety_margin_mm: '3',
    dpi: 300,
    substrate: '350 GSM Premium Artboard',
    finishes: ['Matte Lamination', 'Gloss Lamination', 'Velvet Soft-Touch'],
    unit_weight_g: 2.2,
  };
  const visitingCardMatrix = [
    {
      gsm: '350 GSM Artboard',
      quantities: [
        { qty: 100, price: 2.20 },
        { qty: 250, price: 1.80 },
        { qty: 500, price: 1.50 },
        { qty: 1000, price: 1.30 },
        { qty: 2000, price: 1.20 },
      ],
    },
  ];
  const visitingCard = await prisma.product.upsert({
    where: { sku: 'VISITING_CARD' },
    update: {
      name: 'Visiting Cards',
      slug: 'visiting-cards',
      category: ProductCategory.visiting_cards,
      base_price: 1.30,
      trimWidthMm: 85,
      trimHeightMm: 55,
      bleedMm: 3,
      defaultDpi: 300,
      pricingMatrix: visitingCardMatrix,
      spec: visitingCardSpec,
    },
    create: {
      sku: 'VISITING_CARD',
      category: ProductCategory.visiting_cards,
      name: 'Visiting Cards',
      slug: 'visiting-cards',
      base_price: 1.30,
      trimWidthMm: 85,
      trimHeightMm: 55,
      bleedMm: 3,
      defaultDpi: 300,
      pricingMatrix: visitingCardMatrix,
      spec: visitingCardSpec,
    },
  });

  await prisma.quantityTier.deleteMany({ where: { product_id: visitingCard.id } });
  await prisma.productVariantOption.deleteMany({ where: { product_id: visitingCard.id } });

  await prisma.quantityTier.createMany({
    data: [
      { product_id: visitingCard.id, min_quantity: 100, unit_price: 2.20 },
      { product_id: visitingCard.id, min_quantity: 250, unit_price: 1.80 },
      { product_id: visitingCard.id, min_quantity: 500, unit_price: 1.50 },
      { product_id: visitingCard.id, min_quantity: 1000, unit_price: 1.30 },
      { product_id: visitingCard.id, min_quantity: 2000, unit_price: 1.20 },
    ],
  });

  await prisma.productVariantOption.create({
    data: { product_id: visitingCard.id, axis: VariantAxis.shape, value: 'standard', price_delta: 0 },
  });
  const roundedShape = await prisma.productVariantOption.create({
    data: { product_id: visitingCard.id, axis: VariantAxis.shape, value: 'rounded', price_delta: 0.30 },
  });
  const squareShape = await prisma.productVariantOption.create({
    data: { product_id: visitingCard.id, axis: VariantAxis.shape, value: 'square', price_delta: 0.25 },
  });

  await prisma.quantityTier.createMany({
    data: [
      { product_id: visitingCard.id, variant_option_id: roundedShape.id, min_quantity: 100, unit_price: 2.50 },
      { product_id: visitingCard.id, variant_option_id: roundedShape.id, min_quantity: 250, unit_price: 2.10 },
      { product_id: visitingCard.id, variant_option_id: roundedShape.id, min_quantity: 500, unit_price: 1.80 },
      { product_id: visitingCard.id, variant_option_id: roundedShape.id, min_quantity: 1000, unit_price: 1.60 },
      { product_id: visitingCard.id, variant_option_id: roundedShape.id, min_quantity: 2000, unit_price: 1.42 },
      { product_id: visitingCard.id, variant_option_id: squareShape.id, min_quantity: 100, unit_price: 2.45 },
      { product_id: visitingCard.id, variant_option_id: squareShape.id, min_quantity: 250, unit_price: 2.05 },
      { product_id: visitingCard.id, variant_option_id: squareShape.id, min_quantity: 500, unit_price: 1.75 },
      { product_id: visitingCard.id, variant_option_id: squareShape.id, min_quantity: 1000, unit_price: 1.55 },
      { product_id: visitingCard.id, variant_option_id: squareShape.id, min_quantity: 2000, unit_price: 1.37 },
    ],
  });

  // 2. CORPORATE LETTERHEADS (LETTERHEAD_A4)
  console.log('Seeding / Updating: Corporate Letterheads (LETTERHEAD_A4)...');
  const letterheadSpec = {
    trim_size_mm: '210x297',
    bleed_mm: '3',
    safety_margin_mm: '4',
    dpi: 300,
    substrate: '100 GSM / 120 GSM Executive Bond Paper',
    finishes: ['Smooth Laser-Safe Finish'],
    unit_weight_g: 6.2,
  };
  const letterheadMatrix = [
    {
      gsm: '100 GSM Executive Bond',
      quantities: [
        { qty: 100, price: 5.20 },
        { qty: 250, price: 4.20 },
        { qty: 500, price: 3.50 },
        { qty: 1000, price: 2.80 },
        { qty: 2000, price: 2.40 },
      ],
    },
    {
      gsm: '120 GSM Royal Bond',
      quantities: [
        { qty: 100, price: 6.00 },
        { qty: 250, price: 4.90 },
        { qty: 500, price: 4.20 },
        { qty: 1000, price: 3.40 },
        { qty: 2000, price: 2.90 },
      ],
    },
  ];
  const letterhead = await prisma.product.upsert({
    where: { sku: 'LETTERHEAD_A4' },
    update: {
      name: 'Corporate Letterheads (A4)',
      slug: 'letterheads-a4',
      category: ProductCategory.stationery_letterheads,
      base_price: 3.50,
      trimWidthMm: 210,
      trimHeightMm: 297,
      bleedMm: 3,
      defaultDpi: 300,
      pricingMatrix: letterheadMatrix,
      spec: letterheadSpec,
    },
    create: {
      sku: 'LETTERHEAD_A4',
      category: ProductCategory.stationery_letterheads,
      name: 'Corporate Letterheads (A4)',
      slug: 'letterheads-a4',
      base_price: 3.50,
      trimWidthMm: 210,
      trimHeightMm: 297,
      bleedMm: 3,
      defaultDpi: 300,
      pricingMatrix: letterheadMatrix,
      spec: letterheadSpec,
    },
  });

  await prisma.quantityTier.deleteMany({ where: { product_id: letterhead.id } });
  await prisma.productVariantOption.deleteMany({ where: { product_id: letterhead.id } });

  await prisma.quantityTier.createMany({
    data: [
      { product_id: letterhead.id, min_quantity: 100, unit_price: 5.20 },
      { product_id: letterhead.id, min_quantity: 250, unit_price: 4.20 },
      { product_id: letterhead.id, min_quantity: 500, unit_price: 3.50 },
      { product_id: letterhead.id, min_quantity: 1000, unit_price: 2.80 },
      { product_id: letterhead.id, min_quantity: 2000, unit_price: 2.40 },
    ],
  });

  await prisma.productVariantOption.create({
    data: { product_id: letterhead.id, axis: VariantAxis.paper, value: '100gsm', price_delta: 0 },
  });
  const paper120 = await prisma.productVariantOption.create({
    data: { product_id: letterhead.id, axis: VariantAxis.paper, value: '120gsm', price_delta: 0.70 },
  });

  await prisma.quantityTier.createMany({
    data: [
      { product_id: letterhead.id, variant_option_id: paper120.id, min_quantity: 100, unit_price: 6.00 },
      { product_id: letterhead.id, variant_option_id: paper120.id, min_quantity: 250, unit_price: 4.90 },
      { product_id: letterhead.id, variant_option_id: paper120.id, min_quantity: 500, unit_price: 4.20 },
      { product_id: letterhead.id, variant_option_id: paper120.id, min_quantity: 1000, unit_price: 3.40 },
      { product_id: letterhead.id, variant_option_id: paper120.id, min_quantity: 2000, unit_price: 2.90 },
    ],
  });

  // 3. MARKETING FLYERS (FLYER_A5)
  console.log('Seeding / Updating: Marketing Flyers (FLYER_A5)...');
  const flyerSpec = {
    trim_size_mm: '148x210',
    bleed_mm: '3',
    safety_margin_mm: '3',
    dpi: 300,
    substrate: '130 GSM Gloss / 170 GSM Matte Art Paper',
    finishes: ['Aqueous Gloss Coating', 'Silk Matte Coating'],
    unit_weight_g: 4.0,
  };
  const flyerMatrix = [
    {
      gsm: '130 GSM Gloss Art',
      quantities: [
        { qty: 100, price: 4.20 },
        { qty: 250, price: 3.10 },
        { qty: 500, price: 2.40 },
        { qty: 1000, price: 1.90 },
        { qty: 2500, price: 1.50 },
      ],
    },
    {
      gsm: '170 GSM Matte Art',
      quantities: [
        { qty: 100, price: 4.90 },
        { qty: 250, price: 3.70 },
        { qty: 500, price: 3.00 },
        { qty: 1000, price: 2.40 },
        { qty: 2500, price: 1.90 },
      ],
    },
  ];
  const flyer = await prisma.product.upsert({
    where: { sku: 'FLYER_A5' },
    update: {
      name: 'Marketing Flyers (A5)',
      slug: 'flyers-a5',
      category: ProductCategory.marketing_flyers,
      base_price: 2.40,
      trimWidthMm: 148,
      trimHeightMm: 210,
      bleedMm: 3,
      defaultDpi: 300,
      pricingMatrix: flyerMatrix,
      spec: flyerSpec,
    },
    create: {
      sku: 'FLYER_A5',
      category: ProductCategory.marketing_flyers,
      name: 'Marketing Flyers (A5)',
      slug: 'flyers-a5',
      base_price: 2.40,
      trimWidthMm: 148,
      trimHeightMm: 210,
      bleedMm: 3,
      defaultDpi: 300,
      pricingMatrix: flyerMatrix,
      spec: flyerSpec,
    },
  });

  await prisma.quantityTier.deleteMany({ where: { product_id: flyer.id } });
  await prisma.productVariantOption.deleteMany({ where: { product_id: flyer.id } });

  await prisma.quantityTier.createMany({
    data: [
      { product_id: flyer.id, min_quantity: 100, unit_price: 4.20 },
      { product_id: flyer.id, min_quantity: 250, unit_price: 3.10 },
      { product_id: flyer.id, min_quantity: 500, unit_price: 2.40 },
      { product_id: flyer.id, min_quantity: 1000, unit_price: 1.90 },
      { product_id: flyer.id, min_quantity: 2500, unit_price: 1.50 },
    ],
  });

  await prisma.productVariantOption.create({
    data: { product_id: flyer.id, axis: VariantAxis.paper, value: '130gsm', price_delta: 0 },
  });
  const paper170 = await prisma.productVariantOption.create({
    data: { product_id: flyer.id, axis: VariantAxis.paper, value: '170gsm', price_delta: 0.60 },
  });

  await prisma.quantityTier.createMany({
    data: [
      { product_id: flyer.id, variant_option_id: paper170.id, min_quantity: 100, unit_price: 4.90 },
      { product_id: flyer.id, variant_option_id: paper170.id, min_quantity: 250, unit_price: 3.70 },
      { product_id: flyer.id, variant_option_id: paper170.id, min_quantity: 500, unit_price: 3.00 },
      { product_id: flyer.id, variant_option_id: paper170.id, min_quantity: 1000, unit_price: 2.40 },
      { product_id: flyer.id, variant_option_id: paper170.id, min_quantity: 2500, unit_price: 1.90 },
    ],
  });

  // 4. EXECUTIVE ENVELOPES (ENVELOPE_DL)
  console.log('Seeding / Updating: Executive Envelopes (ENVELOPE_DL)...');
  const envelopeSpec = {
    trim_size_mm: '110x220',
    bleed_mm: '3',
    safety_margin_mm: '4',
    dpi: 300,
    substrate: '100 GSM Maplitho with peel & seal adhesive strip',
    finishes: ['Peel & Seal Flap'],
    unit_weight_g: 7.5,
  };
  const envelopeMatrix = [
    {
      gsm: '100 GSM Premium Maplitho',
      quantities: [
        { qty: 100, price: 6.50 },
        { qty: 250, price: 5.00 },
        { qty: 500, price: 4.00 },
        { qty: 1000, price: 3.40 },
        { qty: 2500, price: 2.90 },
      ],
    },
  ];
  const envelope = await prisma.product.upsert({
    where: { sku: 'ENVELOPE_DL' },
    update: {
      name: 'Executive Envelopes (DL)',
      slug: 'envelopes-dl',
      category: ProductCategory.envelopes,
      base_price: 4.00,
      trimWidthMm: 110,
      trimHeightMm: 220,
      bleedMm: 3,
      defaultDpi: 300,
      pricingMatrix: envelopeMatrix,
      spec: envelopeSpec,
    },
    create: {
      sku: 'ENVELOPE_DL',
      category: ProductCategory.envelopes,
      name: 'Executive Envelopes (DL)',
      slug: 'envelopes-dl',
      base_price: 4.00,
      trimWidthMm: 110,
      trimHeightMm: 220,
      bleedMm: 3,
      defaultDpi: 300,
      pricingMatrix: envelopeMatrix,
      spec: envelopeSpec,
    },
  });

  await prisma.quantityTier.deleteMany({ where: { product_id: envelope.id } });
  await prisma.productVariantOption.deleteMany({ where: { product_id: envelope.id } });

  await prisma.quantityTier.createMany({
    data: [
      { product_id: envelope.id, min_quantity: 100, unit_price: 6.50 },
      { product_id: envelope.id, min_quantity: 250, unit_price: 5.00 },
      { product_id: envelope.id, min_quantity: 500, unit_price: 4.00 },
      { product_id: envelope.id, min_quantity: 1000, unit_price: 3.40 },
      { product_id: envelope.id, min_quantity: 2500, unit_price: 2.90 },
    ],
  });

  await prisma.productVariantOption.create({
    data: { product_id: envelope.id, axis: VariantAxis.shape, value: 'standard', price_delta: 0 },
  });
  const windowStyle = await prisma.productVariantOption.create({
    data: { product_id: envelope.id, axis: VariantAxis.shape, value: 'window', price_delta: 0.50 },
  });

  await prisma.quantityTier.createMany({
    data: [
      { product_id: envelope.id, variant_option_id: windowStyle.id, min_quantity: 100, unit_price: 7.00 },
      { product_id: envelope.id, variant_option_id: windowStyle.id, min_quantity: 250, unit_price: 5.50 },
      { product_id: envelope.id, variant_option_id: windowStyle.id, min_quantity: 500, unit_price: 4.50 },
      { product_id: envelope.id, variant_option_id: windowStyle.id, min_quantity: 1000, unit_price: 3.90 },
      { product_id: envelope.id, variant_option_id: windowStyle.id, min_quantity: 2500, unit_price: 3.40 },
    ],
  });

  // 5. TRI-FOLD BROCHURES (A4)
  console.log('Seeding / Updating: Tri-Fold Brochures (A4) (BROCHURE_A4_TRIFOLD)...');
  const brochureSpec = {
    trim_size_mm: '297x210',
    bleed_mm: '3',
    safety_margin_mm: '4',
    dpi: 300,
    substrate: '170 / 250 GSM Art Paper',
    finishes: ['Precision Tri-Fold Creasing', 'Matte Aqueous', 'Gloss Aqueous'],
    unit_weight_g: 16.0,
  };
  const brochureMatrix = [
    {
      gsm: '170 GSM Art Paper',
      quantities: [
        { qty: 100, price: 14.50 },
        { qty: 250, price: 11.50 },
        { qty: 500, price: 9.80 },
        { qty: 1000, price: 8.50 },
      ],
    },
    {
      gsm: '250 GSM Art Paper',
      quantities: [
        { qty: 100, price: 17.00 },
        { qty: 250, price: 13.80 },
        { qty: 500, price: 11.80 },
        { qty: 1000, price: 10.50 },
      ],
    },
  ];
  const brochure = await prisma.product.upsert({
    where: { sku: 'BROCHURE_A4_TRIFOLD' },
    update: {
      name: 'Tri-Fold Brochures (A4)',
      slug: 'brochures-a4-trifold',
      category: ProductCategory.marketing,
      base_price: 8.50,
      trimWidthMm: 297,
      trimHeightMm: 210,
      bleedMm: 3,
      defaultDpi: 300,
      pricingMatrix: brochureMatrix,
      spec: brochureSpec,
    },
    create: {
      sku: 'BROCHURE_A4_TRIFOLD',
      category: ProductCategory.marketing,
      name: 'Tri-Fold Brochures (A4)',
      slug: 'brochures-a4-trifold',
      base_price: 8.50,
      trimWidthMm: 297,
      trimHeightMm: 210,
      bleedMm: 3,
      defaultDpi: 300,
      pricingMatrix: brochureMatrix,
      spec: brochureSpec,
    },
  });

  await prisma.quantityTier.deleteMany({ where: { product_id: brochure.id } });
  await prisma.productVariantOption.deleteMany({ where: { product_id: brochure.id } });

  await prisma.quantityTier.createMany({
    data: [
      { product_id: brochure.id, min_quantity: 100, unit_price: 14.50 },
      { product_id: brochure.id, min_quantity: 250, unit_price: 11.50 },
      { product_id: brochure.id, min_quantity: 500, unit_price: 9.80 },
      { product_id: brochure.id, min_quantity: 1000, unit_price: 8.50 },
    ],
  });

  await prisma.productVariantOption.create({
    data: { product_id: brochure.id, axis: VariantAxis.paper, value: '170gsm', price_delta: 0 },
  });
  const brochure250 = await prisma.productVariantOption.create({
    data: { product_id: brochure.id, axis: VariantAxis.paper, value: '250gsm', price_delta: 2.00 },
  });
  await prisma.productVariantOption.create({
    data: { product_id: brochure.id, axis: VariantAxis.finish, value: 'matte_aqueous', price_delta: 0 },
  });
  await prisma.productVariantOption.create({
    data: { product_id: brochure.id, axis: VariantAxis.finish, value: 'gloss_aqueous', price_delta: 0.40 },
  });

  await prisma.quantityTier.createMany({
    data: [
      { product_id: brochure.id, variant_option_id: brochure250.id, min_quantity: 100, unit_price: 17.00 },
      { product_id: brochure.id, variant_option_id: brochure250.id, min_quantity: 250, unit_price: 13.80 },
      { product_id: brochure.id, variant_option_id: brochure250.id, min_quantity: 500, unit_price: 11.80 },
      { product_id: brochure.id, variant_option_id: brochure250.id, min_quantity: 1000, unit_price: 10.50 },
    ],
  });

  // 6. CUSTOM STICKERS & LABELS (STICKER_LABEL)
  console.log('Seeding / Updating: Custom Stickers & Labels (STICKER_LABEL)...');
  const stickerSpec = {
    trim_size_mm: '50x50',
    bleed_mm: '3',
    safety_margin_mm: '3',
    dpi: 300,
    substrate: 'Waterproof PVC Vinyl / Chromo',
    finishes: ['Kiss-Cut Sheet', 'Die-Cut Individual', 'Matte / Gloss UV'],
    unit_weight_g: 1.8,
  };
  const stickerMatrix = [
    {
      gsm: 'Chromo Paper / PVC Vinyl',
      quantities: [
        { qty: 100, price: 4.50 },
        { qty: 250, price: 3.40 },
        { qty: 500, price: 2.70 },
        { qty: 1000, price: 2.20 },
      ],
    },
  ];
  const sticker = await prisma.product.upsert({
    where: { sku: 'STICKER_LABEL' },
    update: {
      name: 'Custom Stickers & Labels',
      slug: 'custom-stickers-labels',
      category: ProductCategory.packaging_labels,
      base_price: 2.20,
      trimWidthMm: 50,
      trimHeightMm: 50,
      bleedMm: 3,
      defaultDpi: 300,
      pricingMatrix: stickerMatrix,
      spec: stickerSpec,
    },
    create: {
      sku: 'STICKER_LABEL',
      category: ProductCategory.packaging_labels,
      name: 'Custom Stickers & Labels',
      slug: 'custom-stickers-labels',
      base_price: 2.20,
      trimWidthMm: 50,
      trimHeightMm: 50,
      bleedMm: 3,
      defaultDpi: 300,
      pricingMatrix: stickerMatrix,
      spec: stickerSpec,
    },
  });

  await prisma.quantityTier.deleteMany({ where: { product_id: sticker.id } });
  await prisma.productVariantOption.deleteMany({ where: { product_id: sticker.id } });

  await prisma.quantityTier.createMany({
    data: [
      { product_id: sticker.id, min_quantity: 100, unit_price: 4.50 },
      { product_id: sticker.id, min_quantity: 250, unit_price: 3.40 },
      { product_id: sticker.id, min_quantity: 500, unit_price: 2.70 },
      { product_id: sticker.id, min_quantity: 1000, unit_price: 2.20 },
    ],
  });

  await prisma.productVariantOption.create({
    data: { product_id: sticker.id, axis: VariantAxis.paper, value: 'chromo_paper', price_delta: 0 },
  });
  await prisma.productVariantOption.create({
    data: { product_id: sticker.id, axis: VariantAxis.paper, value: 'waterproof_pvc_vinyl', price_delta: 0.80 },
  });
  await prisma.productVariantOption.create({
    data: { product_id: sticker.id, axis: VariantAxis.shape, value: '50x50mm', price_delta: 0 },
  });
  await prisma.productVariantOption.create({
    data: { product_id: sticker.id, axis: VariantAxis.shape, value: '75x75mm', price_delta: 0.90 },
  });

  // 7. THANK YOU / INSERT CARDS (THANK_YOU_CARD_A6)
  console.log('Seeding / Updating: Thank You / Insert Cards (THANK_YOU_CARD_A6)...');
  const thankYouSpec = {
    trim_size_mm: '105x148',
    bleed_mm: '3',
    safety_margin_mm: '3',
    dpi: 300,
    substrate: '350 GSM Artboard / Matte',
    finishes: ['Writable Uncoated', 'Smooth Matte Lamination'],
    unit_weight_g: 5.5,
  };
  const thankYouMatrix = [
    {
      gsm: '350 GSM Artboard / Matte',
      quantities: [
        { qty: 100, price: 5.20 },
        { qty: 250, price: 4.00 },
        { qty: 500, price: 3.30 },
        { qty: 1000, price: 2.80 },
      ],
    },
  ];
  const thankYouCard = await prisma.product.upsert({
    where: { sku: 'THANK_YOU_CARD_A6' },
    update: {
      name: 'Thank You / Insert Cards',
      slug: 'thank-you-insert-cards',
      category: ProductCategory.packaging_labels,
      base_price: 2.80,
      trimWidthMm: 105,
      trimHeightMm: 148,
      bleedMm: 3,
      defaultDpi: 300,
      pricingMatrix: thankYouMatrix,
      spec: thankYouSpec,
    },
    create: {
      sku: 'THANK_YOU_CARD_A6',
      category: ProductCategory.packaging_labels,
      name: 'Thank You / Insert Cards',
      slug: 'thank-you-insert-cards',
      base_price: 2.80,
      trimWidthMm: 105,
      trimHeightMm: 148,
      bleedMm: 3,
      defaultDpi: 300,
      pricingMatrix: thankYouMatrix,
      spec: thankYouSpec,
    },
  });

  await prisma.quantityTier.deleteMany({ where: { product_id: thankYouCard.id } });
  await prisma.productVariantOption.deleteMany({ where: { product_id: thankYouCard.id } });

  await prisma.quantityTier.createMany({
    data: [
      { product_id: thankYouCard.id, min_quantity: 100, unit_price: 5.20 },
      { product_id: thankYouCard.id, min_quantity: 250, unit_price: 4.00 },
      { product_id: thankYouCard.id, min_quantity: 500, unit_price: 3.30 },
      { product_id: thankYouCard.id, min_quantity: 1000, unit_price: 2.80 },
    ],
  });

  await prisma.productVariantOption.create({
    data: { product_id: thankYouCard.id, axis: VariantAxis.finish, value: 'uncoated_writable', price_delta: 0 },
  });
  await prisma.productVariantOption.create({
    data: { product_id: thankYouCard.id, axis: VariantAxis.finish, value: 'matte_laminated', price_delta: 0.50 },
  });

  // 8. WEDDING & EVENT INVITES (WEDDING_INVITE_5X7)
  console.log('Seeding / Updating: Wedding & Event Invites (WEDDING_INVITE_5X7)...');
  const inviteSpec = {
    trim_size_mm: '127x178',
    bleed_mm: '3',
    safety_margin_mm: '4',
    dpi: 300,
    substrate: '350 GSM Textured / Metallic',
    finishes: ['Standard CMYK', 'Gold Foil + Matching Envelope'],
    unit_weight_g: 14.0,
  };
  const inviteMatrix = [
    {
      gsm: '350 GSM Textured / Metallic',
      quantities: [
        { qty: 50, price: 28.00 },
        { qty: 100, price: 24.00 },
        { qty: 250, price: 20.50 },
        { qty: 500, price: 18.00 },
      ],
    },
  ];
  const weddingInvite = await prisma.product.upsert({
    where: { sku: 'WEDDING_INVITE_5X7' },
    update: {
      name: 'Wedding & Event Invites',
      slug: 'wedding-event-invites',
      category: ProductCategory.events_invitations,
      base_price: 18.00,
      trimWidthMm: 127,
      trimHeightMm: 178,
      bleedMm: 3,
      defaultDpi: 300,
      pricingMatrix: inviteMatrix,
      spec: inviteSpec,
    },
    create: {
      sku: 'WEDDING_INVITE_5X7',
      category: ProductCategory.events_invitations,
      name: 'Wedding & Event Invites',
      slug: 'wedding-event-invites',
      base_price: 18.00,
      trimWidthMm: 127,
      trimHeightMm: 178,
      bleedMm: 3,
      defaultDpi: 300,
      pricingMatrix: inviteMatrix,
      spec: inviteSpec,
    },
  });

  await prisma.quantityTier.deleteMany({ where: { product_id: weddingInvite.id } });
  await prisma.productVariantOption.deleteMany({ where: { product_id: weddingInvite.id } });

  await prisma.quantityTier.createMany({
    data: [
      { product_id: weddingInvite.id, min_quantity: 50, unit_price: 28.00 },
      { product_id: weddingInvite.id, min_quantity: 100, unit_price: 24.00 },
      { product_id: weddingInvite.id, min_quantity: 250, unit_price: 20.50 },
      { product_id: weddingInvite.id, min_quantity: 500, unit_price: 18.00 },
    ],
  });

  await prisma.productVariantOption.create({
    data: { product_id: weddingInvite.id, axis: VariantAxis.paper, value: '350gsm_textured', price_delta: 0 },
  });
  await prisma.productVariantOption.create({
    data: { product_id: weddingInvite.id, axis: VariantAxis.paper, value: '350gsm_metallic', price_delta: 4.00 },
  });
  await prisma.productVariantOption.create({
    data: { product_id: weddingInvite.id, axis: VariantAxis.finish, value: 'standard_cmyk', price_delta: 0 },
  });
  await prisma.productVariantOption.create({
    data: { product_id: weddingInvite.id, axis: VariantAxis.finish, value: 'gold_foil_envelope', price_delta: 8.00 },
  });

  // 9. PAPER & FINISH SAMPLE KIT (SAMPLE_KIT)
  console.log('Seeding / Updating: Paper & Finish Sample Kit (SAMPLE_KIT)...');
  const sampleKitSpec = {
    trim_size_mm: '148x210',
    bleed_mm: '0',
    safety_margin_mm: '0',
    dpi: 300,
    substrate: '350 GSM Artboard, Velvet Matte, Textured Invite Stock & Waterproof Vinyl',
    finishes: ['Sample Swatch Pack', '₹199 Credit Voucher'],
    requiresArtwork: false,
    fixedQuantity: 1,
    unit_weight_g: 250.0,
  };
  const sampleKitMatrix = [
    {
      gsm: 'Multi-Substrate Swatch Pack',
      quantities: [{ qty: 1, price: 199.00 }],
    },
  ];
  const sampleKit = await prisma.product.upsert({
    where: { sku: 'SAMPLE_KIT' },
    update: {
      name: 'Paper & Finish Sample Kit',
      slug: 'paper-finish-sample-kit',
      category: ProductCategory.sample_kits,
      base_price: 199.00,
      trimWidthMm: 148,
      trimHeightMm: 210,
      bleedMm: 0,
      defaultDpi: 300,
      pricingMatrix: sampleKitMatrix,
      spec: sampleKitSpec,
    },
    create: {
      sku: 'SAMPLE_KIT',
      category: ProductCategory.sample_kits,
      name: 'Paper & Finish Sample Kit',
      slug: 'paper-finish-sample-kit',
      base_price: 199.00,
      trimWidthMm: 148,
      trimHeightMm: 210,
      bleedMm: 0,
      defaultDpi: 300,
      pricingMatrix: sampleKitMatrix,
      spec: sampleKitSpec,
    },
  });

  await prisma.quantityTier.deleteMany({ where: { product_id: sampleKit.id } });
  await prisma.productVariantOption.deleteMany({ where: { product_id: sampleKit.id } });

  await prisma.quantityTier.createMany({
    data: [
      { product_id: sampleKit.id, min_quantity: 1, unit_price: 199.00 },
    ],
  });

  // 10. CUSTOM BILL BOOKS (BILL_BOOK)
  console.log('Seeding / Updating: Custom Bill Books (BILL_BOOK)...');
  const billBookSpec = {
    trim_size_mm: '148x210',
    bleed_mm: '3',
    safety_margin_mm: '4',
    binding_margin_mm: '12',
    dpi: 300,
    requiresArtwork: true,
    substrate: '70 GSM Maplitho (Single) / ~55 GSM Carbonless NCR (Duplicate & Triplicate)',
    finishes: ['Perforated Tear-Off Sheets', 'Hardboard Backing & Binding'],
    sizes: [
      { value: 'a5', label: 'A5 (148 × 210 mm)', trimWidthMm: 148, trimHeightMm: 210 },
      { value: 'a4', label: 'A4 (210 × 297 mm)', trimWidthMm: 210, trimHeightMm: 297 },
    ],
    copyTypes: [
      {
        value: 'single',
        label: 'Single Copy (1+0)',
        copyMultiplier: 1,
        defaultSets: '100',
        description: '70 GSM Maplitho (White), all sheets perforated',
      },
      {
        value: 'duplicate',
        label: 'Duplicate (1+1)',
        copyMultiplier: 2,
        defaultSets: '100',
        description: 'Carbonless NCR (~55 GSM: White Original + Yellow Copy), original perforated / copy stays bound',
      },
      {
        value: 'triplicate',
        label: 'Triplicate (1+2)',
        copyMultiplier: 3,
        defaultSets: '50',
        description: 'Carbonless NCR (~55 GSM: White + Pink + Yellow), first 2 perforated / 3rd copy stays bound',
      },
    ],
    setsPerBookOptions: [
      { value: '50', label: '50 Sets', setsPerBook: 50 },
      { value: '100', label: '100 Sets', setsPerBook: 100 },
    ],
    printColors: [
      { value: 'single_color', label: 'Single Color (Black/Blue)' },
      { value: 'full_color', label: 'Full Color (CMYK)' },
    ],
    bindingEdges: [
      { value: 'left', label: 'Left Edge' },
      { value: 'top', label: 'Top Edge' },
    ],
    defaultOptions: {
      size: 'a5',
      copyType: 'duplicate',
      setsPerBook: '100',
      printColor: 'single_color',
      bindingEdge: 'left',
      startingSerialNumber: '001',
    },
    weights_g: BILL_BOOK_WEIGHT_G,
  };
  const billBookMatrix = {
    tiers: [5, 10, 25, 50, 100],
    prices: BILL_BOOK_PRICE_MATRIX,
    cmykSurcharge: BILL_BOOK_CMYK_SURCHARGE,
    weightsG: BILL_BOOK_WEIGHT_G,
  };
  const billBook = await prisma.product.upsert({
    where: { sku: 'BILL_BOOK' },
    update: {
      name: 'Custom Bill Books',
      slug: 'custom-bill-books',
      category: ProductCategory.stationery_letterheads,
      base_price: 45.00,
      trimWidthMm: 148,
      trimHeightMm: 210,
      bleedMm: 3,
      defaultDpi: 300,
      pricingMatrix: billBookMatrix,
      spec: billBookSpec,
    },
    create: {
      sku: 'BILL_BOOK',
      category: ProductCategory.stationery_letterheads,
      name: 'Custom Bill Books',
      slug: 'custom-bill-books',
      base_price: 45.00,
      trimWidthMm: 148,
      trimHeightMm: 210,
      bleedMm: 3,
      defaultDpi: 300,
      pricingMatrix: billBookMatrix,
      spec: billBookSpec,
    },
  });

  await prisma.quantityTier.deleteMany({ where: { product_id: billBook.id } });
  await prisma.productVariantOption.deleteMany({ where: { product_id: billBook.id } });

  await prisma.quantityTier.createMany({
    data: [
      { product_id: billBook.id, min_quantity: 5, unit_price: 185.00 },
      { product_id: billBook.id, min_quantity: 10, unit_price: 162.00 },
      { product_id: billBook.id, min_quantity: 25, unit_price: 140.00 },
      { product_id: billBook.id, min_quantity: 50, unit_price: 126.00 },
      { product_id: billBook.id, min_quantity: 100, unit_price: 115.00 },
    ],
  });

  console.log('--- Multi-Product Commercial Catalog Seed Completed Successfully ---');
}

main()
  .catch((e) => {
    console.error('Seed execution failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
