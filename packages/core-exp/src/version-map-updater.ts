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
 * Also see module map-query
 * @private
 * @module
 */

/**
 * The return value of version map updater module's function {@link createVersionMapOrAppendEntry}.
 * @private
 * @typedef {object} CreateVersionMapEntryResult
 * @property {FileCreationStatus} status
 * @property {number|undefined} timestamp
 */
export interface CreateVersionMapEntryResult {
    status: FileCreationStatus;
    timestamp: undefined | number;
}

import {Plan, SHA256Hash, SHA256IdHash} from '@OneCoreTypes';
import {createError} from './errors';
import {FileCreationStatus, VersionUpdatePolicyValues} from './storage';
import {CREATION_STATUS, VERSION_UPDATES} from './storage-base-common';
import {
    appendUTF8SystemMapFile,
    readASCIITextFileSection,
    readUTF8TextFile,
    writeUTF8SystemMapFile
} from './system/storage-base';
import {serializeWithType} from './util/promise';

/**
 * (Millisecond) Timestamps converted to strings can be of variable length. We left-pad such
 * timestamp strings with "0" to get a fixed length for easier parsing.
 *
 * Record a fixed-string-length timestamp showing when the version map was updated. The
 * normal length is 13 string characters, we use a fixed length for easier parsing, and
 * 16 characters will be enough until ca. the year 275760, assuming a
 * milliseconds-since-1970 timestamp as we have now
 * (https://stackoverflow.com/a/11526569/544779).
 * @type {number}
 */
export const TIMESTAMP_LENGTH = 16;

/**
 * Non-regex version of module type-checks' "isHash" function in a misguided attempt to save a
 * tiny bit of CPU because we don't need a full regex check here. "Premature optimization" vs.
 * "it's cheap and easy", and version map updates are frequent.
 * @private
 * @param {*} s
 * @returns {boolean}
 */
function looksLikeHash(s: unknown): boolean {
    return typeof s === 'string' && s.length === 64;
}

/**
 * The append and remove functions have these three parameters in common. Deliberately not a
 * complete check (no regex test of the hashes, only test those three parameters). The purpose
 * only is to a) have a minimum guard against programmer error, but b) not waste CPU on regex
 * checks since this is only called from other ONE code so its pretty static and errors
 * unlikely, c) these are the core parameters with meta data ending up in critical system files
 * @private
 * @param {SHA256IdHash} idHash - The filename of the version map, which is an ID hash
 * @param {SHA256Hash} planHash
 * @param {SHA256Hash} objectHash
 * @returns {undefined} Returns nothing
 * @throws {Error} Throws a `Error` if a parameter is missing or wrong
 */
function checkHashParameters(
    idHash: SHA256IdHash,
    planHash: SHA256Hash<Plan>,
    objectHash: SHA256Hash
): void {
    if (!looksLikeHash(idHash) || !looksLikeHash(planHash) || !looksLikeHash(objectHash)) {
        throw createError('VMU-CP1', {idHash, planHash, objectHash});
    }
}

/**
 * This is a method to append to internal version maps.
 * @static
 * @async
 * @param {SHA256IdHash} idHash - The filename of the version map to append to, which should be an
 * ID hash
 * @param {SHA256Hash} planHash - Hash of the Plan (object) that created the object
 * @param {SHA256Hash} objectHash - The hash of the object itself
 * @param {FileCreationStatus} status
 * @param {VersionUpdatePolicyValues} [versionMapUpdatePolicy=VERSION_UPDATES.ALWAYS]
 * @returns {Promise<FileCreationStatus|number>} Returns a {@link CreateVersionMapEntryResult}
 * object. The timestamp for the version map entry or undefined if no entry was added as well
 * as if the version map had to be created or if it already existed.
 * @throws {Error} Throws a `Error` if any of the three required parameters are missing
 */
export function createVersionMapOrAppendEntry(
    idHash: SHA256IdHash,
    planHash: SHA256Hash<Plan>,
    objectHash: SHA256Hash,
    status: FileCreationStatus,
    versionMapUpdatePolicy: VersionUpdatePolicyValues = VERSION_UPDATES.ALWAYS
): Promise<CreateVersionMapEntryResult> {
    async function addEntry(): Promise<CreateVersionMapEntryResult> {
        // To ensure every object has at least one entry for its creation in the version map
        // (otherwise we would not be able to find it using the ID object): Overwrite the
        // version map policy and set to ALWAYS if the object is new
        const policy =
            status === CREATION_STATUS.NEW ? VERSION_UPDATES.ALWAYS : versionMapUpdatePolicy;

        // If we get here and VERSION_UPDATES.NONE is the policy we know that the object already
        // existed when it was attempted to be written, and therefore there is at least the
        // entry of its first creation in the map because when the object is new the policy is
        // set to "ALWAYS" no matter what policy the Plan had for the object. Therefore we can
        // safely return from here without even looking at the version map.
        if (policy === VERSION_UPDATES.NONE) {
            return {status: CREATION_STATUS.EXISTS, timestamp: undefined};
        }

        checkHashParameters(idHash, planHash, objectHash);

        const timestampNumeric = Date.now();
        const timestampString = timestampNumeric.toString().padStart(TIMESTAMP_LENGTH, '0');

        // Every character counts including the final newline. When we query this file we use
        // the fixed hash string lengths and the knowledge that the last character of the file
        // is a newline.
        const newEntry = timestampString + ',' + planHash + ',' + objectHash + '\n';

        // The fast path and an early exit: No reading of the file, and we append instead of
        // writing the whole file. This also creates the file if it does not exist yet.
        // "Always" is the default policy when none is set, or a new object is created, or the
        // Plan set it explicitly.
        if (policy === VERSION_UPDATES.ALWAYS) {
            const vmapStatus = await appendUTF8SystemMapFile(newEntry, idHash, 'version-maps');
            return {status: vmapStatus, timestamp: timestampNumeric};
        }

        // ==============================================
        // VERSION MAP DEFINITELY EXISTS BELOW THIS POINT
        // ==============================================

        // We only get here when the version map already exists! That's because if after writing
        // the object we have a status of "new" for the object file the version map policy is
        // set to ALWAYS. (If on the other hand the object's creation status was "exists" then
        // the version map already exists too.)

        if (policy === VERSION_UPDATES.NONE_IF_LATEST) {
            const lastHash = await serializeWithType('VersionMap ' + idHash, () =>
                // Hash length is 64 and skip the "\n" at the end of the file
                readASCIITextFileSection(idHash, -65, 64, 'version-maps')
            );

            // Which Plan created it does not matter, we only make sure this object(-hash)
            // is the last entry ("current version" for versions in time, not space).
            if (lastHash === objectHash) {
                return {status: CREATION_STATUS.EXISTS, timestamp: undefined};
            } else {
                await appendUTF8SystemMapFile(newEntry, idHash, 'version-maps');
                return {status: CREATION_STATUS.EXISTS, timestamp: timestampNumeric};
            }
        }

        // No fast way to do this, we actually have to read the whole file now.
        const mapData = await readUTF8TextFile(idHash, 'version-maps');

        // Note: Duplicate Plan hashes are okay! Even duplicate Plan-hash/object-hash entries.

        switch (policy) {
            case VERSION_UPDATES.NONE_IF_CREATED_BY_PLAN:
                // Check if this entire map entry Plan-hash plus object-hash already exists
                // somewhere in the map. The position does not matter, only that there is an
                // entry about this PLan creating this object (the same object could be created
                // by different Plans). NOTE: We need to leave out the timestamp from the match
                // string
                if (mapData.includes(planHash + ',' + objectHash + '\n')) {
                    return {status: CREATION_STATUS.EXISTS, timestamp: undefined};
                }

                break;

            case VERSION_UPDATES.NONE_IF_LATEST_AND_CREATED_BY_PLAN:
                // Note that it is sufficient if the current Plan created (or attempted to
                // create) the object at *any* time, it does not have to be the latest entry.
                // We just want to ensure there is an entry for this Plan at all. The check for
                // "latest" is independent of the check for the Plan! Plan hash search: We
                // include the comma to limit a match to the 2nd column, because it is easier
                // to have the comma here in the code than demonstrating that that hash could
                // never occur in the 3rd column object-hash position. With the comma you don't
                // need to care or think about that possibility.
                if (mapData.includes(planHash + ',') && mapData.endsWith(objectHash + '\n')) {
                    return {status: CREATION_STATUS.EXISTS, timestamp: undefined};
                }

                break;
        }

        await appendUTF8SystemMapFile(newEntry, idHash, 'version-maps');

        return {status: CREATION_STATUS.EXISTS, timestamp: timestampNumeric};
    }

    return serializeWithType(
        // It is sufficient to serialize only this operation, interference with versioned-object
        // creation or retrieval does not matter. So we only guard against "lost writes": If
        // there were two createVersionMapOrAppendEntry() calls one might load the file, then
        // the other, then one writes the new file, then the other. We can also limit
        // serialization to operations on one and the same map file.
        'VersionMap ' + idHash,
        addEntry
    );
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
 * @param {SHA256IdHash} idHash - The filename of the version map to remove the entry from, which
 * should be an ID hash.
 * @param {SHA256Hash} planHash - A key already converted to a string.
 * @param {SHA256Hash} objectHash - A value already converted to a string.
 * @returns {Promise<boolean>} A promise that resolves with `true` if the given entry was
 * removed and with `false` if it could not be found and therefore not be removed.
 * @throws {Error} Throws a `Error` if any of the three required parameters are missing
 * @throws {Error} Throws an Error whose name is `FileNotFoundError` if the version map does not
 * exist
 */
export function removeVersionMapEntry(
    idHash: SHA256IdHash,
    planHash: SHA256Hash<Plan>,
    objectHash: SHA256Hash
): Promise<boolean> {
    async function removeEntry(): Promise<boolean> {
        checkHashParameters(idHash, planHash, objectHash);

        const mapData = await readUTF8TextFile(idHash, 'version-maps');

        const newMapData = mapData.replace(
            // Match the TIMESTAMP_LENGTH character timestamp plus the given Plan hash + ','
            // separator plus the given object hash, plus the entry separator \n "global" flag:
            // Duplicates (but ignoring the value of the timestamp) are possible depending on
            // the version map strategy option of the Plan.
            new RegExp(`\\d{${TIMESTAMP_LENGTH},` + planHash + ',' + objectHash + '\n', 'g'),
            // remove the match(es)
            ''
        );

        if (mapData.length !== newMapData.length) {
            await writeUTF8SystemMapFile(newMapData, idHash, 'version-maps');
            return true;
        }

        return false;
    }

    return serializeWithType(
        // It is sufficient to serialize only this operation, interference with versioned-object
        // creation or retrieval does not matter. So we only guard against "lost writes": If
        // there were two createVersionMapOrAppendEntry() calls one might load the file, then
        // the other, then one writes the new file, then the other. We can also limit
        // serialization to operations on one and the same map file.
        'VersionMap ' + idHash,
        removeEntry
    );
}
