import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

import {
    getExportDimensions,
    getProductDimensions,
} from '../apps/web/src/features/design-editor/dimensions.ts';
import { addPngDpiMetadata } from '../apps/web/src/features/design-editor/pngMetadata.ts';

const API_BASE = process.env.API_BASE_URL || 'http://127.0.0.1:13000/api/v1';

const PNG_CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        table[i] = c >>> 0;
    }
    return table;
})();

function pngChunk(type, data) {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);

    let crc = 0xffffffff;
    for (const byte of typeBuf) {
        crc = PNG_CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    }
    for (const byte of data) {
        crc = PNG_CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    }
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);

    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

async function createSolid300DpiPng(width, height, [r, g, b] = [23, 52, 36]) {
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 2; // RGB color type
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;

    const stride = 1 + width * 3;
    const raw = Buffer.alloc(stride * height);
    for (let y = 0; y < height; y++) {
        const rowStart = y * stride;
        raw[rowStart] = 0; // filter None
        for (let x = 0; x < width; x++) {
            const px = rowStart + 1 + x * 3;
            raw[px] = r;
            raw[px + 1] = g;
            raw[px + 2] = b;
        }
    }

    const compressed = zlib.deflateSync(raw);
    const basePng = Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        pngChunk('IHDR', ihdr),
        pngChunk('IDAT', compressed),
        pngChunk('IEND', Buffer.alloc(0)),
    ]);

    const withPhys = await addPngDpiMetadata(
        new Blob([basePng], { type: 'image/png' }),
        300,
    );
    return Buffer.from(await withPhys.arrayBuffer());
}

function parsePngStructure(pngBuffer) {
    let offset = 8;
    const chunks = [];
    let ihdr = null;
    let phys = null;

    while (offset + 12 <= pngBuffer.length) {
        const len = pngBuffer.readUInt32BE(offset);
        const type = pngBuffer.subarray(offset + 4, offset + 8).toString('ascii');
        chunks.push(type);
        if (type === 'IHDR') {
            ihdr = {
                width: pngBuffer.readUInt32BE(offset + 8),
                height: pngBuffer.readUInt32BE(offset + 12),
            };
        }
        if (type === 'pHYs') {
            phys = {
                xPpm: pngBuffer.readUInt32BE(offset + 8),
                yPpm: pngBuffer.readUInt32BE(offset + 12),
                unit: pngBuffer[offset + 16],
            };
        }
        if (type === 'IEND') break;
        offset += 12 + len;
    }

    return { chunks, ihdr, phys };
}

async function uploadBuffer(buffer, filename, contentType = 'image/png') {
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: contentType }), filename);

    const res = await fetch(`${API_BASE}/uploads`, {
        method: 'POST',
        body: form,
    });
    assert.equal(res.status, 200, `Upload ${filename} failed`);
    const data = await res.json();
    assert.ok(data.fileId, 'Upload must return fileId');
    return data.fileId;
}

function cookieFromHeaders(res) {
    const raw = res.headers.get('set-cookie');
    return raw ? raw.split(';')[0] : '';
}

test('300 DPI PNG export, CMYK vs sRGB preflight, front+back persistence, and all-SKU quantity rules work end-to-end', async () => {
    const productsRes = await fetch(`${API_BASE}/products`);
    assert.equal(productsRes.status, 200);
    const products = await productsRes.json();
    assert.ok(Array.isArray(products) && products.length >= 4);

    const card = products.find((p) => p.sku === 'VISITING_CARD');
    const letterhead = products.find((p) => p.sku === 'LETTERHEAD_A4');
    const flyer = products.find((p) => p.sku === 'FLYER_A5');
    const envelope = products.find((p) => p.sku === 'ENVELOPE_DL');
    assert.ok(card && letterhead && flyer && envelope, 'All 4 SKUs must exist');

    // 1. Export dimensions & 300 DPI PNG metadata across product profiles
    const cardExport = getExportDimensions(getProductDimensions(card));
    const lhExport = getExportDimensions(getProductDimensions(letterhead));
    const flyerExport = getExportDimensions(getProductDimensions(flyer));
    const envExport = getExportDimensions(getProductDimensions(envelope));
    assert.deepEqual(cardExport, { width: 1075, height: 720 });
    assert.deepEqual(lhExport, { width: 2551, height: 3579 });
    assert.deepEqual(flyerExport, { width: 1819, height: 2551 });
    assert.deepEqual(envExport, { width: 2669, height: 1370 });

    const frontPng = await createSolid300DpiPng(cardExport.width, cardExport.height, [23, 52, 36]);
    const backPng = await createSolid300DpiPng(cardExport.width, cardExport.height, [15, 23, 42]);

    for (const [label, buf] of [['front', frontPng], ['back', backPng]]) {
        const parsed = parsePngStructure(buf);
        assert.deepEqual(parsed.ihdr, { width: 1075, height: 720 }, `${label} IHDR dimensions`);
        assert.deepEqual(parsed.phys, { xPpm: 11811, yPpm: 11811, unit: 1 }, `${label} pHYs chunk`);
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pxp-issue9-'));
    let cmykJpeg = null;
    try {
        if (process.platform === 'darwin') {
            for (const [label, buf] of [['front', frontPng], ['back', backPng]]) {
                const filePath = path.join(tmpDir, `${label}.png`);
                fs.writeFileSync(filePath, buf);
                const out = execFileSync(
                    'sips',
                    ['-g', 'pixelWidth', '-g', 'pixelHeight', '-g', 'dpiWidth', '-g', 'dpiHeight', filePath],
                    { encoding: 'utf8' },
                );
                assert.match(out, /pixelWidth:\s*1075/);
                assert.match(out, /pixelHeight:\s*720/);
                assert.match(out, /dpiWidth:\s*300\.000/);
                assert.match(out, /dpiHeight:\s*300\.000/);
            }

            const cmykProfile = '/System/Library/ColorSync/Profiles/Generic CMYK Profile.icc';
            if (fs.existsSync(cmykProfile)) {
                const frontPath = path.join(tmpDir, 'front.png');
                const cmykPath = path.join(tmpDir, 'front-cmyk.jpg');
                execFileSync(
                    'sips',
                    ['-s', 'format', 'jpeg', '-m', cmykProfile, frontPath, '--out', cmykPath],
                    { encoding: 'utf8' },
                );
                cmykJpeg = fs.readFileSync(cmykPath);
            }
        }
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    // 2. Upload front & back PNGs to MinIO and verify sRGB WARNING vs CMYK PASSED preflight
    const frontFileId = await uploadBuffer(frontPng, 'visiting-cards-front-300dpi.png', 'image/png');
    const backFileId = await uploadBuffer(backPng, 'visiting-cards-back-300dpi.png', 'image/png');

    for (const [label, fileId] of [['front', frontFileId], ['back', backFileId]]) {
        const preRes = await fetch(
            `${API_BASE}/preflight/inspect/${encodeURIComponent(fileId)}?sku=VISITING_CARD`,
            { method: 'POST' },
        );
        assert.equal(preRes.status, 200, `${label} preflight HTTP 200`);
        const report = await preRes.json();
        assert.equal(report.status, 'WARNING', `${label} sRGB returns WARNING`);
        assert.equal(report.dpi, 300, `${label} reports 300 DPI`);
        assert.equal(report.isDpiValid, true, `${label} DPI valid`);
        assert.equal(report.bleedCompliant, true, `${label} bleed compliant`);
        assert.equal(report.colorSpace, 'srgb', `${label} colorSpace is srgb`);
        assert.equal(report.errors.length, 0, `${label} zero errors`);
        assert.ok(report.warnings.some((w) => w.includes('CMYK')), `${label} warns about CMYK`);
    }

    if (cmykJpeg) {
        const cmykFileId = await uploadBuffer(cmykJpeg, 'visiting-cards-cmyk.jpg', 'image/jpeg');
        const cmykRes = await fetch(
            `${API_BASE}/preflight/inspect/${encodeURIComponent(cmykFileId)}?sku=VISITING_CARD`,
            { method: 'POST' },
        );
        assert.equal(cmykRes.status, 200);
        const cmykReport = await cmykRes.json();
        assert.equal(cmykReport.status, 'PASSED');
        assert.equal(cmykReport.colorSpace, 'cmyk');
        assert.equal(cmykReport.isDpiValid, true);
        assert.equal(cmykReport.bleedCompliant, true);
        assert.equal(cmykReport.warnings.length, 0);
        assert.equal(cmykReport.errors.length, 0);
    }

    // 3. Test quantity rules across all 4 SKUs on /products/:slug/calculate
    const skuSpecs = [
        { prod: card, validQty: 2000, invalidQtys: [500, 1500], options: { shape: 'standard' } },
        { prod: letterhead, validQty: 1500, invalidQtys: [250, 750], options: { paper: '100gsm' } },
        { prod: flyer, validQty: 1500, invalidQtys: [250, 750], options: { paper: '130gsm' } },
        { prod: envelope, validQty: 1500, invalidQtys: [250, 750], options: { shape: 'standard' } },
    ];

    for (const spec of skuSpecs) {
        const okRes = await fetch(`${API_BASE}/products/${spec.prod.slug}/calculate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ quantity: spec.validQty, options: spec.options }),
        });
        assert.equal(okRes.status, 200, `${spec.prod.sku} calculate accepts ${spec.validQty}`);

        for (const badQty of spec.invalidQtys) {
            const badRes = await fetch(`${API_BASE}/products/${spec.prod.slug}/calculate`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ quantity: badQty, options: spec.options }),
            });
            assert.equal(badRes.status, 400, `${spec.prod.sku} calculate rejects ${badQty}`);
        }
    }

    // 4. Guest -> Login Cart Merge -> Cross-Device Login Recovery -> Order Creation Persistence
    const uniqueEmail = `issue9_e2e_${Date.now()}@pixeltopieces.local`;
    const password = 'Issue9TestPassword!';

    const signupRes = await fetch(`${API_BASE}/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: uniqueEmail, password, name: 'Issue 9 Verifier' }),
    });
    assert.equal(signupRes.status, 201);
    const deviceACookie = cookieFromHeaders(signupRes);

    // Front-only item (backward compatibility, 500-unit MOQ/step on LETTERHEAD_A4)
    const addLhRes = await fetch(`${API_BASE}/cart/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: deviceACookie },
        body: JSON.stringify({
            productId: letterhead.id,
            quantity: 500,
            options: { paper: '100gsm' },
            artworkFileId: frontFileId,
        }),
    });
    assert.equal(addLhRes.status, 201);
    const lhCart = await addLhRes.json();
    const lhItem = lhCart.items.find((i) => i.productId === letterhead.id);
    assert.equal(lhItem.backArtworkFileId, null);
    assert.equal(lhItem.minQuantity, 500);
    assert.equal(lhItem.quantityStep, 500);

    const badLhPatch = await fetch(`${API_BASE}/cart/items/${lhItem.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: deviceACookie },
        body: JSON.stringify({ quantity: 750 }),
    });
    assert.equal(badLhPatch.status, 400);

    const goodLhPatch = await fetch(`${API_BASE}/cart/items/${lhItem.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: deviceACookie },
        body: JSON.stringify({ quantity: 1500 }),
    });
    assert.equal(goodLhPatch.status, 200);
    const patchedLhCart = await goodLhPatch.json();
    assert.equal(patchedLhCart.items.find((i) => i.id === lhItem.id).quantity, 1500);
    assert.equal(patchedLhCart.subtotal, 4200);

    // Guest adds Front+Back Visiting Card -> logs in -> merges into customer cart
    const guestAddRes = await fetch(`${API_BASE}/cart/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            productId: card.id,
            quantity: 1000,
            options: { shape: 'standard' },
            artworkFileId: frontFileId,
            backArtworkFileId: backFileId,
        }),
    });
    assert.equal(guestAddRes.status, 201);
    const guestCookie = cookieFromHeaders(guestAddRes);

    const mergeLoginRes = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: guestCookie },
        body: JSON.stringify({ email: uniqueEmail, password }),
    });
    assert.equal(mergeLoginRes.status, 200);

    // Fresh login without prior cookies ("another device" / browser restart)
    const deviceBLoginRes = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: uniqueEmail, password }),
    });
    assert.equal(deviceBLoginRes.status, 200);
    const deviceBCookie = cookieFromHeaders(deviceBLoginRes);

    const deviceBCartRes = await fetch(`${API_BASE}/cart`, {
        headers: { Cookie: deviceBCookie },
    });
    assert.equal(deviceBCartRes.status, 200);
    const deviceBCart = await deviceBCartRes.json();
    assert.equal(deviceBCart.items.length, 2);

    const recoveredCard = deviceBCart.items.find((i) => i.productId === card.id);
    assert.ok(recoveredCard);
    assert.equal(recoveredCard.artworkFileId, frontFileId);
    assert.equal(recoveredCard.backArtworkFileId, backFileId);
    assert.equal(recoveredCard.minQuantity, 1000);
    assert.equal(recoveredCard.quantityStep, 1000);

    // Verify Visiting Card rejects invalid 500/1500 step via PATCH
    const badCardPatch = await fetch(`${API_BASE}/cart/items/${recoveredCard.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: deviceBCookie },
        body: JSON.stringify({ quantity: 500 }),
    });
    assert.equal(badCardPatch.status, 400);

    // Place order -> verify DB OrderItem persists both artworkFileId and backArtworkFileId
    const orderRes = await fetch(`${API_BASE}/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: deviceBCookie },
        body: JSON.stringify({
            customerName: 'Issue 9 Verifier',
            customerEmail: uniqueEmail,
            customerPhone: '9876543210',
            shippingAddress: {
                street: '100 Press Lane',
                city: 'Bengaluru',
                state: 'Karnataka',
                pincode: '560001',
            },
            shippingMethod: 'standard',
        }),
    });
    assert.equal(orderRes.status, 201);
    const createdOrder = await orderRes.json();
    const orderedCard = createdOrder.items.find((i) => i.productId === card.id);
    const orderedLh = createdOrder.items.find((i) => i.productId === letterhead.id);
    assert.equal(orderedCard.artworkFileId, frontFileId);
    assert.equal(orderedCard.backArtworkFileId, backFileId);
    assert.equal(orderedCard.preflightReport.backDpi, 300);
    assert.equal(orderedLh.artworkFileId, frontFileId);
    assert.equal(orderedLh.backArtworkFileId, null);

    const myOrdersRes = await fetch(`${API_BASE}/orders/my-orders`, {
        headers: { Cookie: deviceBCookie },
    });
    assert.equal(myOrdersRes.status, 200);
    const myOrders = await myOrdersRes.json();
    const fetchedOrder = myOrders.orders.find((o) => o.id === createdOrder.orderId);
    assert.equal(
        fetchedOrder.items.find((i) => i.productId === card.id).backArtworkFileId,
        backFileId,
    );

    const getOrderRes = await fetch(`${API_BASE}/orders/${createdOrder.orderId}`);
    assert.equal(getOrderRes.status, 200);
    const orderDetail = await getOrderRes.json();
    assert.equal(
        orderDetail.items.find((i) => i.productId === card.id).backArtworkFileId,
        backFileId,
    );

    const clearCartRes = await fetch(`${API_BASE}/cart`, {
        method: 'DELETE',
        headers: { Cookie: deviceBCookie },
    });
    assert.equal(clearCartRes.status, 200);
});
