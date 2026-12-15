const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10] as const;

const CRC32_TABLE = (() => {
    const table = new Uint32Array(256);

    for (let i = 0; i < 256; i++) {
        let crc = i;

        for (let j = 0; j < 8; j++) {
            crc = (crc & 1) !== 0 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
        }

        table[i] = crc >>> 0;
    }

    return table;
})();

/**
 * Calculate IEEE 802.3 CRC32 checksum for a PNG chunk (type + payload).
 */
function crc32(bytes: Uint8Array): number {
    let crc = 0xffffffff;

    for (let i = 0; i < bytes.length; i++) {
        crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }

    return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Build a standards-compliant 21-byte PNG `pHYs` chunk encoding DPI in pixels per metre.
 */
function createPhysChunk(dpi: number): Uint8Array {
    const safeDpi = Number.isFinite(dpi) && dpi > 0 ? dpi : 300;
    const pixelsPerMeter = Math.round(safeDpi / 0.0254);

    const chunk = new Uint8Array(21);
    const view = new DataView(chunk.buffer);

    view.setUint32(0, 9, false); // Payload length: 9 bytes
    chunk.set([112, 72, 89, 115], 4); // "pHYs"
    view.setUint32(8, pixelsPerMeter, false); // X pixels per unit
    view.setUint32(12, pixelsPerMeter, false); // Y pixels per unit
    chunk[16] = 1; // Unit specifier: 1 = metre

    const checksum = crc32(chunk.subarray(4, 17));
    view.setUint32(17, checksum, false);

    return chunk;
}

/**
 * Insert or replace the PNG `pHYs` chunk so readers (sips, Photoshop, Sharp) see the target DPI.
 */
export async function addPngDpiMetadata(
    blob: Blob,
    dpi: number,
): Promise<Blob> {
    const bytes = new Uint8Array(await blob.arrayBuffer());

    if (
        bytes.length < PNG_SIGNATURE.length ||
        !PNG_SIGNATURE.every((value, index) => bytes[index] === value)
    ) {
        throw new Error('Invalid PNG file generated for print export.');
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const physChunk = createPhysChunk(dpi);

    let offset = PNG_SIGNATURE.length;
    let existingPhysStart = -1;
    let existingPhysEnd = -1;
    let insertAt = -1;

    while (offset + 12 <= bytes.length) {
        const length = view.getUint32(offset, false);
        const totalChunkLength = 12 + length;

        if (offset + totalChunkLength > bytes.length) {
            throw new Error('Corrupt PNG chunk structure encountered during export.');
        }

        const type = String.fromCharCode(
            bytes[offset + 4],
            bytes[offset + 5],
            bytes[offset + 6],
            bytes[offset + 7],
        );

        if (type === 'pHYs' && existingPhysStart < 0) {
            existingPhysStart = offset;
            existingPhysEnd = offset + totalChunkLength;
        }

        // Per PNG specification, pHYs must appear before PLTE and IDAT.
        if (insertAt < 0 && (type === 'PLTE' || type === 'IDAT')) {
            insertAt = offset;
        }

        if (type === 'IEND') {
            break;
        }

        offset += totalChunkLength;
    }

    let output: Uint8Array;

    if (existingPhysStart >= 0) {
        const removedLength = existingPhysEnd - existingPhysStart;
        output = new Uint8Array(bytes.length - removedLength + physChunk.length);
        output.set(bytes.subarray(0, existingPhysStart), 0);
        output.set(physChunk, existingPhysStart);
        output.set(
            bytes.subarray(existingPhysEnd),
            existingPhysStart + physChunk.length,
        );
    } else {
        if (insertAt < 0) {
            throw new Error('Unable to locate PNG image data.');
        }

        output = new Uint8Array(bytes.length + physChunk.length);
        output.set(bytes.subarray(0, insertAt), 0);
        output.set(physChunk, insertAt);
        output.set(bytes.subarray(insertAt), insertAt + physChunk.length);
    }

    const exactBuffer = output.slice().buffer;
    return new Blob([exactBuffer], { type: 'image/png' });
}
