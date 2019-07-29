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
 * use an extra storage space just for them, and use a schema of `${hash}.H.${type}` for
 * reverse maps for unversioned objects, and `${ID-hash}.I.${type}` for reverse maps for
 * versioned objects.
 *
 * The `hash` can be an ID hash or a hash, depending on if the reverse map is for a versioned or
 * for an unversioned object. The `type` is the type of object referencing the object the map is
 * for. For example, if an Email references a Person object the reverse map of the Person object
 * will be stored under `${ID-hash-of-Person}.I.Email`, since Person is a versioned object.
 *
 * The first column "from" hash is the same one for all entries in reverse maps for unversioned
 * objects (since there is only one version - one hash). In reverse maps for versioned objects
 * the from-hash can be any hash of an object that is a version of the ID object identified by
 * the ID hash.
 *
 * Also see module reverse-map-query.
 * @private
 * @module
 */

/**
 * A from-hash, and a hash and an ID hash of the object linking to the object owning the
 * reverse map. The hash is the concrete object containing the reference linking to the object
 * the reverse map containing this entry belongs to. The second value is undefined if that first
 * hash is of an unversioned object, but if it is of a versioned object it is the ID hash of
 * that object.
 * @global
 * @typedef {object} ReverseMapEntry
 * @property {SHA256Hash} fromHash - The object owning the reverse map, i.e. the target of hash
 * links from other objects
 * @property {SHA256Hash} toHash - The object that has a hash link to the `fromHash` object that
 * we point back to ("reverse")
 * @property {SHA256IdHash} [toIdHash] - Optional: Exists if `toHash` is a versioned object
 */
export interface ReverseMapEntry<T extends OneObjectTypeNames> {
    fromHash: SHA256Hash<HashTypeNames>;
    toHash: SHA256Hash<T>;
    toIdHash?: SHA256IdHash<T extends OneVersionedObjectTypeNames ? T : never>;
}

import {
    HashTypeNames,
    OneObjectTypeNames,
    OneVersionedObjectTypeNames,
    SHA256Hash,
    SHA256IdHash
} from '@OneCoreTypes';
import {createError} from './errors';
import {isVersionedObjectType} from './object-recipes';
import {FileCreationStatus} from './storage';
import {CREATION_STATUS} from './storage-base-common';
import {
    appendUTF8SystemMapFile,
    readUTF8TextFile,
    writeUTF8SystemMapFile
} from './system/storage-base';
import {serializeWithType} from './util/promise';

/**
 * Atomically write a reverse map entry.
 * There are no duplicate entries. Every entry needs to exist only once.
 *
 * **Atomic:** This function serializes (read or write) access to the map file, provided other
 * functions accessing the file use the serializer and the same key.
 * @static
 * @async
 * @param {SHA256Hash|undefined} fromHash - Object that is being referenced and is the source of the
 * *reverse link* back up the tree. If the reference is to an ID hash this will be undefined.
 * @param {SHA256IdHash|undefined} fromIdHash - For versioned objects this should be an ID hash,
 * otherwise it is `undefined`
 * @param {OneObjectTypeNames} toType - The specific reverse map from `idHash` back to any
 * object of this type with a hash link to `idHash` or one of the concrete versions
 * @param {SHA256Hash} toHash - **To** the object that contains the reference
 * @param {SHA256IdHash} [toIdHash] - If the referencing object is versioned we get its ID hash
 * too, and it will also be written to the reverse map. This hash represents the version map,
 * which is useful to check if this reference comes from the most current version of the object.
 * This in turn is needed for access checks, for example, where the versioned object types
 * Access and Group determine access, but only there most current version should be used.
 * @returns {Promise<FileCreationStatus>} The returned status is
 * CREATION_STATUS.NEW when there was a write and CREATION_STATUS.EXISTS when there was no
 * write (the key/value pair to be added is already present in the map).
 */
export function createReverseMapOrAppendEntry(
    // FROM - This is the target of the reference
    // fromHash is undefined for ID references
    // fromIdHash is undefined for references to unversioned objects, CLOBs, BLOBs
    fromHash: SHA256Hash<HashTypeNames> | undefined,
    fromIdHash: SHA256IdHash | undefined,
    // TO - This is the object that has the reference
    toType: OneObjectTypeNames,
    toHash: SHA256Hash<OneObjectTypeNames>,
    toIdHash: SHA256IdHash | '' = ''
): Promise<FileCreationStatus> {
    if ((fromHash === undefined && fromIdHash === undefined) || toHash === undefined) {
        return Promise.reject(createError('RMU-CE1', {fromHash, fromIdHash, toType, toHash}));
    }

    if (isVersionedObjectType(toType) && toIdHash === undefined) {
        return Promise.reject(createError('RMU-CE2', {fromHash, fromIdHash, toType, toHash}));
    }

    const mapName = (fromIdHash === undefined ? fromHash + '.H.' : fromIdHash + '.I.') + toType;

    return serializeWithType(
        // It is sufficient to serialize only this operation, interference with versioned-object
        // creation or retrieval does not matter. So we only guard against "lost writes": If
        // there were two createReverseMapOrAppendEntry() calls one might load the file, then the
        // other, then one writes the new file, then the other. We can also limit serialization
        // to operations on one and the same map file.
        'ReverseMap ' + mapName,
        async () => {
            const newEntry =
                // fromHash is undefined if it is an ID reference, and the first column always
                // is the exact target (value) of the reference so in that case it must be the ID
                // hash
                (fromHash === undefined ? fromIdHash : fromHash) +
                ',' +
                toIdHash +
                ',' +
                toHash +
                '\n';

            let mapContents = '';

            try {
                mapContents = await readUTF8TextFile(mapName, 'reverse-maps');
            } catch (err) {
                if (err.name !== 'FileNotFoundError') {
                    throw err;
                }
            }

            // DUPLICATES ARE UNNECESSARY
            if (mapContents.includes(newEntry)) {
                return CREATION_STATUS.EXISTS;
            }

            // We can ignore the result of the write operation: The status returned will always be
            // "NEW" and the name is fixed anyway.
            await appendUTF8SystemMapFile(newEntry, mapName, 'reverse-maps');

            return CREATION_STATUS.NEW;
        }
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
 * @param {SHA256Hash|undefined} fromHash - Object that is being referenced and is the source of the
 * *reverse link* back up the tree. If the reference is to an ID hash this will be undefined.
 * @param {SHA256IdHash|undefined} fromIdHash - For versioned objects this should be an ID hash,
 * otherwise it is `undefined`
 * @param {OneObjectTypeNames} toType - The specific reverse map from `idHash` back to any
 * object of this type with a hash link to `idHash` or one of the concrete versions
 * @param {SHA256Hash} toHash - **To** the object that contains the reference
 * @returns {Promise<boolean>} A promise that resolves with `true` if the given entry was
 * removed and with `false` if it could not be found and therefore not be removed.
 */
export function removeReverseMapEntryAtomic(
    // FROM - This is the target of the reference
    // fromHash is undefined for ID references
    // fromIdHash is undefined for references to unversioned objects, CLOBs, BLOBs
    fromHash: SHA256Hash<HashTypeNames> | undefined,
    fromIdHash: SHA256IdHash | undefined,
    // TO - This is the object that has the reference
    toType: OneObjectTypeNames,
    toHash: SHA256Hash<OneObjectTypeNames>
): Promise<boolean> {
    if (
        (fromHash === undefined && fromIdHash === undefined) ||
        toHash === undefined ||
        toType === undefined
    ) {
        return Promise.reject(createError('RMU-CE1', {fromHash, fromIdHash, toType, toHash}));
    }

    const mapName = (fromIdHash === undefined ? fromHash + '.H.' : fromIdHash + '.I.') + toType;

    return serializeWithType(
        // It is sufficient to serialize only this operation, interference with versioned-object
        // creation or retrieval does not matter. So we only guard against "lost writes": If
        // there were two createReverseMapOrAppendEntry() calls one might load the file, then the
        // other, then one writes the new file, then the other. We can also limit serialization to
        // operations on one and the same map file.
        'ReverseMap ' + mapName,
        async () => {
            const mapContents = await readUTF8TextFile(mapName, 'reverse-maps');
            const newMapContents = mapContents.replace(
                // Match any SHA-256 hash + ',' separator plus optional ID hash plus the given "to"
                // hash, plus line separator \n "global" flag: If there is more than one entry it
                // means the same (versioned) object has "Reference" objects pointing to different
                // versions of the same ID object. Probably exceedingly rare but certainly not
                // impossible.
                new RegExp('[0-9a-f]{64},[0-9a-f]{64}?,' + toHash + '\n', 'g'),
                // remove the match(es)
                ''
            );

            if (mapContents.length !== newMapContents.length) {
                await writeUTF8SystemMapFile(newMapContents, mapName, 'reverse-maps');
                return true;
            }

            return false;
        }
    );
}
