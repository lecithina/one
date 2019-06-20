/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

import {SHA256Hash} from '@OneCoreTypes';
import {createFileReadStream} from './system/storage-streams';

/**
 * Concatenate an array of `ArrayBuffer` into a single `ArrayBuffer`.
 * @static
 * @param {ArrayBuffer[]} buffers
 * @returns {ArrayBuffer} Returns an `ArrayBuffer`
 */
export function concatenateUint8Arrays(buffers: ArrayBuffer[]): ArrayBuffer {
    let totalLength = 0;

    for (const arr of buffers) {
        totalLength += arr.byteLength;
    }

    const result = new Uint8Array(totalLength);

    let offset = 0;

    for (const arr of buffers) {
        result.set(new Uint8Array(arr), offset);
        offset += arr.byteLength;
    }

    return result.buffer;
}

/**
 * Reads a binary file in object storage in its entirety and returns it as `ArrayBuffer`.
 * There is an equivalent write function `storeArrayBufferAsBlob` on {@link WriteStorageApi}
 * objects.
 * @static
 * @param {SHA256Hash} hash
 * @returns {Promise<ArrayBuffer>} Returns an `ArrayBuffer`
 */
export async function readBlobAsArrayBuffer(hash: SHA256Hash): Promise<ArrayBuffer> {
    const stream = createFileReadStream(hash);

    const blobData: ArrayBuffer[] = [];

    stream.onData.addListener(data => {
        blobData.push(data);
    });

    await stream.promise;

    return concatenateUint8Arrays(blobData);
}

/**
 * Reads a binary file in object storage in its entirety and returns it as Base64 encoded string.
 * There is an equivalent write function `storeBase64StringAsBlob` on {@link WriteStorageApi}
 * objects.
 * @static
 * @param {SHA256Hash} hash
 * @returns {Promise<string>} Returns a Base64 encoded string
 */
export async function readBlobAsBase64(hash: SHA256Hash): Promise<string> {
    const stream = createFileReadStream(hash, 'base64');

    const data: string[] = [];

    stream.onData.addListener(chunk => {
        data.push(chunk);
    });

    await stream.promise;

    return data.join('');
}
