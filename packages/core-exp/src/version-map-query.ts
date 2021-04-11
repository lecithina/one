/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * System-internal version maps for versioned objects are CSV files with LF (Unix style newline)
 * line endings and comma-separated pairs of Plan-hash, object-hash. The Plan hash shows which
 * Plan created the object whose hash is on the right side. All object hashes in a given version
 * map are versions of the same ID object.
 *
 * Since we only append to the file the latest version can be found at the very end, and the
 * order is a chronological log of version creation.
 *
 * Format:
 *
 * ```
 * timestamp,planHash,objectHash
 * timestamp,planHash,objectHash
 * timestamp,planHash,objectHash
 * ...
 * ```
 *
 * The `timestamp` is the time when the version map entry was made.
 *
 * @module
 */

import {OneVersionedObjectTypes, SHA256Hash, SHA256IdHash} from '@OneCoreTypes';
import {createError} from './errors';
import {VersionMapEntry} from './storage';
import {readUTF8TextFile} from './system/storage-base';
import {serializeWithType} from './util/promise';
import {substrForceMemCopy} from './util/string';
import {ensureHash} from './util/type-checks';
import {TIMESTAMP_LENGTH} from './version-map-updater';

/**
 * Each entry is "timestamp,hash,hash\n" where the timestamp is a fixed-length string and each
 * SHA-256 hash is 64 (hexadecimal) characters long.
 * Total: TIMESTAMP_LENGTH + 1 + 64 + 1 + 64 + 1
 * @private
 * @type {number}
 */
const LINE_LENGTH = TIMESTAMP_LENGTH + 131;

/**
 * @private
 * @param {SHA256IdHash} idHash - The filename of the map to be loaded, which is the ID hash of a
 * versioned object
 * @param {number} [index=-1] - The zero-based integer index (0, 1,...) in the version map from
 * which the object hash should be returned. If the index is *negative* the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, or -2 for the last but one, etc. If no index is given the default is -1 for the latest
 * version.
 * @returns {Promise<string>} Returns a promise resolving with the n-th entry (line) in the version
 * map. THERE ARE NO SANITY CHECKS: We expect this data loaded from storage to be correct.
 */
function getNthLineSerialized(idHash: SHA256IdHash, index: number = -1): Promise<string> {
    async function getNthLineSerializedCb(): Promise<string> {
        // Our policy: No writing to function parameters, even if it's a primitive value
        let newIndex = index;

        const mapData = await readUTF8TextFile(idHash, 'version-maps');
        const total = mapData.length / LINE_LENGTH;

        if (newIndex > total - 1 || newIndex < -total) {
            throw createError('VMQ-GNTH1', {
                newIndex,
                sOrL: newIndex < 0 ? 'small' : 'large',
                total
            });
        }

        if (newIndex < 0) {
            // Note that this is a subtraction :-)
            newIndex = total + newIndex;
        }

        // NO CHECKS: We expect this data loaded from storage to be correct.
        // NO substrForceMemCopy - we expect THE CALLER to do that on the extracted parts, so
        // doing it here too would be wasted effort (RAM)
        return mapData.substr(LINE_LENGTH * newIndex, LINE_LENGTH);
    }

    return serializeWithType('VersionMap ' + idHash, getNthLineSerializedCb);
}

/**
 * @static
 * @async
 * @param {SHA256IdHash} idHash - The filename of the map to be loaded, which is the ID hash of a
 * versioned object
 * @param {number} [index=-1] - The zero-based integer index (0, 1,...) in the version map from
 * which the object hash should be returned. If the index is *negative* the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, or -2 for the last but one, etc. If no index is given the default is -1 for the latest
 * version.
 * @returns {Promise<SHA256Hash>} Returns a promise resolving with the SHA-256 object hash stored
 * for the given index
 */
export async function getNthVersionMapHash<T extends OneVersionedObjectTypes>(
    idHash: SHA256IdHash<T>,
    index: number = -1
): Promise<SHA256Hash<T>> {
    // timestamp,Plan-hash,object-hash\n
    const entry = await getNthLineSerialized(idHash, index);

    // The object hash starts at position TIMESTAMP_LENGTH + 1 + 64 + 1
    return ensureHash(substrForceMemCopy(entry, TIMESTAMP_LENGTH + 66, 64));
}

/**
 * @static
 * @async
 * @param {SHA256IdHash} idHash - The filename of the map to be loaded, which is the ID hash of a
 * versioned object
 * @param {number} [index=-1] - The zero-based integer index (0, 1,...) in the version map from
 * which the object hash should be returned. If the index is *negative* the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, or -2 for the last but one, etc. If no index is given the default is -1 for the latest
 * version.
 * @returns {Promise<VersionMapEntry>} Returns a VersionMapEntry object
 */
export async function getNthVersionMapEntry<T extends OneVersionedObjectTypes>(
    idHash: SHA256IdHash<T>,
    index: number = -1
): Promise<VersionMapEntry<T>> {
    // timestamp,Plan-hash,object-hash\n
    const entry = await getNthLineSerialized(idHash, index);

    return {
        timestamp: +entry.substr(0, TIMESTAMP_LENGTH),
        planHash: ensureHash(substrForceMemCopy(entry, TIMESTAMP_LENGTH + 1, 64)),
        hash: ensureHash(substrForceMemCopy(entry, TIMESTAMP_LENGTH + 66, 64))
    };
}

/**
 * Reads the version map with the given ID hash
 * @static
 * @async
 * @param {SHA256IdHash} idHash - The filename of the map to be loaded, which is the ID hash of a
 * versioned object
 * @returns {Promise<VersionMapEntry[]>} Returns a promise resolving with an array
 * of {@link VersionMapEntry} objects
 */
export function getAllVersionMapEntries<T extends OneVersionedObjectTypes>(
    idHash: SHA256IdHash<T>
): Promise<Array<VersionMapEntry<T>>> {
    async function getEntries(): Promise<Array<VersionMapEntry<T>>> {
        const mapData = await readUTF8TextFile(idHash, 'version-maps');

        return mapData
            .slice(0, -1) // Remove the final newline character
            .split('\n')
            .map(entry => ({
                timestamp: +entry.substr(0, TIMESTAMP_LENGTH),
                planHash: ensureHash(substrForceMemCopy(entry, TIMESTAMP_LENGTH + 1, 64)),
                hash: ensureHash(substrForceMemCopy(entry, TIMESTAMP_LENGTH + 66, 64))
            }));
    }

    return serializeWithType('VersionMap ' + idHash, getEntries);
}
