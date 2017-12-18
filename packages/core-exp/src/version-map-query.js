// @flow
'use strict';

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
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {SHA256Hash} from './object-recipes';

const StorageBase = require('./system/storage-base.js');

/**
 * @param {SHA256Hash} idHash The filename of the map to be loaded, which is the ID hash of a
 * versioned object
 * @param {number} [index=-1] The zero-based integer index (0, 1,...) in the version map from
 * which the object hash should be returned. If the index is <i>negative</i> the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, or -2 for the last but one, etc. If no index is given the default is -1 for the latest
 * version.
 * @returns {Promise.<SHA256Hash>} Returns the SHA-256 object hash stored for the given index
 */
module.exports.getNthObjHash = async function (
    idHash: SHA256Hash,
    index?: number = -1
): Promise<SHA256Hash> {
    // Our policy: Keep the function parameter immutable
    let newIndex: number = index;

    let mapData: string;

    try {
        mapData = await StorageBase.readUTF8TextFile(idHash, 'version-maps');
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // Each entry is "timestamp,hash,hash\n" where the timestamp is a fixed-length 16 characters
    // and each SHA-256 hash is 64 (hexadecimal) characters long.
    // Total: 16 + 1 + 64 + 1 + 64 + 1 = 147 characters per entry
    const LINE_LENGTH = 147;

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

    // Remove the final newline character, and after finding the entry by simple multiplication
    // skip the timestamp and the Plan hash and the ',' separating Plan and object hash
    // Total characters to skip: 16 + 1 + 64 + 1 = 82
    return mapData
    .slice(0, -1)
    .substr((LINE_LENGTH * newIndex) + 82, 64);
};

/**
 * Reads the version map with the given ID hash
 * @param {SHA256Hash} idHash The filename of the map to be loaded, which is the ID hash of a
 * versioned object
 * @returns {Promise.<Array.<Array.<(number|SHA256Hash)>>>} Returns an array of
 * [number,Plan-hash,object-hash]
 */
module.exports.allEntries = async function (
    idHash: SHA256Hash
): Promise<Array<[number, SHA256Hash, SHA256Hash]>> {
    let mapData: string;

    try {
        mapData = await StorageBase.readUTF8TextFile(idHash, 'version-maps');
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
    .map(([timestamp, planHash, objHash]) => [+timestamp, planHash, objHash]);  // timestamp: number
};

const allEntries = module.exports.allEntries;

/**
 * Reads the version map with the given ID hash
 * @param {SHA256Hash} idHash The filename of the map to be loaded, which is the ID hash of a
 * versioned object
 * @returns {Promise.<Array.<SHA256Hash>>} Returns an array of object hashes
 */
module.exports.allObjHashes = async function (
    idHash: SHA256Hash
): Promise<Array<SHA256Hash>> {
    const entries: Array<[number, SHA256Hash, SHA256Hash]> = await allEntries(idHash);

    return entries.map(
        ([timestamp, planHash, objHash]: [number, SHA256Hash, SHA256Hash]) => objHash
    );
};
