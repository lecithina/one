/**
 * Ensure that a Uint8Array is backed by an ArrayBuffer.
 * Needed for code that uses old version of typescript.
 *
 * @param {Uint8Array} uint8Array
 * @returns {Uint8Array<ArrayBuffer>}
 */
export function ensureUint8ArrayArrayBuffer(uint8Array: Uint8Array): Uint8Array<ArrayBuffer> {
    if (uint8Array.buffer instanceof ArrayBuffer) {
        return uint8Array as Uint8Array<ArrayBuffer>;
    }

    const arrayBuffer = new ArrayBuffer(uint8Array.byteLength);
    const output = new Uint8Array(arrayBuffer);
    output.set(uint8Array);
    return output;
}

/**
 * Ensure that a Buffer is backed by an ArrayBuffer.
 * Needed for code that uses old version of typescript.
 *
 * @param {Buffer} buffer
 * @returns {ArrayBuffer}
 */
export function ensureArrayBuffer(buffer: Buffer): ArrayBuffer {
    if (buffer.buffer instanceof ArrayBuffer) {
        return buffer.buffer;
    }

    const arrayBuffer = new ArrayBuffer(buffer.byteLength);
    const output = new Uint8Array(arrayBuffer);
    output.set(buffer);
    return output.buffer;
}
