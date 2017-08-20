// @flow
'use strict';

/**
 * <b>This module provides functions to other ONE core modules. It should not be used by
 * applications.</b>
 *
 * Reverse maps are CSV files: Key/value maps of SHA 256 hashes. Entries are separated by newlines
 * '\n' (Unix style, not \r\n Windows style) and key and value are separated by ','.
 *
 * ReverseMaps are unordered and have no duplicates (they would be redundant).
 *
 * This is an example for how a ReverseMap looks like (64 character long hashes abridged
 * and in reality without any newlines or spaces):
 *
 * ```
 * d66c19e188b919a....e568952ae091af,661e8515225d427....401320556e19c4
 * f1c9d7ac0738a8d....76c3dcb3d114dc,c1b2a79e188b919....582768952ae09f
 * ```
 *
 * The first entry of ID-hash,type-string (above "Email") is used when creating the hash of the
 * ReverseMap. The ID hash is the versioned object the map is for (since it is the ID hash: for
 * all versions of the meta-object), the type string is a ONE object type and says that the map
 * points back to objects of this type.
 *
 * The keys always are hashes of concrete versions of the ID hash and the values always point to
 * objects of the "type".
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 * @see {@link module:map-query|map-query}
 */

import type {SHA256Hash} from './object-recipes';
import type {ObjectCreationStatus} from './storage';

/**
 * For functions that use a reverse-map cache, for example storage-access and its "Person =>
 * Grant" cache which caches the hashes of all Grant objects referencing a concrete (non-ID)
 * Person object.
 *
 * Key: A reverse-map hash. When something is written to this exact map, call the update function.
 *
 * Value: A function that receives the referenced hash and the hash of the object referencing
 * it. The referenced hashes for one and the same reverse-map hash all belong to the same ID-object.
 * @global
 * @typedef {Function} ReverseMapUpdateFn
 * @param {SHA256Hash} hash A ONE ReverseMap object hash of a map whose contents is being
 * cached by some module. This is the hash the callback was registered for, sending it back as a
 * parameter makes it easier to use the exact same callback for different maps.
 * @param {SHA256Hash} newKey The key that was added to the Map object
 * @param {SHA256Hash} newValue The value that was added to the Map object
 * @returns {undefined} A possible return value is ignored
 */
export type ReverseMapUpdateFn = (
    // Filename of the reverse map
    name: string,
    // e.g. Person hash belonging to to same (virtual) general Person-ID object
    newKey: SHA256Hash,
    // e.g Grant hash referencing the given (concrete) Person hash
    newValue: SHA256Hash
) => void;

const StorageBase = require('./system/storage-base.js');
const StorageBaseCommon = require('./storage-base-common.js');
const PromiseHelpers = require('./promise-helpers.js');

/**
 * For functions that use a reverse-map cache, for example storage-access and its "Person =>
 * Grant" cache which caches the hashes of all Grant objects referencing a concrete (non-ID)
 * Person object.
 *
 * Key: A reverse-map name. When something is written to this exact map, call the update function.
 * Value: A function that receives the name of the map and the new key and value.
 *
 * @private
 * @type {Map.<string, function(string, newKey, newValue): undefined>}
 */
const reverseMapCacheUpdates: Map<string, ReverseMapUpdateFn> = new Map();

/**
 * This function is for other storage modules like storage-access.js to be able to access this
 * map object. They can register a callback function that is called whenever the given map
 * identified by its SHA-256 is updated (i.e. appended to).
 * @param {string} mapName The hash of a ONE Map object that should be updated
 * @param {ReverseMapUpdateFn} fn A callback function that
 * performs the update
 * @returns {undefined}
 */
module.exports.onReverseMapUpdate = function (mapName: string, fn: ReverseMapUpdateFn): void {
    // Note: DON'T put a "return" in front of this line - this would expose the Map object.
    reverseMapCacheUpdates.set(mapName, fn);
};

/**
 * @private
 * @param {string} mapName The filename of the version map
 * @param {SHA256Hash} fromHash
 * @param {(SHA256Hash|SHA256Hash[])} toHash
 * @returns {Promise.<ObjectCreationStatus>}
 */
const serializedAppendEntry = async function (
    mapName: string,
    fromHash: SHA256Hash,
    toHash: SHA256Hash
): Promise<ObjectCreationStatus> {
    // IMPORTANT: The ';' marking the end of an entry is only added with another entry. This way
    // there is no ';' at the very last position. This is important because when reading the
    // data we use data.split(';'), and if we had a ';' at the very end we would get an empty
    // string as the last array element after slitting. So now we always have one ';' less than
    // entries!
    // The new entry is created without the leading ';' entry separator for the duplicate check,
    // which would miss the very first entry if the semicolon was there.
    const newEntry: string = fromHash + ',' + toHash + '\n';

    let mapContents: string = '';

    try {
        mapContents = await StorageBase.readUTF8TextFile(mapName, 'ReverseMap');
    } catch (err) {
        if (err.name !== 'FileNotFoundError') {
            // A method to get a full stack trace from async. function calls
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    // DUPLICATES ARE UNNECESSARY
    if (mapContents.includes(newEntry)) {
        return StorageBaseCommon.CREATION_STATUS.EXISTS;
    }

    // We can ignore the result of the write operation: The status returned will always be
    // "NEW" and the hash is fixed. Store with the original hash as name: Map object file
    // names are derived from a fixed object and not from their changing microdata.
    try {
        await StorageBase.appendUTF8SystemMapFile(newEntry, mapName, 'ReverseMap');
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    // Intermediate step before returning the result: If the map we just updated is being
    // cached run a custom cache update function given to us by the code that did the
    // caching somewhere. The cache update below will be skipped automatically because there
    // will not be an entry for a brand new map.
    const cacheUpdateFn: ?ReverseMapUpdateFn = reverseMapCacheUpdates.get(mapName);

    if (typeof cacheUpdateFn === 'function') {
        cacheUpdateFn(mapName, fromHash, toHash);
    }

    return StorageBaseCommon.CREATION_STATUS.NEW;
};

/**
 * Note: No duplicates: Every fromHash,toHash pair needs to exist only once.
 * @param {string} mapName The filename of the (system) map to append to
 * @param {SHA256Hash} fromHash New map entry: key
 * @param {SHA256Hash} toHash New map entry: value
 * @returns {Promise.<ObjectCreationStatus>} The returned status is
 * CREATION_STATUS.NEW when there was a write and CREATION_STATUS.EXISTS when there was no
 * write (all key/value pairs to be added were already present in the map).
 */
module.exports.createMapOrAppendEntry = function (
    mapName: string,
    fromHash: SHA256Hash,
    toHash: SHA256Hash
): Promise<ObjectCreationStatus> {
    if (fromHash === undefined || toHash === undefined) {
        throw new TypeError(
            'Missing required parameters, ' +
            `fromHash: ${fromHash}, toHash: ${toHash}`
        );
    }

    return PromiseHelpers.serializeWithType(
        // It is sufficient to serialize only this operation, interference with versioned-object
        // creation or retrieval does not matter. So we only guard against "lost writes": If
        // there were two createMapOrAppendEntry() calls one might load the file, then the
        // other, then one writes the new file, then the other. We can also limit serialization
        // to operations on one and the same map file.
        'Storage.write ReverseMap ' + mapName,
        async (): Promise<ObjectCreationStatus> => {
            try {
                return await serializedAppendEntry(mapName, fromHash, toHash);
            } catch (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                throw err;
            }
        }
    );
};

/**
 * Keys ("from" hashes) are ignored to find (and remove) <i>all</i> entries pointing to the given
 * "to" hash.
 * @private
 * @param {string} mapName The filename of the version map
 * @param {(SHA256Hash|SHA256Hash[])} toHash
 * @returns {Promise.<boolean>}
 */
const serializedRemoveEntry = async function (
    mapName: string,
    toHash: SHA256Hash
): Promise<boolean> {
    let mapContents: string;

    try {
        mapContents = await StorageBase.readUTF8TextFile(mapName, 'ReverseMap');
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    const newMapContents: string = mapContents.replace(
        // Match any SHA 256 hash + ',' separator plus the given "to" hash, plus entry separator
        // ';' which is missing if the entry is the very last one.
        // "global" flag: If there is more than one entry it means the same (versioned) object has
        // "Reference" objects pointing to different versions of the same ID object. Probably
        // exceedingly rare but certainly not impossible.
        new RegExp('[0-9a-f]{64},' + toHash + '\n', 'g'),
        // remove the match(es)
        ''
    );

    if (mapContents.length !== newMapContents.length) {
        try {
            await StorageBase.writeUTF8SystemMapFile(newMapContents, mapName, 'ReverseMap');
        } catch (err) {
            // A method to get a full stack trace from async. function calls
            err.stack += (new Error()).stack;
            throw err;
        }

        return true;
    }

    return false;
};

/**
 * FOR PLAN ROLLBACK
 *
 * Remove all entries in the given map pointing to the given hash.
 *
 * When a versioned object is removed all entries in ReverseMaps pointing to it must be removed.
 * It is the "value" part of the ReverseMap, the hash back to the referencing object, that we
 * look for. The key does not matter, entries for _any_ key should be removed if they point to
 * the object that is about to be removed.
 *
 * @param {string} mapName The filename of the (system) map to append to
 * @param {SHA256Hash} toHash
 * @returns {Promise.<boolean>} A promise that resolves with `true` if the given entry was
 * removed and with `false` if it could not be found and therefore not be removed.
 */
module.exports.removeEntry = function (mapName: string, toHash: SHA256Hash): Promise<boolean> {
    if (mapName === undefined || toHash === undefined) {
        throw new TypeError(
            `Missing required parameters, mapName: ${mapName}, toHash: ${toHash}`
        );
    }

    return PromiseHelpers.serializeWithType(
        // It is sufficient to serialize only this operation, interference with versioned-object
        // creation or retrieval does not matter. So we only guard against "lost writes": If
        // there were two createMapOrAppendEntry() calls one might load the file, then the other,
        // then one writes the new file, then the other. We can also limit serialization to
        // operations on one and the same map file.
        'Storage.write ReverseMap ' + mapName,
        async (): Promise<boolean> => {
            try {
                // The silly-looking "await" enables the try/catch for this promise
                return await serializedRemoveEntry(mapName, toHash);
            } catch (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                throw err;
            }
        }
    );
};
