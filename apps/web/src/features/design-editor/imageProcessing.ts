import {
    analyzeLineRegionPixels,
    clampBboxToImage,
    type PixelBufferLike,
} from './ocrGeometry.ts';
import type { BackgroundComplexity, PixelBbox } from './types.ts';

export interface MaskRegionInput {
    bbox: PixelBbox;
    padding?: number;
}

export interface CropRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface RgbColor {
    r: number;
    g: number;
    b: number;
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

function median(values: number[]): number {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
        ? (sorted[mid - 1] + sorted[mid]) / 2
        : sorted[mid];
}

function isPointInsideAnyBox(
    x: number,
    y: number,
    boxes: PixelBbox[],
    skipIndex: number,
): boolean {
    for (let i = 0; i < boxes.length; i++) {
        if (i === skipIndex) continue;
        const b = boxes[i];
        if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) {
            return true;
        }
    }
    return false;
}

/**
 * Reconstruct simple/smooth backgrounds behind selected bounding boxes using
 * neighbor-aware border sampling and bilinear edge interpolation.
 * Returns a fresh cloned pixel buffer without mutating the input.
 */
export function maskRegionsInPixelBuffer(
    pixels: PixelBufferLike,
    regions: MaskRegionInput[],
): { width: number; height: number; data: Uint8ClampedArray } {
    const output = new Uint8ClampedArray(pixels.data);
    const { width, height } = pixels;

    if (width <= 0 || height <= 0 || regions.length === 0) {
        return { width, height, data: output };
    }

    const paddedBoxes: PixelBbox[] = regions.map((region) => {
        const raw = clampBboxToImage(region.bbox, width, height);
        const boxH = Math.max(1, raw.y1 - raw.y0);
        const pad =
            typeof region.padding === 'number'
                ? Math.max(0, Math.round(region.padding))
                : clamp(Math.round(boxH * 0.14), 2, 5);
        return clampBboxToImage(
            {
                x0: raw.x0 - pad,
                y0: raw.y0 - pad,
                x1: raw.x1 + pad,
                y1: raw.y1 + pad,
            },
            width,
            height,
        );
    });

    for (let idxRegion = 0; idxRegion < paddedBoxes.length; idxRegion++) {
        const box = paddedBoxes[idxRegion];
        const ringThickness = 4;

        const ringRs: number[] = [];
        const ringGs: number[] = [];
        const ringBs: number[] = [];

        const outerX0 = Math.max(0, box.x0 - ringThickness);
        const outerY0 = Math.max(0, box.y0 - ringThickness);
        const outerX1 = Math.min(width - 1, box.x1 + ringThickness);
        const outerY1 = Math.min(height - 1, box.y1 + ringThickness);

        for (let y = outerY0; y <= outerY1; y++) {
            for (let x = outerX0; x <= outerX1; x++) {
                if (
                    x >= box.x0 &&
                    x < box.x1 &&
                    y >= box.y0 &&
                    y < box.y1
                ) {
                    continue;
                }
                if (isPointInsideAnyBox(x, y, paddedBoxes, idxRegion)) {
                    continue;
                }
                const offset = (y * width + x) * 4;
                if (pixels.data[offset + 3] < 40) continue;
                ringRs.push(pixels.data[offset]);
                ringGs.push(pixels.data[offset + 1]);
                ringBs.push(pixels.data[offset + 2]);
            }
        }

        if (ringRs.length === 0) continue;

        const fallbackR = median(ringRs);
        const fallbackG = median(ringGs);
        const fallbackB = median(ringBs);

        const sampleVerticalEdge = (
            x: number,
            isTop: boolean,
        ): [number, number, number] => {
            const rs: number[] = [];
            const gs: number[] = [];
            const bs: number[] = [];
            for (let step = 1; step <= ringThickness; step++) {
                const sy = isTop ? box.y0 - step : box.y1 + step - 1;
                if (sy < 0 || sy >= height) continue;
                if (isPointInsideAnyBox(x, sy, paddedBoxes, idxRegion)) continue;
                const p = (sy * width + x) * 4;
                if (pixels.data[p + 3] < 40) continue;
                rs.push(pixels.data[p]);
                gs.push(pixels.data[p + 1]);
                bs.push(pixels.data[p + 2]);
            }
            if (rs.length === 0) return [fallbackR, fallbackG, fallbackB];
            return [median(rs), median(gs), median(bs)];
        };

        const sampleHorizontalEdge = (
            y: number,
            isLeft: boolean,
        ): [number, number, number] => {
            const rs: number[] = [];
            const gs: number[] = [];
            const bs: number[] = [];
            for (let step = 1; step <= ringThickness; step++) {
                const sx = isLeft ? box.x0 - step : box.x1 + step - 1;
                if (sx < 0 || sx >= width) continue;
                if (isPointInsideAnyBox(sx, y, paddedBoxes, idxRegion)) continue;
                const p = (y * width + sx) * 4;
                if (pixels.data[p + 3] < 40) continue;
                rs.push(pixels.data[p]);
                gs.push(pixels.data[p + 1]);
                bs.push(pixels.data[p + 2]);
            }
            if (rs.length === 0) return [fallbackR, fallbackG, fallbackB];
            return [median(rs), median(gs), median(bs)];
        };

        const boxW = Math.max(1, box.x1 - box.x0);
        const boxH = Math.max(1, box.y1 - box.y0);

        const topCache: Array<[number, number, number]> = [];
        const bottomCache: Array<[number, number, number]> = [];
        for (let x = box.x0; x < box.x1; x++) {
            topCache.push(sampleVerticalEdge(x, true));
            bottomCache.push(sampleVerticalEdge(x, false));
        }

        const leftCache: Array<[number, number, number]> = [];
        const rightCache: Array<[number, number, number]> = [];
        for (let y = box.y0; y < box.y1; y++) {
            leftCache.push(sampleHorizontalEdge(y, true));
            rightCache.push(sampleHorizontalEdge(y, false));
        }

        for (let y = box.y0; y < box.y1; y++) {
            const ly = y - box.y0;
            const v = (ly + 0.5) / boxH;
            const leftEdge = leftCache[ly];
            const rightEdge = rightCache[ly];

            for (let x = box.x0; x < box.x1; x++) {
                const lx = x - box.x0;
                const u = (lx + 0.5) / boxW;
                const topEdge = topCache[lx];
                const bottomEdge = bottomCache[lx];

                // Blend horizontal & vertical perimeter interpolations.
                const horizR = leftEdge[0] * (1 - u) + rightEdge[0] * u;
                const horizG = leftEdge[1] * (1 - u) + rightEdge[1] * u;
                const horizB = leftEdge[2] * (1 - u) + rightEdge[2] * u;

                const vertR = topEdge[0] * (1 - v) + bottomEdge[0] * v;
                const vertG = topEdge[1] * (1 - v) + bottomEdge[1] * v;
                const vertB = topEdge[2] * (1 - v) + bottomEdge[2] * v;

                const targetR = (horizR + vertR) * 0.5;
                const targetG = (horizG + vertG) * 0.5;
                const targetB = (horizB + vertB) * 0.5;

                // Subtle 1px outer perimeter feather for smooth transition.
                const distToEdge = Math.min(
                    lx,
                    boxW - 1 - lx,
                    ly,
                    boxH - 1 - ly,
                );
                const alphaBlend = distToEdge === 0 && boxW > 6 && boxH > 6 ? 0.85 : 1;

                const p = (y * width + x) * 4;
                output[p] = Math.round(
                    output[p] * (1 - alphaBlend) + targetR * alphaBlend,
                );
                output[p + 1] = Math.round(
                    output[p + 1] * (1 - alphaBlend) + targetG * alphaBlend,
                );
                output[p + 2] = Math.round(
                    output[p + 2] * (1 - alphaBlend) + targetB * alphaBlend,
                );
                output[p + 3] = 255;
            }
        }
    }

    return { width, height, data: output };
}

/**
 * Assess whether a region sits on a simple, moderate, or complex background.
 */
export function assessRegionBackgroundComplexity(
    pixels: PixelBufferLike,
    bbox: PixelBbox,
): {
    backgroundColor: string;
    backgroundStdDev: number;
    complexity: BackgroundComplexity;
} {
    const analyzed = analyzeLineRegionPixels(pixels, bbox);
    return {
        backgroundColor: analyzed.backgroundColor,
        backgroundStdDev: analyzed.backgroundStdDev,
        complexity: analyzed.backgroundComplexity,
    };
}

/**
 * Apply background text/logo region masking to an HTMLImageElement or canvas and return a PNG data URL.
 */
export function maskRegionsToDataUrl(
    source: HTMLImageElement | HTMLCanvasElement,
    width: number,
    height: number,
    regions: MaskRegionInput[],
): string {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
        throw new Error('Unable to create 2D canvas for background masking.');
    }

    ctx.drawImage(source, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    const masked = maskRegionsInPixelBuffer(imageData, regions);

    const outImageData = new ImageData(
        new Uint8ClampedArray(masked.data),
        width,
        height,
    );
    ctx.putImageData(outImageData, 0, 0);
    return canvas.toDataURL('image/png');
}

/**
 * Clamp a crop rectangle safely within image pixel dimensions.
 */
export function clampCropRect(
    rect: CropRect,
    imageWidth: number,
    imageHeight: number,
): CropRect {
    const x = clamp(Math.round(rect.x), 0, Math.max(0, imageWidth - 2));
    const y = clamp(Math.round(rect.y), 0, Math.max(0, imageHeight - 2));
    const width = clamp(Math.round(rect.width), 2, Math.max(2, imageWidth - x));
    const height = clamp(Math.round(rect.height), 2, Math.max(2, imageHeight - y));
    return { x, y, width, height };
}

/**
 * Extract a rectangular sub-buffer from a PixelBufferLike source.
 */
export function cropPixelBuffer(
    pixels: PixelBufferLike,
    rect: CropRect,
): { width: number; height: number; data: Uint8ClampedArray } {
    const safe = clampCropRect(rect, pixels.width, pixels.height);
    const out = new Uint8ClampedArray(safe.width * safe.height * 4);

    for (let row = 0; row < safe.height; row++) {
        const srcStart = ((safe.y + row) * pixels.width + safe.x) * 4;
        const dstStart = row * safe.width * 4;
        out.set(
            pixels.data.subarray(srcStart, srcStart + safe.width * 4),
            dstStart,
        );
    }

    return {
        width: safe.width,
        height: safe.height,
        data: out,
    };
}

/**
 * Remove a target background color (either edge-connected flood-fill or global color-key)
 * with smooth anti-aliased edge feathering.
 */
export function removeBackgroundColorFromPixels(
    pixels: PixelBufferLike,
    targetColor: RgbColor,
    tolerance: number,
    mode: 'flood' | 'global' = 'flood',
    featherEdge = true,
): { width: number; height: number; data: Uint8ClampedArray } {
    const { width, height } = pixels;
    const output = new Uint8ClampedArray(pixels.data);
    if (width <= 0 || height <= 0) {
        return { width, height, data: output };
    }

    // Map 0..100 slider to Euclidean RGB distance (~0..280).
    const maxDist = Math.max(6, tolerance * 2.6);
    const softBand = featherEdge ? Math.max(10, maxDist * 0.25) : 0;

    const colorDistAt = (pixelIdx: number): number => {
        const i = pixelIdx * 4;
        return Math.hypot(
            output[i] - targetColor.r,
            output[i + 1] - targetColor.g,
            output[i + 2] - targetColor.b,
        );
    };

    if (mode === 'global') {
        const total = width * height;
        for (let p = 0; p < total; p++) {
            const i = p * 4;
            if (output[i + 3] === 0) continue;
            const dist = colorDistAt(p);
            if (dist <= maxDist - softBand) {
                output[i + 3] = 0;
            } else if (softBand > 0 && dist < maxDist + softBand) {
                const factor =
                    (dist - (maxDist - softBand)) / (softBand * 2);
                output[i + 3] = Math.round(
                    output[i + 3] * clamp(factor, 0, 1),
                );
            }
        }
        return { width, height, data: output };
    }

    // Flood-fill seeded from perimeter pixels matching the target color.
    const visited = new Uint8Array(width * height);
    const queue = new Int32Array(width * height);
    let head = 0;
    let tail = 0;

    const enqueueIfMatch = (x: number, y: number) => {
        const p = y * width + x;
        if (visited[p]) return;
        const dist = colorDistAt(p);
        if (dist <= maxDist) {
            visited[p] = 1;
            queue[tail++] = p;
        }
    };

    for (let x = 0; x < width; x++) {
        enqueueIfMatch(x, 0);
        enqueueIfMatch(x, height - 1);
    }
    for (let y = 0; y < height; y++) {
        enqueueIfMatch(0, y);
        enqueueIfMatch(width - 1, y);
    }

    while (head < tail) {
        const p = queue[head++];
        const i = p * 4;
        const dist = colorDistAt(p);

        if (dist <= maxDist - softBand) {
            output[i + 3] = 0;
        } else if (softBand > 0) {
            const factor = (dist - (maxDist - softBand)) / (softBand * 2);
            output[i + 3] = Math.round(output[i + 3] * clamp(factor, 0, 1));
        } else {
            output[i + 3] = 0;
        }

        const x = p % width;
        const y = (p - x) / width;
        if (x > 0) enqueueIfMatch(x - 1, y);
        if (x < width - 1) enqueueIfMatch(x + 1, y);
        if (y > 0) enqueueIfMatch(x, y - 1);
        if (y < height - 1) enqueueIfMatch(x, y + 1);
    }

    return { width, height, data: output };
}

/**
 * Sample average background RGB color from the corners of an image buffer.
 */
export function sampleCornerRgbColor(pixels: PixelBufferLike): RgbColor {
    const { width, height, data } = pixels;
    if (width <= 0 || height <= 0) {
        return { r: 255, g: 255, b: 255 };
    }

    const points = [
        [0, 0],
        [Math.max(0, width - 1), 0],
        [0, Math.max(0, height - 1)],
        [Math.max(0, width - 1), Math.max(0, height - 1)],
    ];

    const rs: number[] = [];
    const gs: number[] = [];
    const bs: number[] = [];

    for (const [x, y] of points) {
        const i = (y * width + x) * 4;
        if (data[i + 3] < 40) continue;
        rs.push(data[i]);
        gs.push(data[i + 1]);
        bs.push(data[i + 2]);
    }

    if (rs.length === 0) {
        return { r: 255, g: 255, b: 255 };
    }

    return {
        r: Math.round(median(rs)),
        g: Math.round(median(gs)),
        b: Math.round(median(bs)),
    };
}

export function hexToRgb(hex: string): RgbColor {
    const clean = hex.replace('#', '').trim();
    if (clean.length === 3) {
        return {
            r: parseInt(clean[0] + clean[0], 16) || 0,
            g: parseInt(clean[1] + clean[1], 16) || 0,
            b: parseInt(clean[2] + clean[2], 16) || 0,
        };
    }
    if (clean.length === 6) {
        return {
            r: parseInt(clean.slice(0, 2), 16) || 0,
            g: parseInt(clean.slice(2, 4), 16) || 0,
            b: parseInt(clean.slice(4, 6), 16) || 0,
        };
    }
    return { r: 255, g: 255, b: 255 };
}

export function rgbToHex(rgb: RgbColor): string {
    const c = (n: number) =>
        clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
    return `#${c(rgb.r)}${c(rgb.g)}${c(rgb.b)}`;
}
