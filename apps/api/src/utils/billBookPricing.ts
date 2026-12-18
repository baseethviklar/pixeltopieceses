export type BillBookSize = 'a5' | 'a4';
export type BillBookCopyType = 'single' | 'duplicate' | 'triplicate';
export type BillBookSets = '50' | '100';
export type BillBookPrintColor = 'single_color' | 'full_color';
export type BillBookBindingEdge = 'left' | 'top';

export interface BillBookTierPrices {
  5: number;
  10: number;
  25: number;
  50: number;
  100: number;
}

export const BILL_BOOK_QUANTITY_SLABS = [5, 10, 25, 50, 100] as const;

export const BILL_BOOK_COPY_MULTIPLIERS: Record<BillBookCopyType, 1 | 2 | 3> = {
  single: 1,
  duplicate: 2,
  triplicate: 3,
};

export const BILL_BOOK_WEIGHT_G: Record<
  BillBookSize,
  Record<BillBookCopyType, Record<BillBookSets, number>>
> = {
  a5: {
    single: { '50': 160, '100': 275 },
    duplicate: { '50': 225, '100': 400 },
    triplicate: { '50': 310, '100': 575 },
  },
  a4: {
    single: { '50': 330, '100': 560 },
    duplicate: { '50': 450, '100': 800 },
    triplicate: { '50': 625, '100': 1145 },
  },
};

export const BILL_BOOK_PRICE_MATRIX: Record<
  BillBookSize,
  Record<BillBookCopyType, Record<BillBookSets, BillBookTierPrices>>
> = {
  a5: {
    single: {
      '50': { 5: 85, 10: 72, 25: 58, 50: 50, 100: 45 },
      '100': { 5: 120, 10: 102, 25: 85, 50: 74, 100: 66 },
    },
    duplicate: {
      '50': { 5: 125, 10: 108, 25: 92, 50: 82, 100: 75 },
      '100': { 5: 185, 10: 162, 25: 140, 50: 126, 100: 115 },
    },
    triplicate: {
      '50': { 5: 175, 10: 152, 25: 130, 50: 115, 100: 105 },
      '100': { 5: 260, 10: 228, 25: 196, 50: 176, 100: 162 },
    },
  },
  a4: {
    single: {
      '50': { 5: 135, 10: 116, 25: 98, 50: 88, 100: 79 },
      '100': { 5: 195, 10: 170, 25: 145, 50: 130, 100: 118 },
    },
    duplicate: {
      '50': { 5: 205, 10: 178, 25: 152, 50: 136, 100: 124 },
      '100': { 5: 295, 10: 258, 25: 222, 50: 198, 100: 185 },
    },
    triplicate: {
      '50': { 5: 285, 10: 248, 25: 212, 50: 190, 100: 174 },
      '100': { 5: 415, 10: 362, 25: 310, 50: 278, 100: 258 },
    },
  },
};

export const BILL_BOOK_CMYK_SURCHARGE: BillBookTierPrices = {
  5: 40,
  10: 36,
  25: 32,
  50: 28,
  100: 25,
};

function resolveSlabKey(quantity: number): keyof BillBookTierPrices {
  if (quantity >= 100) return 100;
  if (quantity >= 50) return 50;
  if (quantity >= 25) return 25;
  if (quantity >= 10) return 10;
  return 5;
}

export interface BillBookCalculationResult {
  unit_price: number;
  total: number;
  breakdown: Record<string, number>;
  unit_weight_g: number;
  total_weight_g: number;
  setsPerBook: 50 | 100;
  copyMultiplier: 1 | 2 | 3;
  totalSheets: number;
  normalizedOptions: {
    size: BillBookSize;
    copyType: BillBookCopyType;
    setsPerBook: BillBookSets;
    printColor: BillBookPrintColor;
    bindingEdge: BillBookBindingEdge;
    startingSerialNumber: string;
  };
}

/**
 * Validate options and calculate per-book price and shipping weight for BILL_BOOK.
 */
export function calculateBillBookPricing(
  quantity: number,
  options: Record<string, string> = {},
): BillBookCalculationResult {
  const rawSize = (options.size ?? 'a5').toLowerCase();
  if (rawSize !== 'a5' && rawSize !== 'a4') {
    throw new Error(`Invalid option: size=${options.size}. Allowed: a5, a4`);
  }
  const size: BillBookSize = rawSize;

  const rawCopyType = (options.copyType ?? 'duplicate').toLowerCase();
  if (rawCopyType !== 'single' && rawCopyType !== 'duplicate' && rawCopyType !== 'triplicate') {
    throw new Error(
      `Invalid option: copyType=${options.copyType}. Allowed: single, duplicate, triplicate`,
    );
  }
  const copyType: BillBookCopyType = rawCopyType;

  const defaultSets: BillBookSets = copyType === 'triplicate' ? '50' : '100';
  const rawSets = String(options.setsPerBook ?? defaultSets).trim();
  if (rawSets !== '50' && rawSets !== '100') {
    throw new Error(`Invalid option: setsPerBook=${rawSets}. Allowed: 50, 100`);
  }
  const setsPerBook: BillBookSets = rawSets;

  const rawColor = (options.printColor ?? 'single_color').toLowerCase();
  if (rawColor !== 'single_color' && rawColor !== 'full_color') {
    throw new Error(
      `Invalid option: printColor=${options.printColor}. Allowed: single_color, full_color`,
    );
  }
  const printColor: BillBookPrintColor = rawColor;

  const rawBindingEdge = (options.bindingEdge ?? 'left').toLowerCase();
  if (rawBindingEdge !== 'left' && rawBindingEdge !== 'top') {
    throw new Error(
      `Invalid option: bindingEdge=${options.bindingEdge}. Allowed: left, top`,
    );
  }
  const bindingEdge: BillBookBindingEdge = rawBindingEdge;

  const startingSerialNumber =
    options.startingSerialNumber !== undefined && options.startingSerialNumber !== ''
      ? String(options.startingSerialNumber).trim()
      : '001';
  if (!/^\d{1,8}$/.test(startingSerialNumber)) {
    throw new Error(
      'Invalid option: startingSerialNumber must be 1 to 8 digits (e.g. 001)',
    );
  }

  const slab = resolveSlabKey(quantity);
  const baseUnitPrice = BILL_BOOK_PRICE_MATRIX[size][copyType][setsPerBook][slab];
  const colorSurcharge = printColor === 'full_color' ? BILL_BOOK_CMYK_SURCHARGE[slab] : 0;

  const unit_price = Math.round((baseUnitPrice + colorSurcharge) * 100) / 100;
  const total = Math.round(unit_price * quantity * 100) / 100;

  const unit_weight_g = BILL_BOOK_WEIGHT_G[size][copyType][setsPerBook];
  const total_weight_g = unit_weight_g * quantity;
  const setsNum = setsPerBook === '50' ? 50 : 100;
  const copyMultiplier = BILL_BOOK_COPY_MULTIPLIERS[copyType];

  return {
    unit_price,
    total,
    breakdown: {
      base_tier: baseUnitPrice,
      ...(colorSurcharge > 0 ? { print_color_cmyk: colorSurcharge } : {}),
    },
    unit_weight_g,
    total_weight_g,
    setsPerBook: setsNum,
    copyMultiplier,
    totalSheets: setsNum * copyMultiplier,
    normalizedOptions: {
      size,
      copyType,
      setsPerBook,
      printColor,
      bindingEdge,
      startingSerialNumber,
    },
  };
}
