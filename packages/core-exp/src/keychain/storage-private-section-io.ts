/**
 * This file provides some convenience IO functions for writing binary data to the 'private' section of one storage.
 *
 * In the future we should extend the WriteStorageAPI to include those functions.
 *
 * @author Erik Haßlmeyer <erik.hasslmeyer@refinio.net>
 * @copyright REFINIO GmbH 2022
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */
import type {FileCreationStatus} from '../storage';
import {
    hexToUint8ArrayWithCheck,
    uint8arrayToHexString
} from '../util/arraybuffer-to-and-from-hex-string';
import {readUTF8TextFile, writeUTF8TextFile} from '../system/storage-base';

/**
 * Store binary data in the 'private' section of ONE storage.
 *
 * Because we lack the proper API from one.core this just converts it to a hex string and stores it as string.
 *
 * @param {string} filename
 * @param {Uint8Array} content
 * @returns {Promise<FileCreationStatus>}
 */
export async function writeBinaryPrivateFile(
    filename: string,
    content: Uint8Array
): Promise<FileCreationStatus> {
    const valueAsString = uint8arrayToHexString(content);
    return writeUTF8TextFile(valueAsString, filename, 'private');
}

/**
 * Retrieve binary data from the 'private' section of ONE storage.
 *
 * Because we lack the proper API from one.core this reconstructs the binary data from the hex string that was stored with writeBinaryPrivateFile
 *
 * @param {string} filename
 * @returns {Promise<Uint8Array>}
 */
export async function readBinaryPrivateFile(filename: string): Promise<Uint8Array> {
    const value = await readUTF8TextFile(filename, 'private');
    return hexToUint8ArrayWithCheck(value);
}

/**
 * Check if a binary private file exists.
 *
 * Note: it would be better to check without catching an exception. There are more efficient ways
 * to check for existing file, but the storage interface currently does not support this.
 *
 * @param {string} filename
 * @returns {Promise<boolean>}
 */
export async function hasBinaryPrivateFile(filename: string): Promise<boolean> {
    try {
        await readUTF8TextFile(filename, 'private');
        return true;
    } catch (e) {
        if (e.name !== 'FileNotFoundError') {
            throw e;
        }

        return false;
    }
}
