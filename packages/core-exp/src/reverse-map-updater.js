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
 * The first entry of ID hash,type-string (above "Email") is used when creating the hash of the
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
 * A pair of hashes in an array structure `[SHA256Hash, SHA256Hash]`
 * The first one is the concrete hash of an object containing the reference linking to the
 * object the reverse map containing this entry belongs to. The second value is undefined if
 * that first hash is of an unversioned object, but if it is of a versioned object it is the
 * ID hash of that object.
 * @global
 * @typedef {Array.<SHA256Hash>} ReverseMapValue
 */
export type ReverseMapValue = [SHA256Hash, ?SHA256Hash];

/**
 * For functions that use a reverse-map cache, for example storage-access and its "Person =>
 * Grant" cache which caches the hashes of all Grant objects referencing a concrete (non-ID)
 * Person object.
 * @global
 * @typedef {Function} ReverseMapUpdateFn
 * @param {SHA256Hash} newKey The key that was added
 * @param {Array.<SHA256Hash>} newValue The pair of [hash, idHash] that was added
 * @returns {(undefined|Promise.<undefined>)} A possible return value is ignored
 */
export type ReverseMapUpdateFn = (
    // e.g. Person hash belonging to to same (virtual) general Person-ID object
    newKey: SHA256Hash,
    // e.g unversioned Grant hash referencing the given (concrete) Person hash
    newValue: ReverseMapValue
) => void | Promise<void>;

const StorageBase = require('./system/storage-base.js');
const StorageBaseCommon = require('./storage-base-common.js');
const PromiseHelpers = require('./promise-helpers.js');

/**
 * For functions that use a reverse-map cache, for example storage-access and its "Person =>
 * Grant" cache which caches the hashes of all Grant objects referencing a concrete (non-ID)
 * Person object.
 *
 * Key: A reverse-map name. When something is written to this exact map, call the update function.
 * Value: A function that receives the new key and value.
 *
 * @private
 * @type {Map.<string, function(newKey, newValue): undefined>}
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
 * @param {SHA256Hash} [toIdHash] If the referencing object is versioned we get its ID hash
 * too, and it will also be written to the reverse map. This hash represents the version map,
 * which is useful to check if this reference comes from the most current version of the object.
 * This in turn is needed for access checks, for example, where the versioned object types
 * Access and Group determine access, but only there most current version should be used.
 * @returns {Promise.<ObjectCreationStatus>}
 */
const serializedAppendEntry = async function (
    mapName: string,
    fromHash: SHA256Hash,
    toHash: SHA256Hash,
    toIdHash?: SHA256Hash
): Promise<ObjectCreationStatus> {
    const newEntry: string = fromHash + ',' + (toIdHash || '') + ',' + toHash + '\n';

    let mapContents: string = '';

    try {
        mapContents = await StorageBase.readUTF8TextFile(mapName, 'reverse-maps');
    } catch (err) {
        if (err.name !== 'FileNotFoundError') {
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
        await StorageBase.appendUTF8SystemMapFile(newEntry, mapName, 'reverse-maps');
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // Intermediate step before returning the result: If the map we just updated is being
    // cached run a custom cache update function given to us by the code that did the
    // caching somewhere. The cache update below will be skipped automatically because there
    // will not be an entry for a brand new map.
    const cacheUpdateFn: ?ReverseMapUpdateFn = reverseMapCacheUpdates.get(mapName);

    if (typeof cacheUpdateFn === 'function') {
        await cacheUpdateFn(fromHash, [toHash, toIdHash]);
    }

    return StorageBaseCommon.CREATION_STATUS.NEW;
};

/**
 * Note: No duplicates: Every fromHash,toHash pair needs to exist only once.
 * @param {string} mapName The filename of the (system) map to append to
 * @param {SHA256Hash} fromHash New map entry: key
 * @param {SHA256Hash} toHash New map entry: value
 * @param {SHA256Hash} [toIdHash] If the referencing object is versioned we get its ID hash
 * too, and it will also be written to the reverse map. This hash represents the version map,
 * which is useful to check if this reference comes from the most current version of the object.
 * This in turn is needed for access checks, for example, where the versioned object types
 * Access and Group determine access, but only there most current version should be used.
 * @returns {Promise.<ObjectCreationStatus>} The returned status is
 * CREATION_STATUS.NEW when there was a write and CREATION_STATUS.EXISTS when there was no
 * write (all key/value pairs to be added were already present in the map).
 */
module.exports.createMapOrAppendEntry = function (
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

    return PromiseHelpers.serializeWithType(
        // It is sufficient to serialize only this operation, interference with versioned-object
        // creation or retrieval does not matter. So we only guard against "lost writes": If
        // there were two createMapOrAppendEntry() calls one might load the file, then the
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
        mapContents = await StorageBase.readUTF8TextFile(mapName, 'reverse-maps');
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    const newMapContents: string = mapContents.replace(
        // Match any SHA 256 hash + ',' separator plus optional ID hash plus the given "to" hash,
        // plus line separator \n "global" flag: If there is more than one entry it means the
        // same (versioned) object has "Reference" objects pointing to different versions of the
        // same ID object. Probably exceedingly rare but certainly not impossible.
        new RegExp('[0-9a-f]{64},[0-9a-f]{64}?,' + toHash + '\n', 'g'),
        // remove the match(es)
        ''
    );

    if (mapContents.length !== newMapContents.length) {
        try {
            await StorageBase.writeUTF8SystemMapFile(newMapContents, mapName, 'reverse-maps');
        } catch (err) {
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
                err.stack += (new Error()).stack;
                throw err;
            }
        }
    );
};
