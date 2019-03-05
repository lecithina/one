// @flow
'use strict';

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

import type {VersionMapEntry} from './storage.js';

import {ensureHash} from './util/type-checks.js';
import {readUTF8TextFile} from './system/storage-base.js';
import {serializeWithType} from './util/promise.js';

/**
 * Each entry is "timestamp,hash,hash\n" where the timestamp is a fixed-length 16 characters
 * and each SHA-256 hash is 64 (hexadecimal) characters long.
 * Total: 16 + 1 + 64 + 1 + 64 + 1 = 147 characters per entry
 * @private
 * @type {148}
 */
const LINE_LENGTH = 147;

/**
 * @private
 * @param {SHA256Hash} idHash - The filename of the map to be loaded, which is the ID hash of a
 * versioned object
 * @param {number} [index=-1] - The zero-based integer index (0, 1,...) in the version map from
 * which the object hash should be returned. If the index is *negative* the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, or -2 for the last but one, etc. If no index is given the default is -1 for the latest
 * version.
 * @returns {Promise<string>} Returns a promise resolving with the n-th entry (line) in the version
 * map. THERE ARE NO SANITY CHECKS: We expect this data loaded from storage to be correct.
 */
async function getNthLine (
    idHash: SHA256Hash,
    index?: number = -1
): Promise<string> {
    // Our policy: Keep the function parameter immutable
    let newIndex: number = index;

    let mapData: string;

    try {
        mapData = await readUTF8TextFile(idHash, 'version-maps');
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    const total: number = mapData.length / LINE_LENGTH;

    if (newIndex > total - 1 || newIndex < -total) {
        throw new Error(
            `Index ${newIndex} is too ${newIndex < 0 ? 'small' : 'large'}, nr. of entries ${total}`
        );
    }

    if (newIndex < 0) {
        // Note that this is a subtraction :-)
        newIndex = total + newIndex;
    }

    // NO CHECKS: We expect this data loaded from storage to be correct.
    return mapData.substr((LINE_LENGTH * newIndex), LINE_LENGTH);
}

/**
 * @private
 * @param {SHA256Hash} idHash - The filename of the map to be loaded, which is the ID hash of a
 * versioned object
 * @param {number} [index=-1] - The zero-based integer index (0, 1,...) in the version map from
 * which the object hash should be returned. If the index is *negative* the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, or -2 for the last but one, etc. If no index is given the default is -1 for the latest
 * version.
 * @returns {Promise<string>} Returns a promise resolving with the n-th entry (line) in the version
 * map. THERE ARE NO SANITY CHECKS: We expect this data loaded from storage to be correct.
 */
function getNthLineSerialized (
    idHash: SHA256Hash,
    index?: number = -1
): Promise<string> {
    return serializeWithType(
        'Storage.write VersionMap ' + idHash,
        async (): Promise<string> => {
            try {
                return await getNthLine(idHash, index);
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }
        }
    );
}

/**
 * @static
 * @async
 * @param {SHA256Hash} idHash - The filename of the map to be loaded, which is the ID hash of a
 * versioned object
 * @param {number} [index=-1] - The zero-based integer index (0, 1,...) in the version map from
 * which the object hash should be returned. If the index is *negative* the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, or -2 for the last but one, etc. If no index is given the default is -1 for the latest
 * version.
 * @returns {Promise<SHA256Hash>} Returns a promise resolving with the SHA-256 object hash stored
 * for the given index
 */
async function getNthVersionMapHash (
    idHash: SHA256Hash,
    index?: number = -1
): Promise<SHA256Hash> {
    // timestamp,Plan-hash,object-hash\n
    const entry: string = await getNthLineSerialized(idHash, index);

    // The object hash starts at position 16 + 1 + 64 + 1
    return ensureHash(entry.substr(82, 64));
}

/**
 * @static
 * @async
 * @param {SHA256Hash} idHash - The filename of the map to be loaded, which is the ID hash of a
 * versioned object
 * @param {number} [index=-1] - The zero-based integer index (0, 1,...) in the version map from
 * which the object hash should be returned. If the index is *negative* the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, or -2 for the last but one, etc. If no index is given the default is -1 for the latest
 * version.
 * @returns {Promise<VersionMapEntry>} Returns a VersionMapEntry object
 */
async function getNthVersionMapEntry (
    idHash: SHA256Hash,
    index?: number = -1
): Promise<VersionMapEntry> {
    // timestamp,Plan-hash,object-hash\n
    const entry: string = await getNthLineSerialized(idHash, index);

    return {
        timestamp: +entry.substr(0, 16),
        planHash: ensureHash(entry.substr(17, 64)),
        hash: ensureHash(entry.substr(82, 64))
    };
}

/**
 * Reads the version map with the given ID hash
 * @private
 * @param {SHA256Hash} idHash - The filename of the map to be loaded, which is the ID hash of a
 * versioned object
 * @returns {Promise<Array<VersionMapEntry>>} Returns a promise resolving with an array
 * of {@link VersionMapEntry} objects
 */
async function getAllEntriesFn (
    idHash: SHA256Hash
): Promise<Array<VersionMapEntry>> {
    let mapData: string;

    try {
        mapData = await readUTF8TextFile(idHash, 'version-maps');
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // At the end we need to  "convince" Flow to accept our unproven ASSUMPTION that the line
    // splits into two SHA-256 hashes
    return mapData
    .slice(0, -1)  // Remove the final newline character
    .split('\n')
    .map((line: string) => line.split(','))  // Exactly three items per line
    .map(([timestamp, planHash, hash]): VersionMapEntry => ({
        timestamp: +timestamp,
        planHash: ensureHash(planHash),
        hash: ensureHash(hash)
    }));  // timestamp: number
}

/**
 * Reads the version map with the given ID hash
 * @static
 * @async
 * @param {SHA256Hash} idHash - The filename of the map to be loaded, which is the ID hash of a
 * versioned object
 * @returns {Promise<Array<VersionMapEntry>>} Returns a promise resolving with an array
 * of {@link VersionMapEntry} objects
 */
function getAllVersionMapEntries (
    idHash: SHA256Hash
): Promise<Array<VersionMapEntry>> {
    return serializeWithType(
        'Storage.write VersionMap ' + idHash,
        async (): Promise<Array<VersionMapEntry>> => {
            try {
                return await getAllEntriesFn(idHash);
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }
        }
    );
}

export {
    getNthVersionMapHash,
    getNthVersionMapEntry,
    getAllVersionMapEntries
};
