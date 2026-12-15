import type {
    BackgroundComplexity,
    OcrDetectedLine,
    PixelBbox,
} from './types.ts';

export interface PixelBufferLike {
    width: number;
    height: number;
    data: Uint8ClampedArray | Uint8Array;
}

export interface CanvasImageTransform {
    left: number;
    top: number;
    scaleX: number;
    scaleY: number;
    angle?: number;
}

export interface RawOcrWord {
    text: string;
    confidence: number;
    bbox: PixelBbox;
}

export interface RawOcrLineInput {
    text?: string;
    confidence?: number;
    bbox?: PixelBbox;
    words?: RawOcrWord[];
}

export interface TesseractBlockLike {
    paragraphs?: Array<{
        lines?: Array<{
            text?: string;
            confidence?: number;
            bbox?: PixelBbox;
            words?: RawOcrWord[];
        }>;
    }>;
}

export interface ExistingCanvasTextBox {
    text: string;
    left: number;
    top: number;
    width: number;
    height: number;
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

function toHex(r: number, g: number, b: number): string {
    const comp = (n: number) =>
        clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
    return `#${comp(r)}${comp(g)}${comp(b)}`;
}

function median(values: number[]): number {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
        ? (sorted[mid - 1] + sorted[mid]) / 2
        : sorted[mid];
}

function normalizeTextForCompare(text: string): string {
    return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function scaleBbox(bbox: PixelBbox, factor: number): PixelBbox {
    const safeFactor = factor > 0 ? factor : 1;
    return {
        x0: bbox.x0 / safeFactor,
        y0: bbox.y0 / safeFactor,
        x1: bbox.x1 / safeFactor,
        y1: bbox.y1 / safeFactor,
    };
}

export function clampBboxToImage(
    bbox: PixelBbox,
    width: number,
    height: number,
): PixelBbox {
    const x0 = clamp(Math.floor(bbox.x0), 0, Math.max(0, width - 1));
    const y0 = clamp(Math.floor(bbox.y0), 0, Math.max(0, height - 1));
    const x1 = clamp(Math.ceil(bbox.x1), x0 + 1, Math.max(1, width));
    const y1 = clamp(Math.ceil(bbox.y1), y0 + 1, Math.max(1, height));
    return { x0, y0, x1, y1 };
}

export function computeBboxIoU(a: PixelBbox, b: PixelBbox): number {
    const ix0 = Math.max(a.x0, b.x0);
    const iy0 = Math.max(a.y0, b.y0);
    const ix1 = Math.min(a.x1, b.x1);
    const iy1 = Math.min(a.y1, b.y1);

    const iw = Math.max(0, ix1 - ix0);
    const ih = Math.max(0, iy1 - iy0);
    const intersection = iw * ih;
    if (intersection <= 0) return 0;

    const areaA = Math.max(1, (a.x1 - a.x0) * (a.y1 - a.y0));
    const areaB = Math.max(1, (b.x1 - b.x0) * (b.y1 - b.y0));
    const union = areaA + areaB - intersection;
    return union > 0 ? intersection / union : 0;
}

/**
 * Convert a pixel-space bounding box in the source image into Fabric.js display canvas coordinates.
 */
export function mapImageBboxToCanvas(
    bbox: PixelBbox,
    transform: CanvasImageTransform,
): {
    left: number;
    top: number;
    width: number;
    height: number;
} {
    const localX = bbox.x0 * transform.scaleX;
    const localY = bbox.y0 * transform.scaleY;
    const width = Math.max(4, (bbox.x1 - bbox.x0) * transform.scaleX);
    const height = Math.max(6, (bbox.y1 - bbox.y0) * transform.scaleY);

    const angleDeg = transform.angle || 0;
    if (Math.abs(angleDeg) < 0.01) {
        return {
            left: transform.left + localX,
            top: transform.top + localY,
            width,
            height,
        };
    }

    const rad = (angleDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    return {
        left: transform.left + localX * cos - localY * sin,
        top: transform.top + localX * sin + localY * cos,
        width,
        height,
    };
}

function isLikelyNoiseWord(word: RawOcrWord): boolean {
    const trimmed = (word.text || '').trim();
    if (!trimmed) return true;
    const width = word.bbox.x1 - word.bbox.x0;
    const height = word.bbox.y1 - word.bbox.y0;
    if (width < 2 || height < 4) return true;
    if (word.confidence < 25) return true;

    // Single punctuation / border line artifacts often detected with low confidence.
    if (/^[|_=~`•·.,:;\\/]+$/.test(trimmed) && word.confidence < 72) {
        return true;
    }

    // Single stray characters from logos/icons with low confidence.
    if (trimmed.length === 1 && !/[a-zA-Z0-9]/.test(trimmed) && word.confidence < 75) {
        return true;
    }

    return false;
}

/**
 * Extract line structures from Tesseract.js v6 nested block hierarchy.
 */
export function extractRawLinesFromBlocks(
    blocks: TesseractBlockLike[] | null | undefined,
    upscaleFactor = 1,
): RawOcrLineInput[] {
    if (!Array.isArray(blocks)) return [];

    const lines: RawOcrLineInput[] = [];
    for (const block of blocks) {
        for (const paragraph of block.paragraphs || []) {
            for (const line of paragraph.lines || []) {
                const words: RawOcrWord[] = (line.words || [])
                    .map((w) => ({
                        text: (w.text || '').trim(),
                        confidence: Number(w.confidence || 0),
                        bbox: scaleBbox(w.bbox, upscaleFactor),
                    }))
                    .filter((w) => !isLikelyNoiseWord(w));

                if (words.length > 0) {
                    lines.push({
                        text: line.text,
                        confidence: line.confidence,
                        bbox: line.bbox
                            ? scaleBbox(line.bbox, upscaleFactor)
                            : undefined,
                        words,
                    });
                } else if (line.text && line.text.trim() && line.bbox && (line.confidence || 0) >= 35) {
                    lines.push({
                        text: line.text.trim(),
                        confidence: line.confidence || 0,
                        bbox: scaleBbox(line.bbox, upscaleFactor),
                    });
                }
            }
        }
    }

    return lines;
}

/**
 * Split a line's words into separate segments whenever a wide horizontal column gap appears.
 * Prevents distant left/right card columns from collapsing into one wide text layer.
 */
export function splitLineWordsIntoSegments(
    line: RawOcrLineInput,
): Array<{ text: string; confidence: number; bbox: PixelBbox }> {
    const words = (line.words || []).filter((w) => !isLikelyNoiseWord(w));
    if (words.length === 0) {
        const trimmed = (line.text || '').trim();
        if (!trimmed || !line.bbox || (line.confidence || 0) < 35) return [];
        return [
            {
                text: trimmed,
                confidence: Number(line.confidence || 0),
                bbox: line.bbox,
            },
        ];
    }

    const sorted = [...words].sort((a, b) => a.bbox.x0 - b.bbox.x0);
    const heights = sorted.map((w) => Math.max(4, w.bbox.y1 - w.bbox.y0));
    const medianHeight = median(heights);
    const splitGapThreshold = Math.max(medianHeight * 1.35, 24);

    const groups: RawOcrWord[][] = [[sorted[0]]];

    for (let i = 1; i < sorted.length; i++) {
        const prev = sorted[i - 1];
        const curr = sorted[i];
        const gap = curr.bbox.x0 - prev.bbox.x1;

        if (gap > splitGapThreshold) {
            groups.push([curr]);
        } else {
            groups[groups.length - 1].push(curr);
        }
    }

    return groups
        .map((group) => {
            const text = group
                .map((w) => w.text.trim())
                .filter(Boolean)
                .join(' ');
            const avgConf =
                group.reduce((sum, w) => sum + w.confidence, 0) / group.length;
            const bbox: PixelBbox = {
                x0: Math.min(...group.map((w) => w.bbox.x0)),
                y0: Math.min(...group.map((w) => w.bbox.y0)),
                x1: Math.max(...group.map((w) => w.bbox.x1)),
                y1: Math.max(...group.map((w) => w.bbox.y1)),
            };
            return { text, confidence: avgConf, bbox };
        })
        .filter((seg) => seg.text.length > 0 && seg.confidence >= 30);
}

/**
 * Sample surrounding ring and interior pixels for a bounding box to estimate
 * text color, local background color, background complexity, and stroke weight.
 */
export function analyzeLineRegionPixels(
    pixels: PixelBufferLike | null | undefined,
    bbox: PixelBbox,
): {
    fill: string;
    backgroundColor: string;
    backgroundStdDev: number;
    backgroundComplexity: BackgroundComplexity;
    fontWeight: 'normal' | 'bold';
} {
    if (!pixels || pixels.width <= 0 || pixels.height <= 0) {
        return {
            fill: '#111827',
            backgroundColor: '#ffffff',
            backgroundStdDev: 0,
            backgroundComplexity: 'simple',
            fontWeight: 'normal',
        };
    }

    const box = clampBboxToImage(bbox, pixels.width, pixels.height);
    const boxH = Math.max(1, box.y1 - box.y0);
    const pad = clamp(Math.round(boxH * 0.22), 2, 8);

    const outerX0 = Math.max(0, box.x0 - pad);
    const outerY0 = Math.max(0, box.y0 - pad);
    const outerX1 = Math.min(pixels.width - 1, box.x1 + pad);
    const outerY1 = Math.min(pixels.height - 1, box.y1 + pad);

    const bgRs: number[] = [];
    const bgGs: number[] = [];
    const bgBs: number[] = [];

    const strideX = Math.max(1, Math.floor((outerX1 - outerX0) / 40));
    const strideY = Math.max(1, Math.floor((outerY1 - outerY0) / 24));

    for (let y = outerY0; y <= outerY1; y += strideY) {
        for (let x = outerX0; x <= outerX1; x += strideX) {
            const insideCore =
                x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1;
            if (insideCore) continue;

            const idx = (y * pixels.width + x) * 4;
            if (pixels.data[idx + 3] < 40) continue;
            bgRs.push(pixels.data[idx]);
            bgGs.push(pixels.data[idx + 1]);
            bgBs.push(pixels.data[idx + 2]);
        }
    }

    // Fallback to image corners if text touches image boundaries.
    if (bgRs.length < 4) {
        bgRs.push(255);
        bgGs.push(255);
        bgBs.push(255);
    }

    const bgR = median(bgRs);
    const bgG = median(bgGs);
    const bgB = median(bgBs);

    let varianceSum = 0;
    for (let i = 0; i < bgRs.length; i++) {
        const dist = Math.hypot(bgRs[i] - bgR, bgGs[i] - bgG, bgBs[i] - bgB);
        varianceSum += dist * dist;
    }
    const backgroundStdDev = Math.round(
        Math.sqrt(varianceSum / Math.max(1, bgRs.length)),
    );

    const backgroundComplexity: BackgroundComplexity =
        backgroundStdDev <= 16
            ? 'simple'
            : backgroundStdDev <= 34
              ? 'moderate'
              : 'complex';

    // Sample interior foreground pixels separated from local background.
    const innerStepX = Math.max(1, Math.floor((box.x1 - box.x0) / 80));
    const innerStepY = Math.max(1, Math.floor((box.y1 - box.y0) / 36));
    const threshold = Math.max(26, backgroundStdDev * 1.4);

    const candidates: Array<{
        r: number;
        g: number;
        b: number;
        dist: number;
    }> = [];
    let totalInnerSamples = 0;

    for (let y = box.y0; y < box.y1; y += innerStepY) {
        for (let x = box.x0; x < box.x1; x += innerStepX) {
            const idx = (y * pixels.width + x) * 4;
            if (pixels.data[idx + 3] < 80) continue;
            totalInnerSamples++;

            const r = pixels.data[idx];
            const g = pixels.data[idx + 1];
            const b = pixels.data[idx + 2];
            const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
            candidates.push({ r, g, b, dist });
        }
    }

    const fgSamples = candidates.filter((c) => c.dist >= threshold);
    const selectedFg =
        fgSamples.length >= 3
            ? fgSamples
            : [...candidates].sort((a, b) => b.dist - a.dist).slice(0, Math.max(3, Math.floor(candidates.length * 0.25)));

    let fill = '#111827';
    if (selectedFg.length > 0) {
        // Favor strongest contrast pixels (top 60% of foreground pixels) to avoid anti-aliased edge washout.
        const strongSorted = [...selectedFg].sort((a, b) => b.dist - a.dist);
        const topSlice = strongSorted.slice(
            0,
            Math.max(1, Math.ceil(strongSorted.length * 0.6)),
        );
        fill = toHex(
            median(topSlice.map((p) => p.r)),
            median(topSlice.map((p) => p.g)),
            median(topSlice.map((p) => p.b)),
        );
    } else {
        const bgLuma = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
        fill = bgLuma < 128 ? '#ffffff' : '#111827';
    }

    const fgCoverage =
        totalInnerSamples > 0 ? fgSamples.length / totalInnerSamples : 0;
    const fontWeight: 'normal' | 'bold' = fgCoverage >= 0.36 ? 'bold' : 'normal';

    return {
        fill,
        backgroundColor: toHex(bgR, bgG, bgB),
        backgroundStdDev,
        backgroundComplexity,
        fontWeight,
    };
}

function inferAlignment(
    bbox: PixelBbox,
    naturalWidth: number,
): 'left' | 'center' | 'right' {
    if (naturalWidth <= 0) return 'left';
    const leftMargin = bbox.x0;
    const rightMargin = naturalWidth - bbox.x1;
    const boxWidth = bbox.x1 - bbox.x0;
    const centerDiff = Math.abs(leftMargin - rightMargin);

    if (boxWidth > naturalWidth * 0.28 && centerDiff < naturalWidth * 0.08) {
        return 'center';
    }
    if (leftMargin > naturalWidth * 0.55 && rightMargin < naturalWidth * 0.22) {
        return 'right';
    }
    return 'left';
}

/**
 * Suppress duplicate or heavily overlapping OCR segments while retaining highest-confidence text.
 */
export function deduplicateOcrLines(
    lines: OcrDetectedLine[],
): OcrDetectedLine[] {
    const sorted = [...lines].sort((a, b) => b.confidence - a.confidence);
    const kept: OcrDetectedLine[] = [];

    for (const candidate of sorted) {
        const normCand = normalizeTextForCompare(candidate.text);
        if (!normCand) continue;

        const isDuplicate = kept.some((existing) => {
            const iou = computeBboxIoU(candidate.bbox, existing.bbox);
            if (iou > 0.5) return true;

            const normExisting = normalizeTextForCompare(existing.text);
            if (
                iou > 0.2 &&
                (normExisting === normCand ||
                    normExisting.includes(normCand) ||
                    normCand.includes(normExisting))
            ) {
                return true;
            }
            return false;
        });

        if (!isDuplicate) {
            kept.push(candidate);
        }
    }

    return kept.sort((a, b) =>
        Math.abs(a.bbox.y0 - b.bbox.y0) > 8
            ? a.bbox.y0 - b.bbox.y0
            : a.bbox.x0 - b.bbox.x0,
    );
}

/**
 * Filter out OCR candidates that duplicate already-present canvas text layers.
 */
export function filterCandidatesAgainstExistingText(
    candidates: OcrDetectedLine[],
    existingTexts: ExistingCanvasTextBox[],
): OcrDetectedLine[] {
    if (existingTexts.length === 0) return candidates;

    return candidates.filter((cand) => {
        const normCand = normalizeTextForCompare(cand.text);
        const candBox: PixelBbox = {
            x0: cand.canvasLeft,
            y0: cand.canvasTop,
            x1: cand.canvasLeft + cand.canvasWidth,
            y1: cand.canvasTop + cand.canvasHeight,
        };

        return !existingTexts.some((existing) => {
            const existingBox: PixelBbox = {
                x0: existing.left,
                y0: existing.top,
                x1: existing.left + Math.max(8, existing.width),
                y1: existing.top + Math.max(8, existing.height),
            };
            const iou = computeBboxIoU(candBox, existingBox);
            const normExisting = normalizeTextForCompare(existing.text);
            return iou > 0.45 && (normCand === normExisting || iou > 0.7);
        });
    });
}

/**
 * Convert raw OCR output (blocks or explicit lines) + source pixel buffer into
 * positioned, styled, deduplicated editable text candidates for the Fabric.js canvas.
 */
export function buildOcrDetectedLines(params: {
    blocks?: TesseractBlockLike[] | null;
    rawLines?: RawOcrLineInput[];
    pixels?: PixelBufferLike | null;
    imageTransform: CanvasImageTransform;
    naturalWidth: number;
    naturalHeight: number;
    upscaleFactor?: number;
}): OcrDetectedLine[] {
    const upscaleFactor = params.upscaleFactor || 1;
    const rawLines =
        params.rawLines ||
        extractRawLinesFromBlocks(params.blocks, upscaleFactor);

    const candidates: OcrDetectedLine[] = [];
    let counter = 0;

    for (const rawLine of rawLines) {
        const segments = splitLineWordsIntoSegments(rawLine);
        for (const seg of segments) {
            const clampedBbox = clampBboxToImage(
                seg.bbox,
                params.naturalWidth,
                params.naturalHeight,
            );
            const canvasRect = mapImageBboxToCanvas(
                clampedBbox,
                params.imageTransform,
            );
            const style = analyzeLineRegionPixels(params.pixels, clampedBbox);
            const estimatedFontSize = Math.round(
                clamp(canvasRect.height * 0.82, 8, 200),
            );
            const textAlign = inferAlignment(clampedBbox, params.naturalWidth);

            counter += 1;
            candidates.push({
                id: `ocr-line-${counter}`,
                text: seg.text,
                confidence: Math.round(seg.confidence),
                bbox: clampedBbox,
                canvasLeft: canvasRect.left,
                canvasTop: canvasRect.top,
                canvasWidth: canvasRect.width,
                canvasHeight: canvasRect.height,
                fontSize: estimatedFontSize,
                fontWeight: style.fontWeight,
                textAlign,
                fill: style.fill,
                backgroundColor: style.backgroundColor,
                backgroundStdDev: style.backgroundStdDev,
                backgroundComplexity: style.backgroundComplexity,
                included: true,
                maskBackground: style.backgroundComplexity !== 'complex',
            });
        }
    }

    return deduplicateOcrLines(candidates);
}
