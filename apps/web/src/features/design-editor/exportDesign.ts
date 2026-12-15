import { StaticCanvas } from 'fabric';

import { getDisplayCanvasSize, getExportDimensions } from './dimensions';
import { addPngDpiMetadata } from './pngMetadata';
import type { PreflightSummary, ProductDimensions } from './types';

export { addPngDpiMetadata };

function isDefaultWhiteBackground(bg: unknown): boolean {
    if (!bg) return true;
    if (typeof bg !== 'string') return false;

    const normalized = bg.trim().toLowerCase();

    return (
        normalized === '#ffffff' ||
        normalized === '#fff' ||
        normalized === 'white' ||
        normalized === 'rgb(255, 255, 255)' ||
        normalized === 'rgba(255, 255, 255, 1)'
    );
}

/**
 * Determine whether a serialized Fabric side contains user artwork.
 */
export function hasVisibleArtwork(
    designJson: Record<string, unknown> | null | undefined,
): boolean {
    if (!designJson) return false;

    const objects = Array.isArray(designJson.objects)
        ? designJson.objects
        : [];

    if (objects.length > 0) return true;

    const bg = designJson.background ?? designJson.backgroundColor;

    return !isDefaultWhiteBackground(bg);
}

/**
 * Convert a PNG Blob into a data URL preserving embedded PNG chunks.
 */
async function blobToDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = () => {
            if (typeof reader.result === 'string') {
                resolve(reader.result);
            } else {
                reject(new Error('Failed to encode exported PNG data URL.'));
            }
        };
        reader.onerror = () =>
            reject(reader.error || new Error('Failed to read exported PNG.'));

        reader.readAsDataURL(blob);
    });
}

/**
 * Normalize legacy `backgroundColor` keys onto Fabric v6 `background` before `loadFromJSON`.
 */
export function normalizeFabricJsonBackground(
    designJson: Record<string, unknown>,
): Record<string, unknown> {
    if (!designJson.background && typeof designJson.backgroundColor === 'string') {
        return {
            ...designJson,
            background: designJson.backgroundColor,
        };
    }
    return designJson;
}

/**
 * Render a serialized Fabric design JSON to an exact 300 DPI PNG Blob via offscreen StaticCanvas.
 */
export async function renderDesignToPngBlob(
    designJson: Record<string, unknown>,
    dimensions: ProductDimensions,
): Promise<{ blob: Blob; dataUrl: string; width: number; height: number }> {
    const displaySize = getDisplayCanvasSize(dimensions);
    const exportDims = getExportDimensions(dimensions);

    const sourceEl = document.createElement('canvas');
    sourceEl.width = displaySize.width;
    sourceEl.height = displaySize.height;

    const staticCanvas = new StaticCanvas(sourceEl, {
        width: displaySize.width,
        height: displaySize.height,
        backgroundColor: '#ffffff',
    });

    try {
        await staticCanvas.loadFromJSON(normalizeFabricJsonBackground(designJson));

        if (!staticCanvas.backgroundColor) {
            staticCanvas.backgroundColor = '#ffffff';
        }

        staticCanvas.renderAll();

        // Upscale smoothly to slightly >= target dimensions, then draw onto exact pixel target.
        const multiplier = Math.max(
            exportDims.width / displaySize.width,
            exportDims.height / displaySize.height,
        );
        const hiResCanvas = staticCanvas.toCanvasElement(multiplier);

        const targetCanvas = document.createElement('canvas');
        targetCanvas.width = exportDims.width;
        targetCanvas.height = exportDims.height;

        const ctx = targetCanvas.getContext('2d');
        if (!ctx) {
            throw new Error('Unable to initialize 2D context for print export.');
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, exportDims.width, exportDims.height);
        ctx.drawImage(hiResCanvas, 0, 0, exportDims.width, exportDims.height);

        const rawBlob = await new Promise<Blob>((resolve, reject) => {
            targetCanvas.toBlob((result) => {
                if (result) {
                    resolve(result);
                } else {
                    reject(
                        new Error('Failed to encode high-resolution PNG artwork.'),
                    );
                }
            }, 'image/png');
        });

        const blob = await addPngDpiMetadata(rawBlob, dimensions.dpi);
        const dataUrl = await blobToDataUrl(blob);

        return {
            blob,
            dataUrl,
            width: exportDims.width,
            height: exportDims.height,
        };
    } finally {
        await staticCanvas.dispose();
    }
}

/**
 * Upload an exported PNG Blob to the backend MinIO upload endpoint.
 */
export async function uploadArtworkBlob(
    blob: Blob,
    filename: string,
): Promise<{ fileId: string; contentType: string }> {
    const formData = new FormData();
    formData.append('file', blob, filename);

    const res = await fetch('/api/v1/uploads', {
        method: 'POST',
        body: formData,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.fileId) {
        throw new Error(data.error || 'Failed to upload exported print artwork.');
    }

    return {
        fileId: data.fileId as string,
        contentType: (data.contentType as string) || 'image/png',
    };
}

/**
 * Run automated pre-flight inspection against the uploaded artwork file.
 */
export async function runPreflightCheck(
    fileId: string,
    sku?: string | null,
): Promise<PreflightSummary | null> {
    const query = sku ? `?sku=${encodeURIComponent(sku)}` : '';
    const res = await fetch(
        `/api/v1/preflight/inspect/${encodeURIComponent(fileId)}${query}`,
        {
            method: 'POST',
        },
    );

    if (!res.ok) {
        return null;
    }

    const report = await res.json();
    return {
        status: report.status,
        dpi: report.dpi,
        isDpiValid: Boolean(report.isDpiValid),
        bleedCompliant: Boolean(report.bleedCompliant),
        colorSpace: report.colorSpace || 'srgb',
        warnings: Array.isArray(report.warnings) ? report.warnings : [],
        errors: Array.isArray(report.errors) ? report.errors : [],
    };
}
