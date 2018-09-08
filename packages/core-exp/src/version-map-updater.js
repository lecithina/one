// @flow
'use strict';

/**
 * **This module provides functions to other ONE core modules. It should not be used by
 * applications.**
 *
 * VersionMaps are key/value maps of SHA-256 hashes. Entries are separated by ';' and key and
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

import type {
    FileCreationStatus,
    VersionedObjectCreation,
    VersionUpdatePolicyValues
} from './storage.js';
import type {Void} from './type-checks.js';
import type {OneVersionedObjectTypes} from './core-types.js';

/**
 * This is the type of the callback function when you subscribe to "new version map entry" events
 * using {@link module:version-map-updater|version-map-updater's} function
 * `subscribeToNewEntryEvents`.
 * @typedef {function(VersionedObjectCreation):?Promise.<undefined>}
 */
export type NewVersionMapEntryCb<T: OneVersionedObjectTypes> = (VersionedObjectCreation<T>) => Void<Promise<void>>;

/**
 * @typedef {undefined | Set.<SHA256Hash>}
 */
type SubscriptionsIdHashes = Set<SHA256Hash>;

const StorageBase = require('./system/storage-base.js');
const StorageBaseCommon = require('./storage-base-common.js');
const PromiseUtils = require('./util/promise.js');

/**
 * Caching this imported property saves approximately half a femtosecond each time this property is
 * accessed /s
 * @private
 * @see {@link module:storage-base-common.VERSION_UPDATES}
 * @type {VersionUpdatesEnum}
 */
const VERSION_UPDATES = StorageBaseCommon.VERSION_UPDATES;

/**
 * Each callback function comes with a different Set of ID hashes to monitor. The Sets are
 * MUTABLE, the caller can change their contents at any time.
 * @type {Map.<function(VersionedObjectCreation), undefined | Set.<SHA256Hash>>}
 */
const subscriptions: Map<NewVersionMapEntryCb<any>, Void<SubscriptionsIdHashes>> = new Map();

/**
 * Note that version map updates may add an entry for an already existing object (hash), in this
 * case the object-creation effect will be to make this hash the most current version but no new
 * object was created, despite the version map update. You have to check the version map to find
 * out if the object is new if you get a "version map update" event: If there is an entry for the
 * object hash apart from the last one it is not a new object. The version map updater code does
 * not do that because it would always have to read and search the entire version map for a
 * feature that is normally not used/needed. Right now it only does that for version map update
 * policy values that require it to, but the more common cases simply append to the version map
 * file.
 *
 * In the {@link VersionedObjectCreation} object given to the callback function property
 * `status` can be anything. Property `timestamp` will always be a number.
 * @param {function(VersionedObjectCreation)} onVersionMapUpdate A callback function to invoke
 * whenever one of the given version maps changes
 * @param {Set.<SHA256Hash>} [idHashes] Optional set of hashes of version maps for which updates
 * should trigger the calling of the callback function. If this parameter is left out the
 * callback will be called for every update. The subscriber can update the Set at any time,
 * which is why we don't clone the contents but keep a reference to the Set object.
 * If no `Set` is provided (parameter is left undefined) update events are triggered by new
 * versions of any ID object.
 * @returns {undefined} Returns nothing
 * @throws {Error} Throws an error when the function already is in the map of subscribed functions
 */
module.exports.subscribeToNewEntryEvents = function <T: OneVersionedObjectTypes> (
    onVersionMapUpdate: NewVersionMapEntryCb<T>,
    idHashes?: SubscriptionsIdHashes
): void {
    // Guard against accidental overrides of an existing subscription, if you really want to you
    // have to be explicit
    if (subscriptions.has(onVersionMapUpdate)) {
        throw Error(
            'The given function is already subscribed, please unsubscribe first, function: ' +
            onVersionMapUpdate.toString()
        );
    }

    subscriptions.set(onVersionMapUpdate, idHashes);
};

/**
 * You must use the exact function that was used to subscribe in order to unsubscribe.
 * @param {function(VersionedObjectCreation)} onVersionMapUpdate A callback function that was
 * @returns {undefined} Returns nothing
 * @throws {Error} Throws an error when the function is not in the map of subscribed functions
 */
module.exports.unsubscribeFromNewEntryEvents = function <T: OneVersionedObjectTypes> (
    onVersionMapUpdate: NewVersionMapEntryCb<T>
): void {
    if (subscriptions.delete(onVersionMapUpdate)) {
        return;
    }

    throw Error(
        'The given function is not subscribed for version map updates.' +
        ' Function: ' + onVersionMapUpdate.toString()
    );
};

/**
 * @private
 * @param {VersionedObjectCreation} o
 * @returns {undefined} Returns nothing
 */
const informSubscribers = function (o: VersionedObjectCreation<OneVersionedObjectTypes>): void {
    // This implementation achieves two goals: a) each subscriber can have their own list of hashes,
    // b) the list can be updated by the subscriber at any time
    for (const [fn, hashes]: [NewVersionMapEntryCb<OneVersionedObjectTypes>, Void<SubscriptionsIdHashes>] of subscriptions.entries()) {
        if (hashes === undefined || hashes.has(o.idHash)) {
            fn(o);
        }
    }
};

/**
 * Non-regex version of module type-checks' "isHash" function in a misguided attempt to save a
 * tiny bit of CPU because we don't need a full regex check here. "Premature optimization" vs.
 * "it's cheap and easy", and version map updates are frequent.
 * @private
 * @param {*} s
 * @returns {boolean}
 */
const looksLikeHash = (s: mixed): boolean => typeof s === 'string' && s.length === 64;

/**
 * The append and remove functions have these three parameters in common. Deliberately not a
 * complete check (no regex test of the hashes, only test those three parameters). The purpose
 * only is to a) have a minimum guard against programmer error, but b) not waste CPU on regex
 * checks since this is only called from other ONE code so its pretty static and errors
 * unlikely, c) these are the core parameters with meta data ending up in critical system files
 * @private
 * @param {SHA256Hash} idHash The filename of the version map, which is an ID hash
 * @param {SHA256Hash} planHash
 * @param {SHA256Hash} objectHash
 * @returns {undefined} Returns nothing
 * @throws {TypeError} Throws a `TypeError` if a parameter is missing or wrong
 */
const checkHashParameters = function (
    idHash: SHA256Hash,
    planHash: SHA256Hash,
    objectHash: SHA256Hash
): void {
    if (!looksLikeHash(idHash) || !looksLikeHash(planHash) || !looksLikeHash(objectHash)) {
        throw new TypeError(
            'Required parameters should be hashes, ' +
            `mapHash: ${idHash}, planHash: ${planHash}, objectHash: ${objectHash}`
        );
    }
};

/**
 * @private
 * @param {SHA256Hash} idHash The filename of the version map, which is an ID hash
 * @param {SHA256Hash} planHash
 * @param {SHA256Hash} objectHash
 * @param {OneVersionedObjectTypes} object
 * @param {FileCreationStatus} status
 * @param {VersionUpdatePolicyValues} versionMapUpdatePolicy
 * @returns {Promise.<number=>} Returns the timestamp for the version map entry or undefined if
 * no entry was added
 */
const serializedAppendEntry = async function (
    idHash: SHA256Hash,
    planHash: SHA256Hash,
    objectHash: SHA256Hash,
    object: OneVersionedObjectTypes,
    status: FileCreationStatus,
    versionMapUpdatePolicy: VersionUpdatePolicyValues
): Promise<Void<number>> {
    // To ensure every object has at least one entry for its creation in the version map
    // (otherwise we would not be able to find it using the ID object): Overwrite the version
    // map policy and set to ALWAYS if the object is new
    const policy: VersionUpdatePolicyValues = status === StorageBaseCommon.CREATION_STATUS.NEW ?
        VERSION_UPDATES.ALWAYS :
        versionMapUpdatePolicy;

    // If we get here and VERSION_UPDATES.NONE is the policy we know that the object already
    // existed when it was attempted to be written, and therefore there is at least the entry of
    // its first creation in the map because when the object is new the policy is set to
    // "ALWAYS" in `storeVersionedObject` no matter what policy the Plan had for the object.
    // Therefore we can safely return from here without even looking at the version map.
    if (policy === VERSION_UPDATES.NONE) {
        return;
    }

    // Record a fixed-string-length timestamp showing when the version map was updated. The
    // normal length is 13 string characters, we use a fixed length for easier parsing, and 16
    // characters will be enough until ca. the year 275760, assuming a milliseconds-since-1970
    // timestamp as we have now (https://stackoverflow.com/a/11526569/544779).
    const timestampNumeric: number = Date.now();
    const timestampString: string = timestampNumeric.toString().padStart(16, '0');

    // Every character counts including the final newline. When we query this file we use the
    // fixed hash string lengths and the knowledge that the last character of the file is a newline.
    const newEntry: string = timestampString + ',' + planHash + ',' + objectHash + '\n';

    // The fast path and an early exit: No reading of the file, and we append instead of writing
    // the whole file. This also creates the file if it does not exist yet. "Always" is the
    // default policy when none is set, or a new object is created, or the Plan set it explicitly.
    if (policy === VERSION_UPDATES.ALWAYS) {
        try {
            await StorageBase.appendUTF8SystemMapFile(newEntry, idHash, 'version-maps');
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        informSubscribers({
            obj: object,
            objHash: objectHash,
            idHash,
            status,
            timestamp: timestampNumeric
        });

        return timestampNumeric;
    }

    // No fast way to do this, we actually have to read the whole file now.

    let mapData: string;

    // NOTE: We only get here when the version map already exists! That's because if after
    // writing the object we have a status of "new" for the object file the version map policy
    // is set to ALWAYS.

    try {
        mapData = await StorageBase.readUTF8TextFile(idHash, 'version-maps');
    } catch (err) {
        // No need to check for FileNotFound error, if that happens it's a real bug
        err.stack += (new Error()).stack;
        throw err;
    }

    // Note: Duplicate keys (Plan hashes) are okay! Even duplicate key/value entries.

    switch (policy) {

        case VERSION_UPDATES.NONE_IF_LATEST:
            // Which Plan created it does not matter, we only make sure this object(-hash) is the
            // last entry ("current version" for versions in time, not space).
            if (mapData.endsWith(objectHash + '\n')) {
                return;
            }

            break;

        case VERSION_UPDATES.NONE_IF_CREATED_BY_PLAN:
            // Check if this entire map entry Plan-hash plus object-hash already exists somewhere in
            // the map. The position does not matter, only that there is an entry about this PLan
            // creating this object (the same object could be created by different Plans).
            // NOTE: We need to leave out the timestamp from the match string
            if (mapData.includes(planHash + ',' + objectHash + '\n')) {
                return;
            }

            break;

        case VERSION_UPDATES.NONE_IF_LATEST_AND_CREATED_BY_PLAN:
            // Combination of the two options above
            if (mapData.includes(planHash) && mapData.endsWith(objectHash + '\n')) {
                return;
            }

            break;

    }

    try {
        await StorageBase.appendUTF8SystemMapFile(newEntry, idHash, 'version-maps');
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    informSubscribers({
        obj: object,
        objHash: objectHash,
        idHash,
        status,
        timestamp: timestampNumeric
    });

    return timestampNumeric;
};

/**
 * This is a method to append to internal version maps.
 * @param {SHA256Hash} idHash The filename of the version map to append to, which should be an
 * ID hash
 * @param {SHA256Hash} planHash Hash of the Plan (object) that created the object
 * @param {SHA256Hash} objectHash The hash of the object itself
 * @param {OneVersionedObjectTypes} object The object for which we are updating the version map
 * @param {FileCreationStatus} status
 * @param {VersionUpdatePolicyValues} [versionMapUpdatePolicy=VERSION_UPDATES.ALWAYS]
 * @returns {Promise.<number=>} Returns the timestamp for the version map entry or undefined if
 * no entry was added
 * @throws {TypeError} Throws a `TypeError` if any of the three required parameters are missing
 */
module.exports.createMapOrAppendEntry = function (
    idHash: SHA256Hash,
    planHash: SHA256Hash,
    objectHash: SHA256Hash,
    object: OneVersionedObjectTypes,
    status: FileCreationStatus,
    versionMapUpdatePolicy?: VersionUpdatePolicyValues = VERSION_UPDATES.ALWAYS
): Promise<Void<number>> {
    checkHashParameters(idHash, planHash, objectHash);

    return PromiseUtils.serializeWithType(
        // It is sufficient to serialize only this operation, interference with versioned-object
        // creation or retrieval does not matter. So we only guard against "lost writes": If
        // there were two createMapOrAppendEntry() calls one might load the file, then the other,
        // then one writes the new file, then the other. We can also limit serialization to
        // operations on one and the same map file.
        'Storage.write VersionMap ' + idHash,
        async (): Promise<Void<number>> => {
            try {
                // The "await" enables the try/catch for the promise
                return await serializedAppendEntry(
                    idHash, planHash, objectHash, object, status, versionMapUpdatePolicy
                );
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }
        }
    );
};

/**
 * @private
 * @param {SHA256Hash} idHash The filename of the version map
 * @param {SHA256Hash} planHash
 * @param {SHA256Hash} objectHash
 * @returns {Promise.<boolean>}
 */
const serializedRemoveEntry = async function (
    idHash: SHA256Hash,
    planHash: SHA256Hash,
    objectHash: SHA256Hash
): Promise<boolean> {
    let mapData: string;

    try {
        mapData = await StorageBase.readUTF8TextFile(idHash, 'version-maps');
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    const newMapData: string = mapData.replace(
        // Match the 16 character timestamp plus the given Plan hash + ',' separator plus the given
        // object hash, plus the entry separator \n
        // "global" flag: Duplicates (but ignoring the value of the timestamp) are possible
        // depending on the version map strategy option of the Plan.
        new RegExp('\\d{16},' + planHash + ',' + objectHash + '\n', 'g'),
        // remove the match(es)
        ''
    );

    if (mapData.length !== newMapData.length) {
        try {
            await StorageBase.writeUTF8SystemMapFile(newMapData, idHash, 'version-maps');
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
 * @param {SHA256Hash} idHash The filename of the version map to remove the entry from, which
 * should be an ID hash.
 * @param {SHA256Hash} planHash A key already converted to a string.
 * @param {SHA256Hash} objectHash A value already converted to a string.
 * @returns {Promise.<boolean>} A promise that resolves with `true` if the given entry was
 * removed and with `false` if it could not be found and therefore not be removed.
 * @throws {TypeError} Throws a `TypeError` if any of the three required parameters are missing
 * @throws {FileNotFoundError} Throws a `FileNotFoundError` if the version map does not exist
 */
module.exports.removeEntry = function (
    idHash: SHA256Hash,
    planHash: SHA256Hash,
    objectHash: SHA256Hash
): Promise<boolean> {
    checkHashParameters(idHash, planHash, objectHash);

    return PromiseUtils.serializeWithType(
        // It is sufficient to serialize only this operation, interference with versioned-object
        // creation or retrieval does not matter. So we only guard against "lost writes": If
        // there were two createMapOrAppendEntry() calls one might load the file, then the other,
        // then one writes the new file, then the other. We can also limit serialization to
        // operations on one and the same map file.
        'Storage.write VersionMap ' + idHash,
        async (): Promise<boolean> => {
            try {
                // The "await" enables the try/catch for the promise
                return await serializedRemoveEntry(idHash, planHash, objectHash);
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }
        }
    );
};
