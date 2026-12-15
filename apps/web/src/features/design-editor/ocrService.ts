import { createWorker, OEM, PSM } from 'tesseract.js';
import type { Worker as TesseractWorker } from 'tesseract.js';

import {
    buildOcrDetectedLines,
    type CanvasImageTransform,
    type TesseractBlockLike,
} from './ocrGeometry.ts';
import type { OcrDetectedLine } from './types.ts';

export type OcrScanMode = 'auto' | 'sparse';
export type OcrContrastMode = 'auto' | 'standard' | 'inverted';

export interface RunOcrExtractionParams {
    sourceImage: HTMLImageElement | HTMLCanvasElement;
    naturalWidth: number;
    naturalHeight: number;
    imageTransform: CanvasImageTransform;
    scanMode?: OcrScanMode;
    contrastMode?: OcrContrastMode;
    signal?: AbortSignal;
    onProgress?: (status: string, progressPercent: number) => void;
}

export interface OcrExtractionOutput {
    lines: OcrDetectedLine[];
    usedInvertedPass: boolean;
    sourceImageData: ImageData;
    sourceDataUrl: string;
}

export function extractSourceImagePixels(
    source: HTMLImageElement | HTMLCanvasElement,
    width: number,
    height: number,
): { imageData: ImageData; dataUrl: string } {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
        throw new Error('Unable to initialize 2D context for OCR image analysis.');
    }

    ctx.drawImage(source, 0, 0, width, height);
    return {
        imageData: ctx.getImageData(0, 0, width, height),
        dataUrl: canvas.toDataURL('image/png'),
    };
}

function estimateMeanLuminance(imageData: ImageData): number {
    const { data } = imageData;
    if (data.length < 4) return 255;

    let sum = 0;
    let count = 0;
    const stride = 16; // Sample every 4th pixel for speed

    for (let i = 0; i < data.length; i += stride) {
        if (data[i + 3] < 40) continue;
        sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        count += 1;
    }

    return count > 0 ? sum / count : 255;
}

function buildPreprocessedOcrCanvas(
    source: HTMLImageElement | HTMLCanvasElement,
    naturalWidth: number,
    naturalHeight: number,
    invert: boolean,
): { canvas: HTMLCanvasElement; upscaleFactor: number } {
    // Upscale smaller web/card images so small contact text recognizes reliably.
    const minTargetWidth = 1500;
    const maxUpscale = 2.5;
    const upscaleFactor =
        naturalWidth < minTargetWidth
            ? Math.min(maxUpscale, Math.max(1.5, minTargetWidth / naturalWidth))
            : 1;

    const targetW = Math.round(naturalWidth * upscaleFactor);
    const targetH = Math.round(naturalHeight * upscaleFactor);

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
        throw new Error('Unable to create OCR preprocessing canvas.');
    }

    ctx.fillStyle = invert ? '#000000' : '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, targetW, targetH);

    if (invert) {
        const imgData = ctx.getImageData(0, 0, targetW, targetH);
        const px = imgData.data;
        for (let i = 0; i < px.length; i += 4) {
            px[i] = 255 - px[i];
            px[i + 1] = 255 - px[i + 1];
            px[i + 2] = 255 - px[i + 2];
        }
        ctx.putImageData(imgData, 0, 0);
    }

    return { canvas, upscaleFactor };
}

function formatTesseractStatus(rawStatus: string): string {
    const normalized = rawStatus.toLowerCase();
    if (normalized.includes('loading tesseract core')) {
        return 'Loading OCR engine...';
    }
    if (normalized.includes('initializing tesseract')) {
        return 'Initializing OCR runtime...';
    }
    if (normalized.includes('loading language')) {
        return 'Loading English text model...';
    }
    if (normalized.includes('initializing api')) {
        return 'Preparing text detector...';
    }
    if (normalized.includes('recognizing text')) {
        return 'Recognizing text & layout...';
    }
    return rawStatus;
}

/**
 * Run client-side Tesseract.js OCR against the target canvas image, mapping
 * detected lines back into Fabric.js canvas coordinates and sampling styles.
 */
export async function runOcrExtraction(
    params: RunOcrExtractionParams,
): Promise<OcrExtractionOutput> {
    const {
        sourceImage,
        naturalWidth,
        naturalHeight,
        imageTransform,
        scanMode = 'auto',
        contrastMode = 'auto',
        signal,
        onProgress,
    } = params;

    if (signal?.aborted) {
        throw new DOMException('OCR cancelled by user.', 'AbortError');
    }

    const { imageData: sourceImageData, dataUrl: sourceDataUrl } =
        extractSourceImagePixels(sourceImage, naturalWidth, naturalHeight);

    const meanLuma = estimateMeanLuminance(sourceImageData);
    const shouldStartInverted =
        contrastMode === 'inverted' ||
        (contrastMode === 'auto' && meanLuma < 118);

    let worker: TesseractWorker | null = null;
    let rejectAbort: ((err: DOMException) => void) | null = null;
    const abortPromise = new Promise<never>((_, reject) => {
        rejectAbort = reject;
    });

    const handleAbort = () => {
        if (worker) {
            void worker.terminate().catch(() => {});
            worker = null;
        }
        rejectAbort?.(new DOMException('OCR cancelled by user.', 'AbortError'));
    };

    const withAbort = <T,>(promise: Promise<T>): Promise<T> =>
        signal ? Promise.race([promise, abortPromise]) : promise;

    if (signal) {
        signal.addEventListener('abort', handleAbort, { once: true });
    }

    try {
        onProgress?.('Initializing OCR engine...', 5);

        const createdWorkerPromise = createWorker('eng', OEM.LSTM_ONLY, {
            logger: (msg) => {
                if (signal?.aborted) return;
                const pct = Math.max(
                    5,
                    Math.min(98, Math.round((msg.progress || 0) * 100)),
                );
                onProgress?.(formatTesseractStatus(msg.status || 'Processing...'), pct);
            },
        }).then((w) => {
            if (signal?.aborted) {
                void w.terminate().catch(() => {});
            }
            return w;
        });

        worker = await withAbort(createdWorkerPromise);

        if (signal?.aborted) {
            throw new DOMException('OCR cancelled by user.', 'AbortError');
        }

        await withAbort(
            worker.setParameters({
                tessedit_pageseg_mode:
                    scanMode === 'sparse' ? PSM.SPARSE_TEXT : PSM.AUTO,
                preserve_interword_spaces: '1',
            }),
        );

        const runPass = async (invert: boolean): Promise<OcrDetectedLine[]> => {
            const { canvas: prepCanvas, upscaleFactor } =
                buildPreprocessedOcrCanvas(
                    sourceImage,
                    naturalWidth,
                    naturalHeight,
                    invert,
                );

            const result = await withAbort(
                worker!.recognize(
                    prepCanvas,
                    {},
                    { blocks: true },
                ),
            );

            if (signal?.aborted) {
                throw new DOMException('OCR cancelled by user.', 'AbortError');
            }

            const blocks = (result.data.blocks || null) as
                | TesseractBlockLike[]
                | null;

            return buildOcrDetectedLines({
                blocks,
                pixels: sourceImageData,
                imageTransform,
                naturalWidth,
                naturalHeight,
                upscaleFactor,
            });
        };

        let usedInvertedPass = shouldStartInverted;
        let lines = await runPass(shouldStartInverted);

        // If auto mode found zero text on a mixed/dark-header card, try an inverted contrast pass.
        if (
            contrastMode === 'auto' &&
            lines.length === 0 &&
            !signal?.aborted
        ) {
            onProgress?.('Retrying with inverted contrast...', 75);
            const fallbackLines = await runPass(!shouldStartInverted);
            if (fallbackLines.length > 0) {
                lines = fallbackLines;
                usedInvertedPass = !shouldStartInverted;
            }
        }

        onProgress?.('Complete', 100);

        return {
            lines,
            usedInvertedPass,
            sourceImageData,
            sourceDataUrl,
        };
    } catch (err: unknown) {
        if (signal?.aborted) {
            throw new DOMException('OCR cancelled by user.', 'AbortError');
        }
        const message =
            err instanceof Error
                ? err.message
                : 'OCR engine failed to process this image.';
        throw new Error(
            `Text detection failed: ${message}. Check internet access for first-time OCR model loading or try a clearer PNG/JPG.`,
        );
    } finally {
        if (signal) {
            signal.removeEventListener('abort', handleAbort);
        }
        if (worker) {
            await worker.terminate().catch(() => {});
            worker = null;
        }
    }
}
