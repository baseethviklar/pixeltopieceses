export interface ProductQuantityRule {
  sku: string | null;
  minQuantity: number;
  step: number;
  moqLabel: string;
  unitLabel: string;
}

export interface QuantityRuleInput {
  sku?: string | null;
  slug?: string | null;
  productSlug?: string | null;
  category?: string | null;
  minQuantity?: number | null;
  quantityStep?: number | null;
  baseTierMinQuantities?: number[];
}

export const SKU_QUANTITY_RULES: Record<string, ProductQuantityRule> = {
  VISITING_CARD: {
    sku: 'VISITING_CARD',
    minQuantity: 100,
    step: 50,
    moqLabel: '100',
    unitLabel: 'card',
  },
  LETTERHEAD_A4: {
    sku: 'LETTERHEAD_A4',
    minQuantity: 100,
    step: 50,
    moqLabel: '100',
    unitLabel: 'sheet',
  },
  FLYER_A5: {
    sku: 'FLYER_A5',
    minQuantity: 100,
    step: 50,
    moqLabel: '100',
    unitLabel: 'unit',
  },
  ENVELOPE_DL: {
    sku: 'ENVELOPE_DL',
    minQuantity: 100,
    step: 50,
    moqLabel: '100',
    unitLabel: 'env',
  },
  BROCHURE_A4_TRIFOLD: {
    sku: 'BROCHURE_A4_TRIFOLD',
    minQuantity: 100,
    step: 50,
    moqLabel: '100',
    unitLabel: 'brochure',
  },
  STICKER_LABEL: {
    sku: 'STICKER_LABEL',
    minQuantity: 100,
    step: 50,
    moqLabel: '100',
    unitLabel: 'sticker',
  },
  THANK_YOU_CARD_A6: {
    sku: 'THANK_YOU_CARD_A6',
    minQuantity: 100,
    step: 50,
    moqLabel: '100',
    unitLabel: 'card',
  },
  WEDDING_INVITE_5X7: {
    sku: 'WEDDING_INVITE_5X7',
    minQuantity: 50,
    step: 50,
    moqLabel: '50',
    unitLabel: 'card',
  },
  SAMPLE_KIT: {
    sku: 'SAMPLE_KIT',
    minQuantity: 1,
    step: 1,
    moqLabel: '1',
    unitLabel: 'kit',
  },
  BILL_BOOK: {
    sku: 'BILL_BOOK',
    minQuantity: 5,
    step: 5,
    moqLabel: '5',
    unitLabel: 'book',
  },
};

function formatMoqLabel(minQuantity: number): string {
  return minQuantity >= 1000 && minQuantity % 1000 === 0
    ? `${minQuantity / 1000}k`
    : String(minQuantity);
}

function resolveSkuKey(input: QuantityRuleInput): string | null {
  if (input.sku) {
    const normalizedSku = input.sku.toUpperCase().replace(/-/g, '_');
    if (SKU_QUANTITY_RULES[normalizedSku]) {
      return normalizedSku;
    }
  }

  const slug = (input.productSlug || input.slug || '').toLowerCase();
  if (slug.includes('bill-book') || slug.includes('billbook')) return 'BILL_BOOK';
  if (slug.includes('sample-kit')) return 'SAMPLE_KIT';
  if (slug.includes('brochure')) return 'BROCHURE_A4_TRIFOLD';
  if (slug.includes('sticker') || slug.includes('label')) return 'STICKER_LABEL';
  if (slug.includes('thank-you') || slug.includes('insert')) return 'THANK_YOU_CARD_A6';
  if (slug.includes('wedding') || slug.includes('invite')) return 'WEDDING_INVITE_5X7';
  if (slug.includes('letterhead')) return 'LETTERHEAD_A4';
  if (slug.includes('flyer')) return 'FLYER_A5';
  if (slug.includes('envelope') || slug === 'dl') return 'ENVELOPE_DL';
  if (slug.includes('visiting') || slug.includes('card')) return 'VISITING_CARD';

  const category = (input.category || '').toLowerCase();
  if (category.includes('sample')) return 'SAMPLE_KIT';
  if (category.includes('events') || category.includes('invitation')) return 'WEDDING_INVITE_5X7';
  if (category.includes('letterhead') || category === 'stationery') return 'LETTERHEAD_A4';
  if (category.includes('flyer') || category === 'marketing') return 'FLYER_A5';
  if (category.includes('envelope')) return 'ENVELOPE_DL';
  if (category.includes('visiting') || category.includes('card')) return 'VISITING_CARD';

  return null;
}

/**
 * Centralized MOQ, increment step, and unit label configuration across product & cart views.
 */
export function getProductQuantityRule(input: QuantityRuleInput): ProductQuantityRule {
  const skuKey = resolveSkuKey(input);
  const baseRule = skuKey
    ? SKU_QUANTITY_RULES[skuKey]
    : {
        sku: input.sku ?? null,
        minQuantity: 100,
        step: 50,
        moqLabel: '100',
        unitLabel: 'unit',
      };

  const validTiers = (input.baseTierMinQuantities || []).filter(
    (qty) => Number.isFinite(qty) && qty > 0,
  );
  if (validTiers.length > 0) {
    const minQuantity = Math.min(...validTiers);
    const step =
      minQuantity === 1
        ? 1
        : minQuantity === 5
        ? 5
        : minQuantity >= 1000
        ? 1000
        : minQuantity >= 500
        ? 500
        : 50;
    return {
      ...baseRule,
      minQuantity,
      step,
      moqLabel: formatMoqLabel(minQuantity),
    };
  }

  if (
    typeof input.minQuantity === 'number' &&
    input.minQuantity > 0 &&
    typeof input.quantityStep === 'number' &&
    input.quantityStep > 0
  ) {
    return {
      ...baseRule,
      minQuantity: input.minQuantity,
      step: input.quantityStep,
      moqLabel: formatMoqLabel(input.minQuantity),
    };
  }

  return baseRule;
}

/**
 * Validate whether a quantity meets product MOQ and increment step constraints.
 */
export function validateProductQuantity(
  quantity: number,
  input: QuantityRuleInput,
): { valid: true } | { valid: false; error: string } {
  const rule = getProductQuantityRule(input);
  if (!Number.isInteger(quantity) || quantity < rule.minQuantity || quantity % rule.step !== 0) {
    return {
      valid: false,
      error: `Quantity must be at least ${rule.minQuantity.toLocaleString()} and in multiples of ${rule.step.toLocaleString()}`,
    };
  }

  return { valid: true };
}
