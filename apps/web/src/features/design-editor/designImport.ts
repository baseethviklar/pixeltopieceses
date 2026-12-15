import {
    getDisplayCanvasSize,
    getDisplayPixelsPerMm,
    getExportDimensions,
    getSafeDisplayBounds,
    getTrimDisplayBounds,
} from './dimensions.ts';
import type { DesignFitMode, ProductDimensions } from './types.ts';

export const DESIGN_IMPORT_MAX_BYTES = 25 * 1024 * 1024; // 25 MB
export const DESIGN_IMPORT_MIN_DIMENSION_PX = 50;
export const DESIGN_IMPORT_MAX_DIMENSION_PX = 12000;
export const DESIGN_IMPORT_MAX_TOTAL_PIXELS = 48_000_000;

const ALLOWED_EXTENSIONS = ['.png', '.jpg', '.jpeg'];
const ALLOWED_MIME_TYPES = new Set([
    'image/png',
    'image/x-png',
    'image/jpeg',
    'image/jpg',
    'image/pjpeg',
]);

export interface FileValidationResult {
    valid: boolean;
    error?: string;
    detectedMime?: 'image/png' | 'image/jpeg';
}

export interface DesignPlacementResult {
    left: number;
    top: number;
    scaleX: number;
    scaleY: number;
    placedWidth: number;
    placedHeight: number;
    effectiveDpi: number | null;
    targetDpi: number;
    isLowResolution: boolean;
    hasAspectMismatch: boolean;
    warnings: string[];
}

export interface PreparedDesignImport {
    dataUrl: string;
    originalDataUrl: string;
    naturalWidth: number;
    naturalHeight: number;
    wasOptimizedForStorage: boolean;
    placement: DesignPlacementResult;
    edgeBackgroundColor: string | null;
}

/**
 * Inspect file header magic bytes to verify genuine PNG or JPEG content.
 */
export function detectDesignMagicBytes(
    bytes: Uint8Array,
): 'image/png' | 'image/jpeg' | null {
    if (bytes.length < 4) return null;

    if (
        bytes.length >= 8 &&
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a
    ) {
        return 'image/png';
    }

    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
        return 'image/jpeg';
    }

    return null;
}

/**
 * Validate file metadata (name extension, MIME type, and file size) for Design Import.
 */
export function validateDesignImportFileMeta(file: {
    name: string;
    type?: string;
    size: number;
}): FileValidationResult {
    const fileName = (file.name || '').trim().toLowerCase();
    const mime = (file.type || '').trim().toLowerCase();

    if (!Number.isFinite(file.size) || file.size <= 0) {
        return { valid: false, error: 'Selected design file is empty.' };
    }

    if (file.size > DESIGN_IMPORT_MAX_BYTES) {
        return {
            valid: false,
            error: 'Design file exceeds the 25 MB limit. Please upload a smaller PNG or JPG.',
        };
    }

    const hasValidExt = ALLOWED_EXTENSIONS.some((ext) => fileName.endsWith(ext));
    const hasValidMime = mime !== '' && ALLOWED_MIME_TYPES.has(mime);
    const isGenericMime =
        mime === '' ||
        mime === 'application/octet-stream' ||
        mime === 'binary/octet-stream';

    if (!hasValidMime && !(isGenericMime && hasValidExt)) {
        return {
            valid: false,
            error: 'Unsupported design file type. Please upload a PNG, JPG, or JPEG image.',
        };
    }

    if (!hasValidExt && !hasValidMime) {
        return {
            valid: false,
            error: 'Unsupported file extension. Allowed formats: PNG, JPG, JPEG.',
        };
    }

    return { valid: true };
}

/**
 * Validate natural pixel dimensions of an uploaded printable design.
 */
export function validateImageDimensions(
    width: number,
    height: number,
): FileValidationResult {
    if (
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        width < DESIGN_IMPORT_MIN_DIMENSION_PX ||
        height < DESIGN_IMPORT_MIN_DIMENSION_PX
    ) {
        return {
            valid: false,
            error: `Image dimensions (${width}×${height} px) are too small. Minimum size is ${DESIGN_IMPORT_MIN_DIMENSION_PX}×${DESIGN_IMPORT_MIN_DIMENSION_PX} px.`,
        };
    }

    if (
        width > DESIGN_IMPORT_MAX_DIMENSION_PX ||
        height > DESIGN_IMPORT_MAX_DIMENSION_PX ||
        width * height > DESIGN_IMPORT_MAX_TOTAL_PIXELS
    ) {
        return {
            valid: false,
            error: `Image dimensions (${width}×${height} px) exceed the safe browser limit (${DESIGN_IMPORT_MAX_DIMENSION_PX} px max per side).`,
        };
    }

    return { valid: true };
}

/**
 * Calculate aspect-preserving placement bounds and print resolution diagnostics
 * for fitting an uploaded design onto the product canvas.
 */
export function computeDesignPlacement(
    imageWidth: number,
    imageHeight: number,
    dimensions: ProductDimensions,
    mode: DesignFitMode = 'trim',
): DesignPlacementResult {
    const canvas = getDisplayCanvasSize(dimensions);
    const trim = getTrimDisplayBounds(dimensions);
    const safe = getSafeDisplayBounds(dimensions);
    const pxPerMm = getDisplayPixelsPerMm(dimensions);
    const targetDpi =
        Number.isFinite(dimensions.dpi) && dimensions.dpi > 0
            ? dimensions.dpi
            : 300;

    const targetBox =
        mode === 'safe'
            ? safe
            : mode === 'bleed'
              ? { left: 0, top: 0, width: canvas.width, height: canvas.height }
              : trim;

    // Preserve aspect ratio: contain inside trim/safe; cover full bleed if 'bleed'.
    const scale =
        mode === 'bleed'
            ? Math.max(targetBox.width / imageWidth, targetBox.height / imageHeight)
            : Math.min(targetBox.width / imageWidth, targetBox.height / imageHeight);

    const placedWidth = imageWidth * scale;
    const placedHeight = imageHeight * scale;
    const left = targetBox.left + (targetBox.width - placedWidth) / 2;
    const top = targetBox.top + (targetBox.height - placedHeight) / 2;

    const placedInchesW = placedWidth / pxPerMm / 25.4;
    const placedInchesH = placedHeight / pxPerMm / 25.4;
    const dpiW = placedInchesW > 0 ? imageWidth / placedInchesW : 0;
    const dpiH = placedInchesH > 0 ? imageHeight / placedInchesH : 0;
    const effectiveDpi =
        dpiW > 0 && dpiH > 0 ? Math.round(Math.min(dpiW, dpiH)) : null;

    const isLowResolution =
        effectiveDpi !== null && effectiveDpi < Math.round(targetDpi * 0.9);

    const imageAspect = imageWidth / imageHeight;
    const targetAspect = targetBox.width / targetBox.height;
    const aspectDiffRatio =
        Math.abs(imageAspect - targetAspect) / Math.max(imageAspect, targetAspect);
    const hasAspectMismatch = aspectDiffRatio > 0.25;

    const warnings: string[] = [];
    if (isLowResolution && effectiveDpi !== null) {
        warnings.push(
            `Low print resolution (~${effectiveDpi} DPI vs ${targetDpi} DPI recommended). Text and logos can still be extracted cleanly as crisp editable layers.`,
        );
    }
    if (hasAspectMismatch) {
        warnings.push(
            'Uploaded image aspect ratio differs from the product trim proportions; fitted proportionally without stretching.',
        );
    }

    return {
        left,
        top,
        scaleX: scale,
        scaleY: scale,
        placedWidth,
        placedHeight,
        effectiveDpi,
        targetDpi,
        isLowResolution,
        hasAspectMismatch,
        warnings,
    };
}

function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            if (reader.result instanceof ArrayBuffer) {
                resolve(reader.result);
            } else {
                reject(new Error('Failed to read uploaded file bytes.'));
            }
        };
        reader.onerror = () =>
            reject(reader.error || new Error('Failed to read file bytes.'));
        reader.readAsArrayBuffer(file);
    });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () =>
            reject(new Error('Unable to decode image. The file may be corrupted.'));
        img.src = src;
    });
}

/**
 * Sample the perimeter of an ImageData buffer to infer a uniform canvas bleed color if present.
 */
export function detectUniformEdgeColor(
    imageData: ImageData,
): string | null {
    const { data, width, height } = imageData;
    if (width < 4 || height < 4) return null;

    const samples: Array<[number, number, number]> = [];
    const stepX = Math.max(1, Math.floor(width / 24));
    const stepY = Math.max(1, Math.floor(height / 24));

    const pushPixel = (x: number, y: number) => {
        const idx = (y * width + x) * 4;
        if (data[idx + 3] < 200) return;
        samples.push([data[idx], data[idx + 1], data[idx + 2]]);
    };

    for (let x = 0; x < width; x += stepX) {
        pushPixel(x, 0);
        pushPixel(x, height - 1);
    }
    for (let y = 0; y < height; y += stepY) {
        pushPixel(0, y);
        pushPixel(width - 1, y);
    }

    if (samples.length < 8) return null;

    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    for (const [r, g, b] of samples) {
        sumR += r;
        sumG += g;
        sumB += b;
    }
    const meanR = sumR / samples.length;
    const meanG = sumG / samples.length;
    const meanB = sumB / samples.length;

    let maxDist = 0;
    for (const [r, g, b] of samples) {
        const dist = Math.hypot(r - meanR, g - meanG, b - meanB);
        if (dist > maxDist) maxDist = dist;
    }

    // Only suggest edge fill if outer edges are consistently uniform.
    if (maxDist > 26) return null;

    const toHex = (v: number) =>
        Math.max(0, Math.min(255, Math.round(v)))
            .toString(16)
            .padStart(2, '0');

    return `#${toHex(meanR)}${toHex(meanG)}${toHex(meanB)}`;
}

/**
 * Validate, decode, preserve >=300 DPI print quality, and optimize oversized imported
 * printable designs so browser persistence and canvas editing remain responsive.
 */
export async function prepareImportedDesignAsset(
    file: File,
    dimensions: ProductDimensions,
    mode: DesignFitMode = 'trim',
): Promise<PreparedDesignImport> {
    const metaCheck = validateDesignImportFileMeta(file);
    if (!metaCheck.valid) {
        throw new Error(metaCheck.error || 'Invalid design file.');
    }

    const buffer = await readFileAsArrayBuffer(file);
    const bytes = new Uint8Array(buffer);
    const detectedMime = detectDesignMagicBytes(bytes);
    if (!detectedMime) {
        throw new Error(
            'File contents do not match a valid PNG or JPG/JPEG image.',
        );
    }

    const blob = new Blob([buffer], { type: detectedMime });
    const objectUrl = URL.createObjectURL(blob);

    try {
        const img = await loadImageElement(objectUrl);
        const rawWidth = img.naturalWidth || img.width;
        const rawHeight = img.naturalHeight || img.height;

        const dimCheck = validateImageDimensions(rawWidth, rawHeight);
        if (!dimCheck.valid) {
            throw new Error(dimCheck.error || 'Unsupported image dimensions.');
        }

        // Preserve at least the 300 DPI export target resolution (capped reasonably for browser storage).
        const exportDims = getExportDimensions(dimensions);
        const minPreservedLongEdge = Math.max(
            exportDims.width,
            exportDims.height,
            2400,
        );
        const maxAllowedLongEdge = Math.max(minPreservedLongEdge, 3200);
        const longEdge = Math.max(rawWidth, rawHeight);
        const downscaleRatio =
            longEdge > maxAllowedLongEdge ? maxAllowedLongEdge / longEdge : 1;

        const targetWidth = Math.max(1, Math.round(rawWidth * downscaleRatio));
        const targetHeight = Math.max(1, Math.round(rawHeight * downscaleRatio));

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;

        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
            throw new Error('Unable to initialize canvas for image import.');
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

        const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
        const edgeBackgroundColor = detectUniformEdgeColor(imageData);

        let hasTransparency = false;
        if (detectedMime === 'image/png') {
            for (let i = 3; i < imageData.data.length; i += 16) {
                if (imageData.data[i] < 250) {
                    hasTransparency = true;
                    break;
                }
            }
        }

        let dataUrl = canvas.toDataURL('image/png');
        let wasOptimizedForStorage = downscaleRatio < 1;

        // If opaque raster PNG data URL is too large for localStorage (~1.8 MB+), encode high-quality JPEG.
        if (!hasTransparency && dataUrl.length > 1_800_000) {
            const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.92);
            if (jpegDataUrl.length < dataUrl.length) {
                dataUrl = jpegDataUrl;
                wasOptimizedForStorage = true;
            }
        }

        const placement = computeDesignPlacement(
            targetWidth,
            targetHeight,
            dimensions,
            mode,
        );

        return {
            dataUrl,
            originalDataUrl: dataUrl,
            naturalWidth: targetWidth,
            naturalHeight: targetHeight,
            wasOptimizedForStorage,
            placement,
            edgeBackgroundColor,
        };
    } finally {
        URL.revokeObjectURL(objectUrl);
    }
}
