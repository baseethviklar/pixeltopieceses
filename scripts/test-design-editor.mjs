import test from 'node:test';
import assert from 'node:assert/strict';

import {
    getDisplayCanvasSize,
    getExportDimensions,
    getFullBleedSize,
    getProductDimensions,
    getSafeDisplayBounds,
    getTrimDisplayBounds,
    mmToPixels,
} from '../apps/web/src/features/design-editor/dimensions.ts';
import {
    clearDesignDraft,
    loadDesignByFileId,
    loadDesignDraft,
    saveDesignForFileId,
} from '../apps/web/src/features/design-editor/designStorage.ts';
import { addPngDpiMetadata } from '../apps/web/src/features/design-editor/pngMetadata.ts';
import {
    getProductQuantityRule as getWebQuantityRule,
    validateProductQuantity as validateWebQuantity,
} from '../apps/web/src/utils/quantityRules.ts';
import {
    getProductQuantityRule as getApiQuantityRule,
    validateQuantityForRule as validateApiQuantity,
} from '../apps/api/src/utils/quantityRules.ts';

test('mmToPixels converts millimeters accurately at 300 DPI', () => {
    assert.equal(mmToPixels(91, 300), 1075);
    assert.equal(mmToPixels(61, 300), 720);
    assert.equal(mmToPixels(216, 300), 2551);
    assert.equal(mmToPixels(303, 300), 3579);
});

test('getExportDimensions matches PreflightService expectations for all 4 SKUs', () => {
    const visitingCard = getProductDimensions({
        sku: 'VISITING_CARD',
        trimWidthMm: 85,
        trimHeightMm: 55,
        bleedMm: 3,
        defaultDpi: 300,
    });
    assert.deepEqual(getExportDimensions(visitingCard), { width: 1075, height: 720 });

    const squareCard = getProductDimensions(
        { sku: 'VISITING_CARD', trimWidthMm: 85, trimHeightMm: 55, bleedMm: 3, defaultDpi: 300 },
        { shape: 'square' },
    );
    assert.deepEqual(getExportDimensions(squareCard), { width: 1075, height: 1075 });

    const letterhead = getProductDimensions({
        sku: 'LETTERHEAD_A4',
        trimWidthMm: 210,
        trimHeightMm: 297,
        bleedMm: 3,
        defaultDpi: 300,
        spec: { safety_margin_mm: '4' },
    });
    assert.equal(letterhead.safetyMarginMm, 4);
    assert.deepEqual(getExportDimensions(letterhead), { width: 2551, height: 3579 });

    const flyer = getProductDimensions({
        sku: 'FLYER_A5',
        trimWidthMm: 148,
        trimHeightMm: 210,
        bleedMm: 3,
        defaultDpi: 300,
    });
    assert.deepEqual(getExportDimensions(flyer), { width: 1819, height: 2551 });

    // ENVELOPE_DL normalizes portrait DB dimensions (110x220) to landscape (220x110)
    const envelope = getProductDimensions({
        sku: 'ENVELOPE_DL',
        trimWidthMm: 110,
        trimHeightMm: 220,
        bleedMm: 3,
        defaultDpi: 300,
    });
    assert.equal(envelope.trimWidthMm, 220);
    assert.equal(envelope.trimHeightMm, 110);
    assert.deepEqual(getExportDimensions(envelope), { width: 2669, height: 1370 });
});

test('display canvas and print guide bounds fit viewport and nest strictly inside bleed > trim > safe', () => {
    const skus = [
        { sku: 'VISITING_CARD', trimWidthMm: 85, trimHeightMm: 55, bleedMm: 3, defaultDpi: 300 },
        { sku: 'LETTERHEAD_A4', trimWidthMm: 210, trimHeightMm: 297, bleedMm: 3, defaultDpi: 300 },
        { sku: 'FLYER_A5', trimWidthMm: 148, trimHeightMm: 210, bleedMm: 3, defaultDpi: 300 },
        { sku: 'ENVELOPE_DL', trimWidthMm: 110, trimHeightMm: 220, bleedMm: 3, defaultDpi: 300 },
    ];

    for (const prod of skus) {
        const dims = getProductDimensions(prod);
        const canvas = getDisplayCanvasSize(dims);
        const trim = getTrimDisplayBounds(dims);
        const safe = getSafeDisplayBounds(dims);
        const fullMm = getFullBleedSize(dims);

        assert.ok(canvas.width <= 560, `${prod.sku} width fits viewport`);
        assert.ok(canvas.height <= 400, `${prod.sku} height fits viewport`);

        const canvasRatio = canvas.width / canvas.height;
        const mmRatio = fullMm.widthMm / fullMm.heightMm;
        assert.ok(Math.abs(canvasRatio - mmRatio) < 0.02, `${prod.sku} preserves aspect ratio`);

        assert.ok(trim.left > 0 && trim.top > 0);
        assert.ok(trim.width < canvas.width && trim.height < canvas.height);
        assert.ok(safe.left > trim.left && safe.top > trim.top);
        assert.ok(safe.width < trim.width && safe.height < trim.height);
    }
});

test('designStorage saves, loads by fileId and draft slug, and clears drafts safely', () => {
    const memoryStore = new Map();
    globalThis.window = {
        localStorage: {
            getItem: (k) => (memoryStore.has(k) ? memoryStore.get(k) : null),
            setItem: (k, v) => memoryStore.set(k, String(v)),
            removeItem: (k) => memoryStore.delete(k),
        },
    };

    const doc = {
        productId: 'prod-1',
        productSlug: 'visiting-cards',
        dimensions: {
            trimWidthMm: 85,
            trimHeightMm: 55,
            bleedMm: 3,
            safetyMarginMm: 3,
            dpi: 300,
        },
        sides: {
            front: { objects: [{ type: 'i-text', text: 'PixelToPieces' }] },
            back: { objects: [{ type: 'rect' }] },
        },
        activeSide: 'front',
    };

    saveDesignForFileId('front-uuid.png', {
        document: doc,
        frontFileId: 'front-uuid.png',
        backFileId: 'back-uuid.png',
        preflight: {
            status: 'WARNING',
            dpi: 300,
            isDpiValid: true,
            bleedCompliant: true,
            colorSpace: 'srgb',
            warnings: ['RGB converted on press'],
            errors: [],
        },
    });

    const byFile = loadDesignByFileId('front-uuid.png');
    assert.ok(byFile);
    assert.equal(byFile.backFileId, 'back-uuid.png');
    assert.equal(byFile.document.sides.front.objects[0].text, 'PixelToPieces');

    const draft = loadDesignDraft('visiting-cards');
    assert.ok(draft);
    assert.equal(draft.frontFileId, 'front-uuid.png');

    clearDesignDraft('visiting-cards');
    assert.equal(loadDesignDraft('visiting-cards'), null);
    assert.ok(loadDesignByFileId('front-uuid.png'));

    delete globalThis.window;
});

test('centralized web and API quantity rules enforce SKU-specific MOQs and increments across all 4 SKUs', () => {
    const cases = [
        {
            sku: 'VISITING_CARD',
            slug: 'visiting-cards',
            expectedMin: 1000,
            expectedStep: 1000,
            valid: [1000, 2000, 3000],
            invalid: [0, 500, 1500, -1000, 1000.5],
        },
        {
            sku: 'LETTERHEAD_A4',
            slug: 'letterheads-a4',
            expectedMin: 500,
            expectedStep: 500,
            valid: [500, 1000, 1500, 2000],
            invalid: [0, 250, 750, -500, 500.5],
        },
        {
            sku: 'FLYER_A5',
            slug: 'flyers-a5',
            expectedMin: 500,
            expectedStep: 500,
            valid: [500, 1000, 1500, 2500],
            invalid: [0, 250, 750, -500],
        },
        {
            sku: 'ENVELOPE_DL',
            slug: 'envelopes-dl',
            expectedMin: 500,
            expectedStep: 500,
            valid: [500, 1000, 1500, 2500],
            invalid: [0, 250, 750, -500],
        },
    ];

    for (const tc of cases) {
        const webRule = getWebQuantityRule({ sku: tc.sku, productSlug: tc.slug });
        const apiRule = getApiQuantityRule({ sku: tc.sku, slug: tc.slug });

        assert.equal(webRule.minQuantity, tc.expectedMin, `${tc.sku} web MOQ`);
        assert.equal(webRule.step, tc.expectedStep, `${tc.sku} web step`);
        assert.equal(apiRule.minQuantity, tc.expectedMin, `${tc.sku} API MOQ`);
        assert.equal(apiRule.step, tc.expectedStep, `${tc.sku} API step`);

        for (const qty of tc.valid) {
            assert.equal(validateWebQuantity(qty, webRule).valid, true, `${tc.sku} web accepts ${qty}`);
            assert.equal(validateApiQuantity(qty, apiRule).valid, true, `${tc.sku} API accepts ${qty}`);
        }
        for (const qty of tc.invalid) {
            assert.equal(validateWebQuantity(qty, webRule).valid, false, `${tc.sku} web rejects ${qty}`);
            assert.equal(validateApiQuantity(qty, apiRule).valid, false, `${tc.sku} API rejects ${qty}`);
        }
    }
});

test('addPngDpiMetadata writes a valid 300 DPI pHYs chunk with IEEE CRC32', async () => {
    const sample1x1Png = new Uint8Array([
        137, 80, 78, 71, 13, 10, 26, 10,
        0, 0, 0, 13, 73, 72, 68, 82,
        0, 0, 0, 1, 0, 0, 0, 1,
        8, 6, 0, 0, 0, 31, 21, 196, 137,
        0, 0, 0, 10, 73, 68, 65, 84,
        120, 156, 99, 0, 1, 0, 0, 5, 0, 1, 13, 10, 45, 180,
        0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
    ]);

    const firstPass = await addPngDpiMetadata(new Blob([sample1x1Png], { type: 'image/png' }), 300);
    // Applying again tests existing pHYs replacement path
    const secondPass = await addPngDpiMetadata(firstPass, 300);
    const out = new Uint8Array(await secondPass.arrayBuffer());
    const view = new DataView(out.buffer);

    let offset = 8;
    let physCount = 0;
    let xPpm = 0;
    let yPpm = 0;
    let unit = -1;
    let idatOffset = -1;
    let physOffset = -1;

    while (offset + 12 <= out.length) {
        const len = view.getUint32(offset, false);
        const type = String.fromCharCode(
            out[offset + 4],
            out[offset + 5],
            out[offset + 6],
            out[offset + 7],
        );
        if (type === 'pHYs') {
            physCount++;
            physOffset = offset;
            xPpm = view.getUint32(offset + 8, false);
            yPpm = view.getUint32(offset + 12, false);
            unit = out[offset + 16];
        }
        if (type === 'IDAT' && idatOffset < 0) {
            idatOffset = offset;
        }
        if (type === 'IEND') break;
        offset += 12 + len;
    }

    assert.equal(physCount, 1);
    assert.ok(physOffset > 0 && physOffset < idatOffset, 'pHYs appears before IDAT');
    assert.equal(xPpm, 11811);
    assert.equal(yPpm, 11811);
    assert.equal(unit, 1);
});
