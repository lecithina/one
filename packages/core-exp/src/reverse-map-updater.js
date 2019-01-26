// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * **This module provides functions to other ONE core modules. It should not be used by
 * applications.**
 *
 * Reverse maps are CSV files: from-hash => to-ID-hash/to-hash maps of SHA-256 hashes. Entries are
 * separated by newlines '\n' (Unix style, not \r\n Windows style) and key and value are
 * separated by ','. Reverse links to versioned objects in the 2nd position include the ID hash
 * of the reverse-linked object (the one in 3rd place), reverse links to unversioned objects have no
 * value in the 2nd position.
 *
 * ReverseMaps are unordered and have no duplicates (they would be redundant).
 *
 * This is an example for how a ReverseMap looks like (64 character long hashes abridged
 * and in reality without any newlines or spaces), the first two entries point to versioned
 * objects, the third one to an unversioned object:
 *
 * ```
 * d66c19e188b919a....,661e8515225d427....,401320556e19c4....
 * f1c9d7ac0738a8d....,c1b2a79e188b919....,582768952ae09f....
 * f1c9d7ac0738a8d....,,76c3dcb3d114dc....
 * ```
 *
 * The naming of reverse maps is handled by the module that calls them, but our convention is to
 * use an extra storage space just for them, and use a schema of `${hash}.H.to.${type}` for
 * reverse maps for unversioned objects, and `${ID-hash}.I.to.${type}` for reverse maps for
 * versioned objects.
 *
 * The `hash` can be an ID hash or a hash, depending on if the reverse map is for a versioned or
 * for an unversioned object. The `type` is the type of object referencing the object the map is
 * for. For example, if an Email references a Person object the reverse map of the Person object
 * will be stored under `${ID-hash-of-Person}.H.to.Email`, since Person is a versioned object.
 *
 * The first column "from" hash is the same one for all entries in reverse maps for unversioned
 * objects (since there is only one version - one hash). In reverse maps for versioned objects
 * the from-hash can be any hash of an object that is a version of the ID object identified by
 * the ID hash.
 *
 * Also see module map-query.
 * @private
 * @module
 */

import type {ObjectCreationStatus} from './storage.js';

/**
 * A hash and an ID hash. The hash is the concrete object containing the reference linking to
 * the object the reverse map containing this entry belongs to. The second value is undefined if
 * that first hash is of an unversioned object, but if it is of a versioned object it is the ID
 * hash of that object.
 * @global
 * @typedef {Object} ReverseMapEntry
 * @property {SHA256Hash} fromHash
 * @property {SHA256Hash} toHash
 * @property {SHA256Hash} [toIdHash] - Optional: Exists if the link is for a versioned object
 */
export type ReverseMapEntry = {|
    fromHash: SHA256Hash,
    toHash: SHA256Hash,
    toIdHash?: SHA256Hash
|};

import {
    appendUTF8SystemMapFile,
    readUTF8TextFile,
    writeUTF8SystemMapFile
} from './system/storage-base.js';
import {CREATION_STATUS} from './storage-base-common.js';
import {serializeWithType} from './util/promise.js';

/**
 * @private
 * @param {string} mapName - The filename of the reverse map
 * @param {SHA256Hash} fromHash - **From** the target of a reference (hash, or an ID hash if the
 * object is a versioned object and the reference pointing to it is an ID reference)
 * @param {(SHA256Hash|SHA256Hash[])} toHash - **To** the object that contains the reference
 * @param {(SHA256Hash|'')} [toIdHash=''] - If the referencing object is versioned we get its ID
 * hash too, and it will also be written to the reverse map. This hash represents the version map,
 * which is useful to check if this reference comes from the most current version of the object.
 * This in turn is needed for access checks, for example, where the versioned object types
 * Access and Group determine access, but only there most current version should be used.
 * @returns {Promise<ObjectCreationStatus>}
 */
async function serializedAppendEntry (
    mapName: string,
    fromHash: SHA256Hash,
    toHash: SHA256Hash,
    toIdHash?: SHA256Hash | '' = ''
): Promise<ObjectCreationStatus> {
    const newEntry: string = fromHash + ',' + toIdHash + ',' + toHash + '\n';

    let mapContents: string = '';

    try {
        mapContents = await readUTF8TextFile(mapName, 'reverse-maps');
    } catch (err) {
        if (err.name !== 'FileNotFoundError') {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    // DUPLICATES ARE UNNECESSARY
    if (mapContents.includes(newEntry)) {
        return CREATION_STATUS.EXISTS;
    }

    // We can ignore the result of the write operation: The status returned will always be
    // "NEW" and the name is fixed anyway.
    try {
        await appendUTF8SystemMapFile(newEntry, mapName, 'reverse-maps');
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    return CREATION_STATUS.NEW;
}

/**
 * Note: There are no duplicate entries. Every entry needs to exist only once.
 * @static
 * @async
 * @param {string} mapName - The filename of the reverse map to append to. It is based on an ID
 * hash if the map is for a versioned object, the concrete hash if it is for an unversioned object.
 * @param {SHA256Hash} fromHash - **From** the target of a reference (a hash, or an ID hash if the
 * object is a versioned object and the reference pointing to it is an ID reference)
 * @param {SHA256Hash} toHash - **To** the object that contains the reference
 * @param {SHA256Hash} [toIdHash] - If the referencing object is versioned we get its ID hash
 * too, and it will also be written to the reverse map. This hash represents the version map,
 * which is useful to check if this reference comes from the most current version of the object.
 * This in turn is needed for access checks, for example, where the versioned object types
 * Access and Group determine access, but only there most current version should be used.
 * @returns {Promise<ObjectCreationStatus>} The returned status is
 * CREATION_STATUS.NEW when there was a write and CREATION_STATUS.EXISTS when there was no
 * write (the key/value pair to be added is already present in the map).
 */
export function createReverseMapOrAppendEntry (
    mapName: string,
    fromHash: SHA256Hash,
    toHash: SHA256Hash,
    toIdHash?: SHA256Hash
): Promise<ObjectCreationStatus> {
    if (fromHash === undefined || toHash === undefined) {
        throw new TypeError(
            `Missing required parameters, fromHash: ${fromHash}, toHash: ${toHash}`
        );
    }

    return serializeWithType(
        // It is sufficient to serialize only this operation, interference with versioned-object
        // creation or retrieval does not matter. So we only guard against "lost writes": If
        // there were two createReverseMapOrAppendEntry() calls one might load the file, then the
        // other, then one writes the new file, then the other. We can also limit serialization
        // to operations on one and the same map file.
        'Storage.write ReverseMap ' + mapName,
        async (): Promise<ObjectCreationStatus> => {
            try {
                return await serializedAppendEntry(mapName, fromHash, toHash, toIdHash);
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }
        }
    );
}

/**
 * Keys ("from" hashes) are ignored to find (and remove) *all* entries pointing to the given
 * "to" hash.
 * @private
 * @param {string} mapName - The filename of the version map
 * @param {SHA256Hash} toHash - **To** the object that contains the reference
 * @returns {Promise<boolean>}
 */
async function serializedRemoveEntry (
    mapName: string,
    toHash: SHA256Hash
): Promise<boolean> {
    let mapContents: string;

    try {
        mapContents = await readUTF8TextFile(mapName, 'reverse-maps');
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    const newMapContents: string = mapContents.replace(
        // Match any SHA-256 hash + ',' separator plus optional ID hash plus the given "to" hash,
        // plus line separator \n "global" flag: If there is more than one entry it means the
        // same (versioned) object has "Reference" objects pointing to different versions of the
        // same ID object. Probably exceedingly rare but certainly not impossible.
        new RegExp('[0-9a-f]{64},[0-9a-f]{64}?,' + toHash + '\n', 'g'),
        // remove the match(es)
        ''
    );

    if (mapContents.length !== newMapContents.length) {
        try {
            await writeUTF8SystemMapFile(newMapContents, mapName, 'reverse-maps');
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        return true;
    }

    return false;
}

/**
 * FOR PLAN ROLLBACK
 *
 * Remove all entries in the given map pointing to the given hash.
 *
 * When a versioned object is removed all entries in ReverseMaps pointing to it must be removed.
 * It is the "value" part of the ReverseMap, the hash back to the referencing object, that we
 * look for. The key does not matter, entries for _any_ key should be removed if they point to
 * the object that is about to be removed.
 * @static
 * @async
 * @param {string} mapName - The filename of the (system) map to append to
 * @param {SHA256Hash} toHash
 * @returns {Promise<boolean>} A promise that resolves with `true` if the given entry was
 * removed and with `false` if it could not be found and therefore not be removed.
 */
export function removeReverseMapEntry (mapName: string, toHash: SHA256Hash): Promise<boolean> {
    if (mapName === undefined || toHash === undefined) {
        throw new TypeError(
            `Missing required parameters, mapName: ${mapName}, toHash: ${toHash}`
        );
    }

    return serializeWithType(
        // It is sufficient to serialize only this operation, interference with versioned-object
        // creation or retrieval does not matter. So we only guard against "lost writes": If
        // there were two createReverseMapOrAppendEntry() calls one might load the file, then the
        // other, then one writes the new file, then the other. We can also limit serialization to
        // operations on one and the same map file.
        'Storage.write ReverseMap ' + mapName,
        async (): Promise<boolean> => {
            try {
                // The "await" enables the try/catch for this promise.
                return await serializedRemoveEntry(mapName, toHash);
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }
        }
    );
}
