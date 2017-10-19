// @flow
'use strict';

/**
 * System-internal version maps for versioned objects are CSV files with LF (Unix style newline)
 * line endings and comma-separated pairs of Plan-hash, object-hash. The Plan hash shows which
 * Plan created the object whose hash is on the right side. All object hashes in a given version
 * map are versions of the same ID object.
 *
 * Since we only append to the file the latest version can be found at the very end, and the
 * order is a chronological log of version creation (timestamps can be found in the Plan object).
 *
 * Format:
 *
 * ```
 * planHash,objectHash
 * planHash,objectHash
 * planHash,objectHash
 * ...
 * ```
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
 * @param {number} index The zero-based integer index (0, 1,...) in the version map from which the
 * object hash should be returned. If the index is <i>negative</i> the count starts at the end
 * of the list of versions. For example, to get the latest entry you can use an index of -1, -2
 * for the last but one, etc.
 * @returns {Promise.<SHA256Hash>} Returns the SHA-256 object hash stored for the given index
 */
module.exports.getNthObjHash = async function (
    idHash: SHA256Hash,
    index: number
): Promise<SHA256Hash> {
    let mapData: string;

    try {
        mapData = await StorageBase.readUTF8TextFile(idHash, 'version-maps');
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // Each entry is "hash,hash\n" where each SHA-256 hash is 64 (hexadecimal) characters
    // Total: 64 + 1 + 64 + 1 = 130 characters per entry
    // Remove the final newline character, and after finding the entry by simple multiplication
    // skip the Plan hash and the ',' separating Plan and object hash (64 + 1 = 65 characters)

    const total: number = mapData.length / 130;

    if (index > total - 1 || index < -total) {
        throw new Error(
            `Index ${index} is too ${index < 0 ? 'small' : 'large'}, nr. of entries ${total}`
        );
    }

    if (index < 0) {
        // Note that this is a subtraction :-)
        index = total + index;
    }

    return mapData
    .slice(0, -1)
    .substr((130 * index) + 65, 64);
};

/**
 * Reads the version map with the given ID hash
 * @param {SHA256Hash} idHash The filename of the map to be loaded, which is the ID hash of a
 * versioned object
 * @returns {Promise.<Array.<Array.<SHA256Hash>>>} Returns an array of [Plan-hash,object-hash]
 */
module.exports.allEntries = async function (
    idHash: SHA256Hash
): Promise<Array<[SHA256Hash, SHA256Hash]>> {
    let mapData: string;

    try {
        mapData = await StorageBase.readUTF8TextFile(idHash, 'version-maps');
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // At the end we need to  "convince" Flow to accept our unproven ASSUMPTION that the line splits
    // into two SHA-256 hashes
    return mapData
    .slice(0, -1)  // remove the final newline character
    .split('\n')
    // The "any" type is used because we don't want to have to add code to check that the line
    // splits into two items exactly
    .map((line: string): [SHA256Hash, SHA256Hash] => (line.split(','): any));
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
    const entries: Array<[SHA256Hash, SHA256Hash]> = await allEntries(idHash);

    return entries.map(
        ([planHash, objHash]: [SHA256Hash, SHA256Hash]) => objHash
    );
};
