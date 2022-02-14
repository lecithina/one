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
 * Reverse maps are `\n` separated lists of hashes of objects referencing the object the reverse
 * mao belongs to. The map name is hash.$type$ - $type$ being the type of the referencing
 * objects that the map is for. The hash is the object the map belongs to, which is the target
 * of the hash links.
 *
 * There is no difference between ID and regular hashes. Both target and reference hashes can be
 * either regular or ID hashes. The referencing object's hash link can be an ID hash. The
 * referencing object can itself be an ID object, since ID properties can be [ID] hash links.
 *
 * Entries are hex string format SHA-256 hashes separated by newlines '\n' (Unix style, not \r\n
 * Windows style).
 *
 * ReverseMaps are unordered and do not contain duplicates (they would be redundant).
 *
 * Also see module reverse-map-query.
 * @private
 * @module
 */

/**
 * A target-hash, and a hash and an ID hash of the object linking to the object owning the
 * reverse map. The hash is the concrete object containing the reference linking to the object
 * the reverse map containing this entry belongs to. The second value is undefined if that first
 * hash is of an unversioned object, but if it is of a versioned object it is the ID hash of
 * that object.
 * @global
 * @typedef {object} ReverseMapEntry
 * @property {SHA256Hash} targetHash - The object owning the reverse map, i.e. the target of hash
 * links from other objects
 * @property {SHA256Hash} hashOfReferencingObj - The object that has a hash link to the
 * `targetHash` object that we point back to ("reverse")
 */
export interface ReverseMapEntry<T extends OneObjectTypes> {
    targetHash: SHA256Hash<HashTypes>;
    hashOfReferencingObj: SHA256Hash<T>;
}

import {createError} from './errors';
import {hasRecipe} from './object-recipes';
import type {HashTypes, OneObjectTypeNames, OneObjectTypes} from './recipes';
import type {FileCreationStatus} from './storage';
import {CREATION_STATUS} from './storage-base-common';
import {appendUTF8SystemMapFile, readUTF8TextFile} from './system/storage-base';
import {serializeWithType} from './util/promise';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks';
import {looksLikeHash} from './util/type-checks';

/**
 * This function adds the given new entry to the given reverse map only if this entry does not
 * exist yet. If it does, this function just returns.
 * @static
 * @async
 * @param {string} mapName - The name of the reverse-map file
 * @param {string} entry - The entry to be written into the RV map if it does not already exist
 * there. It must already include the separator character.
 * @returns {Promise<FileCreationStatus>} The returned status is `CREATION_STATUS.NEW` when the
 * entry was added, and `CREATION_STATUS.EXISTS` when the entry already existed and the new one
 * would have been a duplicate.
 */
async function addEntryIfNew(mapName: string, entry: string): Promise<FileCreationStatus> {
    let mapContents = '';

    try {
        mapContents = await readUTF8TextFile(mapName, 'reverse-maps');
    } catch (err) {
        if (err.name !== 'FileNotFoundError') {
            throw err;
        }
    }

    // DUPLICATES ARE UNNECESSARY
    if (mapContents.includes(entry)) {
        return CREATION_STATUS.EXISTS;
    }

    // We ignore the result of the write operation because this function returns EXISTS not base
    // on if the file exists, but if the entry already exists.
    await appendUTF8SystemMapFile(entry, mapName, 'reverse-maps');

    return CREATION_STATUS.NEW;
}

/**
 * Atomically write a reverse map entry.
 * There are no duplicate entries. Every entry needs to exist only once.
 *
 * **Atomic:** This function serializes (read or write) access to the map file, provided other
 * functions accessing the file use the serializer and the same key.
 * @static
 * @async
 * @param {(SHA256Hash|SHA256IdHash)} targetHash - Object or ID object that is being referenced
 * @param {OneObjectTypeNames} typeOfReferencingObj - The type of the referencing object. Each
 * hash-link target object has a reverse map for each type of referencing object.
 * @param {(SHA256Hash|SHA256IdHash)} hashOfReferencingObj - The hash or ID hash of the
 * referencing object (ID properties can be hash links too, so the reference can come from an ID
 * object or a real object)
 * @returns {Promise<FileCreationStatus>} The returned status is `CREATION_STATUS.NEW` when the
 * entry was added, and `CREATION_STATUS.EXISTS` when the entry already existed and the new one
 * would have been a duplicate.
 */
export async function createReverseMapOrAppendEntry(
    targetHash: SHA256Hash<HashTypes> | SHA256IdHash,
    typeOfReferencingObj: OneObjectTypeNames,
    hashOfReferencingObj: SHA256Hash | SHA256IdHash
): Promise<FileCreationStatus> {
    if (!looksLikeHash(targetHash)) {
        throw createError('RMU-CE1', {targetHash});
    }

    if (!hasRecipe(typeOfReferencingObj)) {
        throw createError('RMU-CE2', {typeOfReferencingObj});
    }

    if (!looksLikeHash(hashOfReferencingObj)) {
        throw createError('RMU-CE3', {hashOfReferencingObj});
    }

    const mapName = targetHash + '.' + typeOfReferencingObj;

    return await serializeWithType(
        // It is sufficient to serialize only this operation, interference with versioned-object
        // creation or retrieval does not matter. So we only guard against "lost writes": If
        // there were two createReverseMapOrAppendEntry() calls one might load the file, then the
        // other, then one writes the new file, then the other. We can also limit serialization
        // to operations on one and the same map file.
        'ReverseMap ' + mapName,
        () => addEntryIfNew(mapName, hashOfReferencingObj + '\n')
    );
}
