import type {
    CanvasSize,
    DisplayBounds,
    ExportDimensions,
    ProductDimensions,
} from './types';

const DEFAULT_BLEED_MM = 3;
const DEFAULT_SAFETY_MARGIN_MM = 3;
const DEFAULT_DPI = 300;
const MAX_DISPLAY_WIDTH_PX = 560;
const MAX_DISPLAY_HEIGHT_PX = 400;
const MAX_DISPLAY_PIXELS_PER_MM = 7;

/**
 * Calculate the full-bleed dimensions in millimeters.
 */
export function getFullBleedSize(dimensions: ProductDimensions) {
    const { trimWidthMm, trimHeightMm, bleedMm } = dimensions;

    return {
        widthMm: trimWidthMm + bleedMm * 2,
        heightMm: trimHeightMm + bleedMm * 2,
    };
}

/**
 * Convert millimeters to pixels at the requested DPI.
 */
export function mmToPixels(mm: number, dpi: number): number {
    return Math.round((mm / 25.4) * dpi);
}

/**
 * Calculate the exact 300 DPI full-bleed export dimensions expected by pre-flight.
 */
export function getExportDimensions(
    dimensions: ProductDimensions,
): ExportDimensions {
    const fullBleed = getFullBleedSize(dimensions);
    const safeDpi =
        Number.isFinite(dimensions.dpi) && dimensions.dpi > 0
            ? dimensions.dpi
            : DEFAULT_DPI;

    return {
        width: mmToPixels(fullBleed.widthMm, safeDpi),
        height: mmToPixels(fullBleed.heightMm, safeDpi),
    };
}

/**
 * Calculate a responsive display scale (px per mm) so any product fits comfortably.
 */
export function getDisplayPixelsPerMm(dimensions: ProductDimensions): number {
    const fullBleed = getFullBleedSize(dimensions);

    return Math.min(
        MAX_DISPLAY_WIDTH_PX / fullBleed.widthMm,
        MAX_DISPLAY_HEIGHT_PX / fullBleed.heightMm,
        MAX_DISPLAY_PIXELS_PER_MM,
    );
}

/**
 * Calculate a comfortable on-screen canvas size preserving exact print aspect ratio.
 */
export function getDisplayCanvasSize(
    dimensions: ProductDimensions,
): CanvasSize {
    const fullBleed = getFullBleedSize(dimensions);
    const scale = getDisplayPixelsPerMm(dimensions);

    return {
        width: Math.round(fullBleed.widthMm * scale),
        height: Math.round(fullBleed.heightMm * scale),
    };
}

/**
 * Calculate the finished trim box bounds in display canvas coordinates.
 */
export function getTrimDisplayBounds(
    dimensions: ProductDimensions,
): DisplayBounds {
    const canvas = getDisplayCanvasSize(dimensions);
    const scale = getDisplayPixelsPerMm(dimensions);
    const bleedPx = dimensions.bleedMm * scale;

    return {
        left: bleedPx,
        top: bleedPx,
        width: Math.max(10, canvas.width - bleedPx * 2),
        height: Math.max(10, canvas.height - bleedPx * 2),
    };
}

/**
 * Calculate the safe margin box bounds in display canvas coordinates.
 */
export function getSafeDisplayBounds(
    dimensions: ProductDimensions,
): DisplayBounds {
    const canvas = getDisplayCanvasSize(dimensions);
    const scale = getDisplayPixelsPerMm(dimensions);
    const insetPx = (dimensions.bleedMm + dimensions.safetyMarginMm) * scale;

    return {
        left: insetPx,
        top: insetPx,
        width: Math.max(10, canvas.width - insetPx * 2),
        height: Math.max(10, canvas.height - insetPx * 2),
    };
}

/**
 * Read dimensions from the product API response and selected variant options.
 */
export function getProductDimensions(
    product: {
        sku?: string | null;
        trimWidthMm?: number | null;
        trimHeightMm?: number | null;
        bleedMm?: number | null;
        defaultDpi?: number | null;
        spec?: {
            safety_margin_mm?: string | number;
            bleed_mm?: string | number;
            dpi?: number;
        };
    },
    selectedOptions?: Record<string, string>,
): ProductDimensions {
    const parsePositiveNumber = (
        value: unknown,
        fallback: number,
    ): number => {
        const parsed = Number(value);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
    };

    let trimWidthMm = parsePositiveNumber(product.trimWidthMm, 85);
    let trimHeightMm = parsePositiveNumber(product.trimHeightMm, 55);

    // DL envelopes display visually as landscape 220x110mm (pre-flight is orientation-agnostic).
    if (product.sku === 'ENVELOPE_DL' && trimWidthMm < trimHeightMm) {
        [trimWidthMm, trimHeightMm] = [trimHeightMm, trimWidthMm];
    }

    // Square visiting cards use 85x85mm so they match 1:1 geometry while passing pre-flight.
    if (product.sku === 'VISITING_CARD' && selectedOptions?.shape === 'square') {
        trimWidthMm = 85;
        trimHeightMm = 85;
    }

    return {
        trimWidthMm,
        trimHeightMm,
        bleedMm: parsePositiveNumber(
            product.bleedMm ?? product.spec?.bleed_mm,
            DEFAULT_BLEED_MM,
        ),
        safetyMarginMm: parsePositiveNumber(
            product.spec?.safety_margin_mm,
            DEFAULT_SAFETY_MARGIN_MM,
        ),
        dpi: parsePositiveNumber(
            product.defaultDpi ?? product.spec?.dpi,
            DEFAULT_DPI,
        ),
    };
}
