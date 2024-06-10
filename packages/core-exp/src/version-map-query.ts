/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {OneVersionedObjectTypes} from './recipes.js';
import {STORAGE} from './storage-base-common.js';
import {readUTF8TextFile} from './system/storage-base.js';
import {serializeWithType} from './util/promise.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';
import {ensureHash} from './util/type-checks.js';

export async function getNthVersionMapHash<T extends OneVersionedObjectTypes>(
    idHash: SHA256IdHash<T>,
    index: number = -1
): Promise<SHA256Hash<T>> {
    const entry = await getNthLineSerialized(idHash, index);
    return ensureHash(entry);
}

export async function getNthVersionMapEntry<T extends OneVersionedObjectTypes>(
    idHash: SHA256IdHash<T>,
    index: number = -1,
    serialize = true
): Promise<any> {
    // timestamp,object-hash\n
    const entry = await (serialize
        ? getNthLineSerialized(idHash, index)
        : getNthLine(idHash, index));
    return {
        timestamp: +entry,
        hash: ensureHash(entry)
    };
}

export function getAllVersionMapEntries<T extends OneVersionedObjectTypes>(
    idHash: SHA256IdHash<T>
): Promise<any> {
    async function getEntries(): Promise<any> {
        const mapData = await readUTF8TextFile(idHash, STORAGE.VHEADS);

        return mapData
            .slice(0, -1) // Remove the final newline character
            .split('\n')
            .map(entry => ({
                timestamp: +entry,
                hash: ensureHash(entry)
            }));
    }

    return serializeWithType('VersionMap ' + idHash, getEntries);
}
