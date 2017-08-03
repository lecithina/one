// @flow
'use strict';

/**
 * <b>This module provides functions to other ONE core modules. It should not be used by
 * applications.</b>
 *
 * VersionMaps are key/value maps of SHA 256 hashes. Entries are separated by ';' and key and
 * value are separated by ','.
 *
 * VersionMaps are stored under the ID hash of the object whose versions they describe.
 *
 * VersionMaps are ordered if the versions are in time (the very last entry always points to the
 * one and only current version)* , it can be considered unordered if the versions are in space
 * (all versions are current).
 *
 * VersionMaps can have duplicates if the same Plan creates the same object depending on the
 * version map policy parameter given to us through the Plan's options.
 *
 * This is an example for how a VersionMap looks like (64 character long hashes abridged
 * and in reality without any newlines or spaces):
 *
 * ```
 * <span itemscope itemtype="http:* gecko.io/VersionMap">
 * d66c19e188b919a....e568952ae091af,661e8515225d427....401320556e19c4;
 * f1c9d7ac0738a8d....76c3dcb3d114dc,c1b2a79e188b919....582768952ae09f
 * ```
 *
 * The keys always are hashes of Plans and the values always are objects representing a version
 * of the same ID object. When a versioned object is created through a Plan a new entry
 * Plan-hash,object-hash is made. Whether subsequent invocations of the same Plan (which
 * includes the function arguments) creating the same object adds another entry to the version map
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 * @see {@link module:map-query|map-query}
 */

import type {SHA256Hash} from './object-recipes';
import type {VersionedObjectCreationStatus, VersionUpdatePolicyValues} from './storage';

const StorageBase = require('./system/storage-base.js');
const StorageRawFiles = require('./system/storage-raw-files.js');
const StorageBaseCommon = require('./storage-base-common.js');
const PromiseHelpers = require('./promise-helpers.js');

/**
 * Caching this imported property saves approximately half a femtosecond each time this property is
 * accessed /s
 * @private
 * @see {@link module:storage-base-common.VERSION_UPDATES}
 * @type {VersionUpdatesEnum}
 */
const VERSION_UPDATES = StorageBaseCommon.VERSION_UPDATES;

/**
 * @private
 * @param {SHA256Hash} mapHash
 * @param {SHA256Hash} planHash
 * @param {SHA256Hash} objectHash
 * @param {VersionUpdatePolicyValues} versionMapUpdatePolicy
 * @returns {Promise.<VersionedObjectCreationStatus>}
 */
const appendEntry = async function (
    mapHash: SHA256Hash,
    planHash: SHA256Hash,
    objectHash: SHA256Hash,
    versionMapUpdatePolicy: VersionUpdatePolicyValues
): Promise<VersionedObjectCreationStatus> {
    // If we get here and VERSION_UPDATES.NONE is the policy we know that the object already
    // existed when it was attempted to be written, and therefore there is at least the entry of
    // its first creation in the map because when the object is new the policy is set to
    // "ALWAYS" in `storeVersionedObject` no matter what policy the Plan had for the object.
    // Therefore we can safely return from here without even looking at the version map.
    if (versionMapUpdatePolicy === VERSION_UPDATES.NONE) {
        // EXISTS means nothing was written
        return StorageBaseCommon.CREATION_STATUS.EXISTS;
    }

    // IMPORTANT: The ';' marking the end of an entry is only added with another entry. This way
    // there is no ';' at the very last position. This is important because when reading the
    // data we use data.split(';'), and if we had a ';' at the very end we would get an empty
    // string as the last array element after slitting. So now we always have one ';' less than
    // entries!
    const newEntry: string = ';' + planHash + ',' + objectHash;

    // The FAST path and early exit - no reading of the map file plus we append instead of
    // writing the whole file
    if (
        StorageBase.appendUTF8TextFile !== undefined &&
        // Our default fallback policy or a new object (or explicitly set PLan policy)
        versionMapUpdatePolicy === VERSION_UPDATES.ALWAYS
    ) {
        try {
            await StorageBase.appendUTF8TextFile(newEntry, mapHash);
        } catch (err) {
            // A method to get a full stack trace from async. function calls
            err.stack += (new Error()).stack;
            throw err;
        }

        return StorageBaseCommon.CREATION_STATUS.APPENDED;
    }

    let mapData: string;

    try {
        mapData = await StorageBase.readUTF8TextFile(mapHash);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    // Note: Duplicate keys (Plan hashes) are okay! Even duplicate key/value entries.

    switch (versionMapUpdatePolicy) {

        case VERSION_UPDATES.NONE_IF_LATEST:
            // Which Plan created it does not matter, we only make sure this object(-hash) is the
            // last entry ("current version" for versions in time, not space).
            if (mapData.endsWith(objectHash)) {
                return StorageBaseCommon.CREATION_STATUS.EXISTS;
            }

            break;

        case VERSION_UPDATES.NONE_IF_CREATED_BY_PLAN:
            // Check if this entire map entry Plan-hash plus object-hash already exists somewhere in
            // the map. The position does not matter, only that there is an entry about this PLan
            // creating this object (the same object could be created by different Plans).
            if (mapData.includes(newEntry)) {
                return StorageBaseCommon.CREATION_STATUS.EXISTS;
            }

            break;

        case VERSION_UPDATES.NONE_IF_LATEST_AND_CREATED_BY_PLAN:
            // Combination of the two options above
            if (mapData.includes(planHash) && mapData.endsWith(objectHash)) {
                return StorageBaseCommon.CREATION_STATUS.EXISTS;
            }

            break;

    }

    // We can ignore the result: The status returned will always be "NEW" and the hash is fixed.
    // Store with the original hash as name: Map object file names are derived from a fixed
    // object and not from their changing contents.
    try {
        if (StorageBase.appendUTF8TextFile === undefined) {
            await StorageRawFiles.storeUTF8Clob(mapData + newEntry, mapHash);
        } else {
            await StorageBase.appendUTF8TextFile(newEntry, mapHash);
        }
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    return StorageBaseCommon.CREATION_STATUS.APPENDED;
};

/**
 * This is a method to append to internal version maps.
 *
 * @param {SHA256Hash} mapHash The file name of the (system) map to append to.
 * @param {SHA256Hash} planHash A key already converted to a string.
 * @param {SHA256Hash} objectHash A value already converted to a string.
 * @param {VersionUpdatePolicyValues} [versionMapUpdatePolicy=VERSION_UPDATES.ALWAYS]
 * @returns {Promise.<VersionedObjectCreationStatus>} The returned status is
 * CREATION_STATUS.APPENDED when there was a write and CREATION_STATUS.EXISTS when there was no
 * write (all key/value pairs to be added were already present in the map).
 */
module.exports.createMapOrAppendEntry = function (
    mapHash: SHA256Hash,
    planHash: SHA256Hash,
    objectHash: SHA256Hash,
    versionMapUpdatePolicy?: VersionUpdatePolicyValues = VERSION_UPDATES.ALWAYS
): Promise<VersionedObjectCreationStatus> {
    if (mapHash === undefined || planHash === undefined || objectHash === undefined) {
        throw new TypeError(
            'Missing required parameters, ' +
            `mapHash: ${mapHash}, planHash: ${planHash}, objectHash: ${objectHash}`
        );
    }

    return PromiseHelpers.serializeWithType(
        // It is sufficient to serialize only this operation, interference with versioned-object
        // creation or retrieval does not matter. So we only guard against "lost writes": If
        // there were two createMapOrAppendEntry() calls one might load the file, then the other,
        // then one writes the new file, then the other. We can also limit serialization to
        // operations on one and the same map file.
        'Storage.write ' + mapHash,
        async (): Promise<VersionedObjectCreationStatus> => {
            try {
                // The silly-looking "await" enables the try/catch for the promise
                return await appendEntry(mapHash, planHash, objectHash, versionMapUpdatePolicy);
            } catch (err) {
                if (err.name === 'FileNotFoundError') {
                    try {
                        // Create new version map, returns a status of CREATION_STATUS.NEW
                        return await StorageBase.writeUTF8TextFile(
                            // Without </span> tag so that we can append values easily
                            '<span itemscope itemtype="http://gecko.io/VersionMap">' +
                            planHash + ',' + objectHash,
                            mapHash,
                            {force: true}
                        );
                    } catch (err) {
                        // A method to get a full stack trace from async. function calls
                        err.stack += (new Error()).stack;
                        throw err;
                    }
                } else {
                    // A method to get a full stack trace from async. function calls
                    err.stack += (new Error()).stack;
                    throw err;
                }
            }
        }
    );
};

/**
 * @private
 * @param {SHA256Hash} mapHash
 * @param {SHA256Hash} planHash
 * @param {SHA256Hash} objectHash
 * @returns {Promise.<boolean>}
 */
const serializedRemoveEntry = async function (
    mapHash: SHA256Hash,
    planHash: SHA256Hash,
    objectHash: SHA256Hash
): Promise<boolean> {
    let mapData: string;

    try {
        mapData = await StorageBase.readUTF8TextFile(mapHash);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    const newMapData: string = mapData.replace(
        // Match the given Plan hash + ',' separator plus the given object hash, plus entry
        // separator ';' which is missing if the entry is the very last one.
        // "global" flag: Duplicates are possible depending on the version map strategy option
        // of the Plan.
        new RegExp(planHash + ',' + objectHash + ';?', 'g'),
        // remove the match(es)
        ''
    );

    if (mapData.length !== newMapData.length) {
        try {
            await StorageRawFiles.storeUTF8Clob(newMapData);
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
 * @param {SHA256Hash} mapHash
 * @param {SHA256Hash} planHash A key already converted to a string.
 * @param {SHA256Hash} objectHash A value already converted to a string.
 * @returns {Promise.<boolean>} A promise that resolves with `true` if the given entry was
 * removed and with `false` if it could not be found and therefore not be removed.
 */
module.exports.removeEntry = function (
    mapHash: SHA256Hash,
    planHash: SHA256Hash,
    objectHash: SHA256Hash
): Promise<boolean> {
    if (mapHash === undefined || planHash === undefined || objectHash === undefined) {
        throw new TypeError(
            `Missing required parameters, mapHash: ${mapHash}, planHash: ${planHash}, objectHash: ${objectHash}`
        );
    }

    return PromiseHelpers.serializeWithType(
        // It is sufficient to serialize only this operation, interference with versioned-object
        // creation or retrieval does not matter. So we only guard against "lost writes": If
        // there were two createMapOrAppendEntry() calls one might load the file, then the other,
        // then one writes the new file, then the other. We can also limit serialization to
        // operations on one and the same map file.
        'Storage.write ' + mapHash,
        async (): Promise<boolean> => {
            try {
                // The silly-looking "await" enables the try/catch for the promise
                return await serializedRemoveEntry(mapHash, planHash, objectHash);
            } catch (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                throw err;
            }
        }
    );
};
