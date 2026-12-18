import sharp from 'sharp';
import { StorageAdapter } from '../infrastructure/adapters/StorageAdapter';
import { MinioStorageAdapter } from '../infrastructure/adapters/MinioStorageAdapter';

export interface ProductDimensionProfile {
  sku: string;
  trimWidthMm: number;
  trimHeightMm: number;
  bleedMm: number;
  targetDpi: number;
}

export interface PreflightReport {
  status: 'PASSED' | 'WARNING' | 'FAILED';
  dpi: number;
  isDpiValid: boolean;
  dimensions: { widthPx: number; heightPx: number };
  targetDimensions?: {
    sku: string;
    trimWidthMm: number;
    trimHeightMm: number;
    bleedMm: number;
    targetDpi: number;
    expectedWidthPx: number;
    expectedHeightPx: number;
  };
  actualDimensions?: { widthPx: number; heightPx: number };
  bleedCompliant: boolean;
  colorSpace: string;
  warnings: string[];
  errors: string[];
  inspectedAt: string;
}

export const PRODUCT_PROFILES: Record<string, ProductDimensionProfile> = {
  VISITING_CARD: {
    sku: 'VISITING_CARD',
    trimWidthMm: 85,
    trimHeightMm: 55,
    bleedMm: 3,
    targetDpi: 300,
  },
  LETTERHEAD_A4: {
    sku: 'LETTERHEAD_A4',
    trimWidthMm: 210,
    trimHeightMm: 297,
    bleedMm: 3,
    targetDpi: 300,
  },
  FLYER_A5: {
    sku: 'FLYER_A5',
    trimWidthMm: 148,
    trimHeightMm: 210,
    bleedMm: 3,
    targetDpi: 300,
  },
  ENVELOPE_DL: {
    sku: 'ENVELOPE_DL',
    trimWidthMm: 110,
    trimHeightMm: 220,
    bleedMm: 3,
    targetDpi: 300,
  },
  BROCHURE_A4_TRIFOLD: {
    sku: 'BROCHURE_A4_TRIFOLD',
    trimWidthMm: 297,
    trimHeightMm: 210,
    bleedMm: 3,
    targetDpi: 300,
  },
  STICKER_LABEL: {
    sku: 'STICKER_LABEL',
    trimWidthMm: 50,
    trimHeightMm: 50,
    bleedMm: 3,
    targetDpi: 300,
  },
  THANK_YOU_CARD_A6: {
    sku: 'THANK_YOU_CARD_A6',
    trimWidthMm: 105,
    trimHeightMm: 148,
    bleedMm: 3,
    targetDpi: 300,
  },
  WEDDING_INVITE_5X7: {
    sku: 'WEDDING_INVITE_5X7',
    trimWidthMm: 127,
    trimHeightMm: 178,
    bleedMm: 3,
    targetDpi: 300,
  },
  BILL_BOOK: {
    sku: 'BILL_BOOK',
    trimWidthMm: 148,
    trimHeightMm: 210,
    bleedMm: 3,
    targetDpi: 300,
  },
};

export interface PreflightContext {
  size?: string;
  bindingEdge?: string;
}

export function resolveDimensionProfile(
  profileOrSku?: ProductDimensionProfile | string | null,
  context?: PreflightContext
): ProductDimensionProfile {
  if (profileOrSku && typeof profileOrSku === 'object') {
    return profileOrSku;
  }
  const key = (profileOrSku || 'VISITING_CARD').toUpperCase().replace(/-/g, '_');
  if (key === 'BILL_BOOK' || key.includes('BILL_BOOK') || key.includes('BILLBOOK')) {
    if (context?.size?.toLowerCase() === 'a4') {
      return {
        sku: 'BILL_BOOK',
        trimWidthMm: 210,
        trimHeightMm: 297,
        bleedMm: 3,
        targetDpi: 300,
      };
    }
    return PRODUCT_PROFILES.BILL_BOOK;
  }
  if (PRODUCT_PROFILES[key]) return PRODUCT_PROFILES[key];
  if (key.includes('BROCHURE')) return PRODUCT_PROFILES.BROCHURE_A4_TRIFOLD;
  if (key.includes('STICKER') || key.includes('LABEL')) return PRODUCT_PROFILES.STICKER_LABEL;
  if (key.includes('THANK_YOU') || key.includes('INSERT')) return PRODUCT_PROFILES.THANK_YOU_CARD_A6;
  if (key.includes('WEDDING') || key.includes('INVITE')) return PRODUCT_PROFILES.WEDDING_INVITE_5X7;
  if (key.includes('LETTERHEAD')) return PRODUCT_PROFILES.LETTERHEAD_A4;
  if (key.includes('FLYER')) return PRODUCT_PROFILES.FLYER_A5;
  if (key.includes('ENVELOPE')) return PRODUCT_PROFILES.ENVELOPE_DL;
  if (key.includes('VISITING') || key.includes('CARD')) return PRODUCT_PROFILES.VISITING_CARD;
  return PRODUCT_PROFILES.VISITING_CARD;
}

export class PreflightService {
  private storageAdapter: StorageAdapter;
  private bucketName: string;

  constructor(storageAdapter?: StorageAdapter) {
    this.storageAdapter = storageAdapter || new MinioStorageAdapter();
    this.bucketName = process.env.MINIO_BUCKET || 'pixeltopieces-uploads';
  }

  async inspectArtwork(
    fileId: string,
    profileOrSku?: ProductDimensionProfile | string | null,
    context?: PreflightContext
  ): Promise<PreflightReport> {
    const inspectedAt = new Date().toISOString();
    const profile = resolveDimensionProfile(profileOrSku, context);

    try {
      const exists = await this.storageAdapter.fileExists(this.bucketName, fileId);
      if (!exists) {
        return {
          status: 'FAILED',
          dpi: 0,
          isDpiValid: false,
          dimensions: { widthPx: 0, heightPx: 0 },
          actualDimensions: { widthPx: 0, heightPx: 0 },
          bleedCompliant: false,
          colorSpace: 'unknown',
          warnings: [],
          errors: [`Artwork file '${fileId}' not found in object storage bucket`],
          inspectedAt,
        };
      }

      const buffer = await this.storageAdapter.getFileBuffer(this.bucketName, fileId);
      return await this.inspectBuffer(buffer, profile, inspectedAt, context);
    } catch (err: any) {
      return {
        status: 'FAILED',
        dpi: 0,
        isDpiValid: false,
        dimensions: { widthPx: 0, heightPx: 0 },
        actualDimensions: { widthPx: 0, heightPx: 0 },
        bleedCompliant: false,
        colorSpace: 'unknown',
        warnings: [],
        errors: [`Preflight inspection failed: ${err.message}`],
        inspectedAt,
      };
    }
  }

  async analyzeArtwork(
    fileBuffer: Buffer,
    options?: ProductDimensionProfile | string | { profile?: ProductDimensionProfile; sku?: string }
  ): Promise<PreflightReport> {
    let profileOrSku: ProductDimensionProfile | string | undefined;
    if (options && typeof options === 'object' && ('profile' in options || 'sku' in options)) {
      profileOrSku = (options as any).profile || (options as any).sku;
    } else {
      profileOrSku = options as ProductDimensionProfile | string | undefined;
    }
    return this.inspectBuffer(fileBuffer, profileOrSku);
  }

  async inspectBuffer(
    buffer: Buffer,
    profileOrSku?: ProductDimensionProfile | string | null,
    inspectedAt = new Date().toISOString(),
    context?: PreflightContext
  ): Promise<PreflightReport> {
    const profile = resolveDimensionProfile(profileOrSku, context);
    const warnings: string[] = [];
    const errors: string[] = [];

    if (profile.sku === 'BILL_BOOK') {
      const edge = context?.bindingEdge?.toLowerCase() === 'top' ? 'top' : 'left';
      warnings.push(
        `Bill Book binding & perforation safety: keep critical text, table borders, and serial number boxes at least 12 mm clear of the ${edge} binding edge.`
      );
    }

    // 1. Calculate Expected Bleed Canvas in Pixels at Target DPI
    const totalWidthMm = profile.trimWidthMm + 2 * profile.bleedMm;
    const totalHeightMm = profile.trimHeightMm + 2 * profile.bleedMm;
    const expectedWidthPx = Math.round((totalWidthMm / 25.4) * profile.targetDpi);
    const expectedHeightPx = Math.round((totalHeightMm / 25.4) * profile.targetDpi);

    const targetDimensions = {
      sku: profile.sku,
      trimWidthMm: profile.trimWidthMm,
      trimHeightMm: profile.trimHeightMm,
      bleedMm: profile.bleedMm,
      targetDpi: profile.targetDpi,
      expectedWidthPx,
      expectedHeightPx,
    };

    try {
      const image = sharp(buffer);
      const metadata = await image.metadata();

      const widthPx = metadata.width || 0;
      const heightPx = metadata.height || 0;

      if (!widthPx || !heightPx) {
        return {
          status: 'FAILED',
          dpi: 0,
          isDpiValid: false,
          dimensions: { widthPx: 0, heightPx: 0 },
          targetDimensions,
          actualDimensions: { widthPx: 0, heightPx: 0 },
          bleedCompliant: false,
          colorSpace: 'unknown',
          warnings: [],
          errors: ['Unable to read image dimensions: zero or corrupt geometry'],
          inspectedAt,
        };
      }

      // Orientation matching: Compare largest dimension with largest expected, smallest with smallest
      const maxActual = Math.max(widthPx, heightPx);
      const minActual = Math.min(widthPx, heightPx);
      const maxExpected = Math.max(expectedWidthPx, expectedHeightPx);
      const minExpected = Math.min(expectedWidthPx, expectedHeightPx);

      // 2. Resolution (DPI): Calculate based on actual pixels relative to target canvas in inches
      const maxCanvasMm = Math.max(totalWidthMm, totalHeightMm);
      // For visiting cards, accommodate both 89x51mm (56mm with bleed) and 85x55mm (61mm with bleed)
      const minCanvasMm = profile.sku === 'VISITING_CARD'
        ? Math.min(Math.min(totalWidthMm, totalHeightMm), 56)
        : Math.min(totalWidthMm, totalHeightMm);

      const maxTargetInches = maxCanvasMm / 25.4;
      const effectiveMinInches = minCanvasMm / 25.4;

      const dpiW = Math.round(maxActual / maxTargetInches);
      const dpiH = Math.round(minActual / effectiveMinInches);
      const effectiveDpi = Math.min(dpiW, dpiH);
      const dpi = (metadata.density && metadata.density >= 300)
        ? Math.max(metadata.density, effectiveDpi)
        : effectiveDpi;

      const isDpiValid = dpi >= profile.targetDpi;
      if (!isDpiValid) {
        errors.push(
          `Resolution (${dpi} DPI) is below the minimum required threshold of ${profile.targetDpi} DPI for ${profile.sku}.`
        );
      }

      // 3. Bleed Margins: Must meet or exceed expected bleed dimensions (with 2px tolerance for rounding)
      // For visiting cards, accommodate both 85x55mm and 89x51mm commercial standards (min 660 px)
      const minThreshold = profile.sku === 'VISITING_CARD' ? Math.min(minExpected - 2, 660) : (minExpected - 2);
      const bleedCompliant = maxActual >= (maxExpected - 2) && minActual >= minThreshold;
      if (!bleedCompliant) {
        errors.push(
          `Canvas dimensions (${widthPx}x${heightPx} px) are below the required ${profile.bleedMm}mm bleed margin for ${profile.sku} (minimum expected: ${minExpected}x${maxExpected} px).`
        );
      }

      // 4. Color Space check: Detect color channels (cmyk, srgb, rgb)
      const colorSpace = (metadata.space || 'unknown').toLowerCase();
      const isCmyk = colorSpace === 'cmyk';
      if (!isCmyk) {
        warnings.push(
          `Artwork is in ${colorSpace.toUpperCase()} color space. Commercial offset presses require CMYK; colors may shift during automated plate conversion.`
        );
      }

      let status: 'PASSED' | 'WARNING' | 'FAILED' = 'PASSED';
      if (errors.length > 0) {
        status = 'FAILED';
      } else if (warnings.length > 0) {
        status = 'WARNING';
      }

      return {
        status,
        dpi,
        isDpiValid,
        dimensions: { widthPx, heightPx },
        targetDimensions,
        actualDimensions: { widthPx, heightPx },
        bleedCompliant,
        colorSpace,
        warnings,
        errors,
        inspectedAt,
      };
    } catch (err: any) {
      return {
        status: 'FAILED',
        dpi: 0,
        isDpiValid: false,
        dimensions: { widthPx: 0, heightPx: 0 },
        targetDimensions,
        actualDimensions: { widthPx: 0, heightPx: 0 },
        bleedCompliant: false,
        colorSpace: 'unknown',
        warnings: [],
        errors: [`Image analysis failed: ${err.message}`],
        inspectedAt,
      };
    }
  }
}
