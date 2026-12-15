import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
    computeDesignPlacement,
    DESIGN_IMPORT_MAX_BYTES,
    detectDesignMagicBytes,
    validateDesignImportFileMeta,
    validateImageDimensions,
} from '../apps/web/src/features/design-editor/designImport.ts';
import {
    saveDesignDraft,
    saveDesignForFileId,
    loadDesignByFileId,
} from '../apps/web/src/features/design-editor/designStorage.ts';
import { getDisplayCanvasSize, getExportDimensions } from '../apps/web/src/features/design-editor/dimensions.ts';
import {
    assessRegionBackgroundComplexity,
    clampCropRect,
    cropPixelBuffer,
    hexToRgb,
    maskRegionsInPixelBuffer,
    removeBackgroundColorFromPixels,
    rgbToHex,
    sampleCornerRgbColor,
} from '../apps/web/src/features/design-editor/imageProcessing.ts';
import {
    buildOcrDetectedLines,
    deduplicateOcrLines,
    filterCandidatesAgainstExistingText,
    mapImageBboxToCanvas,
    splitLineWordsIntoSegments,
} from '../apps/web/src/features/design-editor/ocrGeometry.ts';
import { SAMPLE_PRINTABLE_DESIGNS } from '../apps/web/src/features/design-editor/sampleDesigns.ts';
import { EDITOR_TEMPLATES } from '../apps/web/src/features/design-editor/templates.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const CARD_DIMS = {
    trimWidthMm: 89,
    trimHeightMm: 51,
    bleedMm: 3,
    safeMarginMm: 4,
    dpi: 300,
    minDpi: 300,
};

function makeSolidBuffer(width, height, r, g, b, a = 255) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
        const idx = i * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = a;
    }
    return { width, height, data };
}

function paintRect(buffer, x0, y0, x1, y1, r, g, b, a = 255) {
    for (let y = Math.max(0, y0); y < Math.min(buffer.height, y1); y++) {
        for (let x = Math.max(0, x0); x < Math.min(buffer.width, x1); x++) {
            const idx = (y * buffer.width + x) * 4;
            buffer.data[idx] = r;
            buffer.data[idx + 1] = g;
            buffer.data[idx + 2] = b;
            buffer.data[idx + 3] = a;
        }
    }
}

test('Design Import: file metadata, magic bytes, and dimension validation', () => {
    assert.equal(
        validateDesignImportFileMeta({
            name: 'card.png',
            type: 'image/png',
            size: 120_000,
        }).valid,
        true,
    );
    assert.equal(
        validateDesignImportFileMeta({
            name: 'photo.JPG',
            type: 'image/jpeg',
            size: 500_000,
        }).valid,
        true,
    );

    // Invalid types, empty file, oversized file
    assert.equal(
        validateDesignImportFileMeta({
            name: 'brochure.pdf',
            type: 'application/pdf',
            size: 1000,
        }).valid,
        false,
    );
    assert.equal(
        validateDesignImportFileMeta({
            name: 'vector.svg',
            type: 'image/svg+xml',
            size: 1000,
        }).valid,
        false,
    );
    assert.equal(
        validateDesignImportFileMeta({
            name: 'empty.png',
            type: 'image/png',
            size: 0,
        }).valid,
        false,
    );
    assert.equal(
        validateDesignImportFileMeta({
            name: 'huge.png',
            type: 'image/png',
            size: DESIGN_IMPORT_MAX_BYTES + 1,
        }).valid,
        false,
    );

    // Magic bytes check
    assert.equal(
        detectDesignMagicBytes(
            new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        ),
        'image/png',
    );
    assert.equal(
        detectDesignMagicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])),
        'image/jpeg',
    );
    assert.equal(
        detectDesignMagicBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46])), // %PDF
        null,
    );

    // Dimensions validation
    assert.equal(validateImageDimensions(1051, 602).valid, true);
    assert.equal(validateImageDimensions(30, 30).valid, false);
    assert.equal(validateImageDimensions(13000, 500).valid, false);
    assert.equal(validateImageDimensions(8000, 7000).valid, false); // >48MP
});

test('Design Import: aspect-preserving placement & low-DPI/aspect warnings', () => {
    const highRes = computeDesignPlacement(1051, 602, CARD_DIMS, 'trim');
    assert.equal(highRes.scaleX, highRes.scaleY);
    assert.equal(highRes.isLowResolution, false);
    assert.equal(highRes.hasAspectMismatch, false);
    assert.ok(highRes.effectiveDpi !== null && highRes.effectiveDpi >= 295);

    const lowResSquare = computeDesignPlacement(320, 320, CARD_DIMS, 'trim');
    assert.equal(lowResSquare.scaleX, lowResSquare.scaleY);
    assert.equal(lowResSquare.isLowResolution, true);
    assert.equal(lowResSquare.hasAspectMismatch, true);
    assert.equal(lowResSquare.warnings.length, 2);

    const canvasDims = getDisplayCanvasSize(CARD_DIMS);
    const fullBleed = computeDesignPlacement(1122, 673, CARD_DIMS, 'bleed');
    assert.ok(fullBleed.placedWidth >= canvasDims.width - 0.5);
    assert.ok(fullBleed.placedHeight >= canvasDims.height - 0.5);
});

test('OCR Geometry: bbox-to-canvas mapping, segment split, colors, and deduplication', () => {
    const mapped = mapImageBboxToCanvas(
        { x0: 100, y0: 50, x1: 300, y1: 90 },
        { left: 20, top: 15, scaleX: 0.5, scaleY: 0.5 },
    );
    assert.deepEqual(mapped, { left: 70, top: 40, width: 100, height: 20 });

    // Split wide horizontal columns while preserving intra-phrase words
    const segments = splitLineWordsIntoSegments({
        words: [
            { text: 'Ananya', confidence: 92, bbox: { x0: 40, y0: 40, x1: 110, y1: 65 } },
            { text: 'Deshmukh', confidence: 90, bbox: { x0: 120, y0: 40, x1: 210, y1: 65 } },
            { text: '+91-98450-22119', confidence: 88, bbox: { x0: 440, y0: 40, x1: 620, y1: 65 } },
        ],
    });
    assert.equal(segments.length, 2);
    assert.equal(segments[0].text, 'Ananya Deshmukh');
    assert.equal(segments[1].text, '+91-98450-22119');

    // Synthetic buffer with #ffffff card and #173424 dark green text stripe
    const imgBuf = makeSolidBuffer(400, 200, 255, 255, 255);
    paintRect(imgBuf, 40, 30, 240, 60, 0x17, 0x34, 0x24);

    const detected = buildOcrDetectedLines({
        pixels: imgBuf,
        naturalWidth: 400,
        naturalHeight: 200,
        imageTransform: { left: 10, top: 10, scaleX: 1, scaleY: 1 },
        rawLines: [
            {
                text: 'Verde Studio',
                confidence: 95,
                bbox: { x0: 40, y0: 30, x1: 240, y1: 60 },
            },
            {
                text: 'Verde Studio duplicate',
                confidence: 65,
                bbox: { x0: 42, y0: 31, x1: 238, y1: 59 },
            },
        ],
    });

    assert.equal(detected.length, 1);
    assert.equal(detected[0].text, 'Verde Studio');
    assert.equal(detected[0].canvasLeft, 50);
    assert.equal(detected[0].canvasTop, 40);
    assert.equal(detected[0].fill, '#173424');
    assert.equal(detected[0].backgroundColor, '#ffffff');
    assert.equal(detected[0].backgroundComplexity, 'simple');
    assert.equal(detected[0].maskBackground, true);

    // Filter out candidates matching existing canvas text
    const filtered = filterCandidatesAgainstExistingText(detected, [
        {
            text: 'Verde Studio',
            left: 50,
            top: 40,
            width: 200,
            height: 30,
        },
    ]);
    assert.equal(filtered.length, 0);

    // Deduplicate retains higher confidence variant
    const deduped = deduplicateOcrLines([
        { ...detected[0], id: 'low', confidence: 55 },
        { ...detected[0], id: 'high', confidence: 94 },
    ]);
    assert.equal(deduped.length, 1);
    assert.equal(deduped[0].id, 'high');
});

test('Background Masking & Complexity: cleans raster text and warns on complex textures', () => {
    // Solid cream background with dark text box
    const buf = makeSolidBuffer(200, 100, 248, 250, 252);
    paintRect(buf, 40, 30, 120, 50, 17, 24, 39);

    const masked = maskRegionsInPixelBuffer(buf, [
        { bbox: { x0: 40, y0: 30, x1: 120, y1: 50 } },
    ]);

    // Original buffer remains untouched (non-destructive)
    const origIdx = (40 * 200 + 80) * 4;
    assert.equal(buf.data[origIdx], 17);

    // Masked interior should match surrounding off-white background closely
    assert.ok(Math.abs(masked.data[origIdx] - 248) <= 3);
    assert.ok(Math.abs(masked.data[origIdx + 1] - 250) <= 3);
    assert.ok(Math.abs(masked.data[origIdx + 2] - 252) <= 3);

    // High-contrast patterned background triggers 'complex' classification
    const noisy = makeSolidBuffer(120, 80, 30, 30, 30);
    for (let y = 0; y < 80; y++) {
        for (let x = 0; x < 120; x++) {
            const idx = (y * 120 + x) * 4;
            const bright = ((x + y) % 6) < 3 ? 245 : 20;
            noisy.data[idx] = bright;
            noisy.data[idx + 1] = (x * 7) % 255;
            noisy.data[idx + 2] = (y * 11) % 255;
        }
    }
    const complexity = assessRegionBackgroundComplexity(noisy, {
        x0: 25,
        y0: 20,
        x1: 95,
        y1: 55,
    });
    assert.equal(complexity.complexity, 'complex');
});

test('Logo Extraction & Background Removal: crop, corner sampling, flood vs global mode', () => {
    const src = makeSolidBuffer(100, 100, 255, 255, 255);
    // Colored blue outer square ring from (20,20) to (80,80) with white hole inside (35..65)
    paintRect(src, 20, 20, 80, 80, 15, 75, 160);
    paintRect(src, 35, 35, 65, 65, 255, 255, 255);

    const clamped = clampCropRect({ x: -10, y: 10, width: 200, height: 80 }, 100, 100);
    assert.deepEqual(clamped, { x: 0, y: 10, width: 100, height: 80 });

    const cropped = cropPixelBuffer(src, { x: 10, y: 10, width: 80, height: 80 });
    assert.equal(cropped.width, 80);
    assert.equal(cropped.height, 80);

    const corner = sampleCornerRgbColor(cropped);
    assert.equal(rgbToHex(corner), '#ffffff');
    assert.deepEqual(hexToRgb('#0fa'), { r: 0, g: 255, b: 170 });

    // Flood mode removes outer white margin while preserving enclosed inner white area
    const floodRemoved = removeBackgroundColorFromPixels(
        cropped,
        { r: 255, g: 255, b: 255 },
        20,
        'flood',
        false,
    );
    const outerCornerAlpha = floodRemoved.data[3];
    const blueRingIdx = (15 * 80 + 40) * 4;
    const innerWhiteIdx = (40 * 80 + 40) * 4;
    assert.equal(outerCornerAlpha, 0);
    assert.equal(floodRemoved.data[blueRingIdx + 3], 255);
    assert.equal(floodRemoved.data[innerWhiteIdx + 3], 255);

    // Global mode removes ALL white pixels including enclosed interior
    const globalRemoved = removeBackgroundColorFromPixels(
        cropped,
        { r: 255, g: 255, b: 255 },
        20,
        'global',
        false,
    );
    assert.equal(globalRemoved.data[innerWhiteIdx + 3], 0);
    assert.equal(globalRemoved.data[blueRingIdx + 3], 255);
});

test('Templates & Samples: editable template layers and valid 300 DPI sample PNGs', () => {
    const businessCardTemplates = EDITOR_TEMPLATES.filter(
        (t) => t.category === 'visiting-card',
    );
    assert.ok(businessCardTemplates.length >= 3);
    assert.ok(EDITOR_TEMPLATES.some((t) => t.category === 'letterhead'));
    assert.ok(EDITOR_TEMPLATES.some((t) => t.category === 'flyer'));
    assert.ok(EDITOR_TEMPLATES.some((t) => t.category === 'envelope'));

    for (const tpl of EDITOR_TEMPLATES) {
        const built = tpl.buildSides(CARD_DIMS);
        assert.ok(
            typeof built.front.background === 'string' && built.front.background.startsWith('#'),
            `${tpl.id} front must use Fabric v6 'background' hex property`,
        );
        assert.ok(Array.isArray(built.front.objects) && built.front.objects.length >= 4);
        assert.ok(
            built.front.objects.some((obj) => obj.type === 'IText'),
            `${tpl.id} must include independent editable IText layers`,
        );
        if (tpl.category === 'visiting-card') {
            assert.ok(built.back && Array.isArray(built.back.objects) && built.back.objects.length >= 2);
            assert.ok(
                typeof built.back.background === 'string' && built.back.background.startsWith('#'),
                `${tpl.id} back must use Fabric v6 'background' hex property`,
            );
        }
    }

    assert.equal(SAMPLE_PRINTABLE_DESIGNS.length, 8);
    for (const sample of SAMPLE_PRINTABLE_DESIGNS) {
        const pngPath = path.join(repoRoot, 'apps/web/public', sample.url);
        assert.ok(fs.existsSync(pngPath), `Missing sample file: ${pngPath}`);
        const buf = fs.readFileSync(pngPath);
        assert.equal(detectDesignMagicBytes(new Uint8Array(buf.subarray(0, 8))), 'image/png');
        // Verify embedded PNG pHYs chunk with 300 DPI (11811 px/m = 0x00002e23)
        const physIdx = buf.indexOf(Buffer.from('pHYs'));
        assert.ok(physIdx > 8, `${sample.filename} missing PNG pHYs DPI metadata chunk`);
        assert.equal(buf.readUInt32BE(physIdx + 4), 11811);
        assert.equal(buf.readUInt32BE(physIdx + 8), 11811);
    }
});

test('Design Storage Persistence & Quota Error Reporting', () => {
    const store = new Map();
    let throwQuota = false;

    const prevWindow = globalThis.window;
    globalThis.window = {
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => {
                if (throwQuota) {
                    const err = new Error('Quota exceeded');
                    err.name = 'QuotaExceededError';
                    throw err;
                }
                store.set(k, String(v));
            },
            removeItem: (k) => {
                store.delete(k);
            },
        },
    };

    try {
        const doc = {
            productId: 'prod-1',
            productSlug: 'visiting-cards',
            dimensions: CARD_DIMS,
            activeSide: 'front',
            sides: {
                front: {
                    version: '6.9.1',
                    backgroundColor: '#ffffff',
                    objects: [
                        {
                            type: 'IText',
                            text: 'Edited OCR Line',
                            editorId: 'ocr-1',
                            editorRole: 'ocr-text',
                            fill: '#173424',
                        },
                        {
                            type: 'Image',
                            editorId: 'logo-1',
                            editorName: 'Extracted Logo',
                            editorRole: 'extracted-logo',
                            src: 'data:image/png;base64,AAA',
                        },
                    ],
                },
                back: null,
            },
        };

        const saved = saveDesignForFileId('file-abc-123', {
            document: doc,
            frontFileId: 'file-abc-123',
            backFileId: null,
            preflight: {
                status: 'PASSED',
                dpi: 300,
                isDpiValid: true,
                bleedCompliant: true,
                warnings: [],
                errors: [],
            },
        });
        assert.equal(saved.ok, true);
        assert.equal(saved.quotaExceeded, false);
        assert.equal(saved.draftSaved, true);

        const loaded = loadDesignByFileId('file-abc-123');
        assert.ok(loaded);
        assert.equal(loaded.document.sides.front.objects[0].editorRole, 'ocr-text');
        assert.equal(loaded.document.sides.front.objects[1].editorRole, 'extracted-logo');

        throwQuota = true;
        const quotaResult = saveDesignForFileId('file-large', {
            document: doc,
            frontFileId: 'file-large',
        });
        assert.equal(quotaResult.ok, false);
        assert.equal(quotaResult.quotaExceeded, true);

        const draftQuota = saveDesignDraft(doc, 'file-large');
        assert.equal(draftQuota.ok, false);
        assert.equal(draftQuota.quotaExceeded, true);
    } finally {
        globalThis.window = prevWindow;
    }

    // Export dimensions sanity check for regression
    assert.deepEqual(getExportDimensions(CARD_DIMS), { width: 1122, height: 673 });
});
