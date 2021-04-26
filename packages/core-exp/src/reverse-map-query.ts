/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * System-internal reverse maps are used to search backwards (upwards) in the ONE object tree.
 * It is easy to follow the links in objects to find a leaf node, but to go the other way and
 * find which higher level objects link to a (given) lower-level one is made possible by these
 * maps. Each time a ONE object is written that links to another object the reverse map
 * belonging to the linked (targeted) object is updated.
 *
 * There is a reverse map
 * 1) for each unversioned object, or for each ID object of a versioned object, and
 * 2) for each type of object that links to the object.
 *
 * The second point leads to having a variable number of reverse maps for each object, it is an
 * optimization that assumes that there may be quite a lot of entries and that the most common
 * use case probably is to look for links to a given object only from a certain type of object,
 * so that having to sift through all links from all types of objects each time is unnecessary
 * effort.
 *
 * For example, if we have an app that stores the contents of a user's IMAP folder in ONE we may
 * have ONE objects for Email and Mailbox. It is easy to find which Emails are in any given
 * Mailbox object because the Email objects are directly linked from there. However, when given
 * an Email object, to find out which Mailbox objects link to it - after all, any one email be
 * be found in several IMAP mailboxes - we need to consult the reverse map for the given Email
 * object *which contains the map of Mailbox objects linking to it*. It was updated each
 * time a(ny) Mailbox object was written that contained a link to this Email object. There will
 * be other reverse map files for other types of objects linking to the Email object.
 *
 * Map name pattern:
 *
 *     ${id-hash}.${type}
 *
 * The "H" (for "Hash") indicates that this is a map for an unversioned (single) object, the "I"
 * (for "ID hash") shows it is for a versioned object (with many objects).
 *
 * We could of course find out if a given hash is the hash of a concrete object (unversioned) or
 * of an ID-object (versioned object), but this requires additional effort (both I/O and CPU).
 * By having this one letter as part of the name, and at a fixed position, we can use that
 * information much more easily if we need it.
 *
 * Similarly for the type string at the end of the filename. We could read the hash we found in
 * the map and find the type, but this comes at a cost. By having it in the name we can select
 * the appropriate reverse map using this simple naming pattern without any effort.
 *
 * Format:
 *
 * ```
 * targetObjHash,referencingObjIdHash,referencingObjHash
 * targetObjHash,referencingObjIdHash,referencingObjHash
 * targetObjHash,referencingObjIdHash,referencingObjHash
 * ...
 * @module
 */

/**
 * A concrete version hash of a versioned object identified by an ID hash, and the timestamp of
 * version map entry creation for that concrete hash.
 * @typedef {object} HashAndIdHashAndTimestamp
 * @property {SHA256Hash} hash
 * @property {SHA256IdHash} idHash
 * @property {number} timestamp
 */
export interface HashAndIdHashAndTimestamp<
    T extends OneVersionedObjectTypes = OneVersionedObjectTypes
> {
    // NOTE: Typescript does NOT check or enforce the two "T" to be equal - usually it is a
    // UNION TYPE and only those unions are equal. The actual name used can be any from the
    // union for either hash. We would have to "infer" a second type param by extracting the "T"
    // from one of the hashes and use the inferred name for the second hash. Now they are the
    // same but this interface becomes too complex.
    hash: SHA256Hash<T>;
    idHash: SHA256IdHash<T>;
    timestamp: number;
}

import type {OneVersionedObjectInterfaces} from '@OneObjectInterfaces';
import {createError} from './errors';
import {isVersionedObjectType} from './object-recipes';
import type {
    HashTypes,
    OneObjectInterfaces,
    OneObjectTypeNames,
    OneVersionedObjectTypeNames,
    OneVersionedObjectTypes
} from './recipes';
import type {ReverseMapEntry} from './reverse-map-updater';
import {readUTF8TextFile} from './system/storage-base';
import {createArrayValueMap} from './util/function';
import {serializeWithType} from './util/promise';
import {substrForceMemCopy} from './util/string';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks';
import {ensureHash, ensureIdHash} from './util/type-checks';
import {isString} from './util/type-checks-basic';
import {getNthVersionMapEntry} from './version-map-query';

/**
 * Reads the given reverse map and returns only the *values* as a flat array. It collects
 * the fromHash,toHash pairs where fromHash can occur many times in versioned objects - but only
 * once in unversioned ones. It collects all toHash values into a flat array (it concatenates
 * the values for all versions of an object for a versioned object reverse map, for an
 * unversioned one there is only one key to begin with).
 *
 * A non-existent map file is not an error, it simply means no object references the one the
 * given reverse map is for.
 *
 * The given reverse map filename is checked against the expected pattern for these files, which is
 * Hash-of-object-the-map-is-for.[H|I].ReferencingOneObjectTypeName
 * and a `Error` is thrown if the pattern does not fit.
 * @static
 * @async
 * @param {SHA256Hash|SHA256IdHash} fromHash - Object owning the reverse map to query. **For
 * versioned objects this must be an ID hash.**
 * @param {boolean} fromHashIsIdHash - The name of the reverse map file includes an identifier
 * letter depending on if the reverse map belongs to a versioned object ("I") or not ("H").
 * @param {OneVersionedObjectTypeNames} toType - The specific reverse map from `idHash` back to
 * any object of this type with a hash link to `idHash` or one of the concrete versions
 * @returns {Promise<ReverseMapEntry[]>} Returns an array of pairs of hashes and ID
 * hashes (undefined for unversioned object hashes) of objects referencing the object(s) the
 * reverse map is for. If the map file does not exist an empty array is returned.
 */
export function getAllValues<T extends OneObjectTypeNames>(
    fromHash: SHA256Hash<HashTypes> | SHA256IdHash,
    fromHashIsIdHash: boolean,
    toType: T
): Promise<Array<ReverseMapEntry<OneObjectInterfaces[T]>>> {
    async function getValues(): Promise<Array<ReverseMapEntry<OneObjectInterfaces[T]>>> {
        if (!/[0-9a-f]{64}\.[I|H]\.\w+/.test(mapName)) {
            throw createError('RMQ-AV1', {mapName});
        }

        let mapData;

        try {
            mapData = await readUTF8TextFile(mapName, 'reverse-maps');
        } catch (err) {
            if (err.name === 'FileNotFoundError') {
                return [];
            }

            throw err;
        }

        // DUPLICATES: Since the map key (fromHash) is left out of the result there may be
        // duplicates. Removal of duplicates is achieved by using a Map toHash => toIdHash,
        // which prevents duplicate toHash, and since the ID hash should be the same for any
        // given object hash we can simply ignore it for the purpose of duplicate removal.
        // Incidentally our Array of array-pairs is perfectly suited to be used to create
        // exactly the Map we need, and below to turn the Map back into the array of pairs, now
        // free of dupes. The original sequence of entries is maintained because the Map object
        // preserves the insertion order.
        return (
            mapData
                .slice(0, -1) // Remove the final newline character
                .split('\n')
                // "fromHash": For versioned objects, any version of ID hash depending on
                // where the referencing object ("toHash") linked to or an ID hash for ID
                // references, a concrete hash for all other reference types
                .map(entry => {
                    const hasToIdHash = entry.charAt(65) === ',';

                    return {
                        fromHash: ensureHash(substrForceMemCopy(entry, 0, 64)),
                        toIdHash: hasToIdHash
                            ? undefined
                            : ensureIdHash(substrForceMemCopy(entry, 65, 64)),
                        toHash: ensureHash<OneObjectInterfaces[T]>(
                            substrForceMemCopy(entry, hasToIdHash ? 66 : 130, 64)
                        )
                    } as ReverseMapEntry<OneObjectInterfaces[T]>;
                })
        );
    }

    const mapName = `${fromHash}.${fromHashIsIdHash ? 'I' : 'H'}.${toType}`;

    return serializeWithType('ReverseMap ' + mapName, getValues);
}

/**
 * This function takes {@link ReverseMapEntry} entries found in a reverse map and filters out those
 * where the hash is not the most current version of the versioned object identified by the
 * ID hash. If there is any entry without an ID hash a `Error` is thrown.
 * This function only works for reverse maps pointing to versioned objects, since it reads the
 * version maps.
 * @private
 * @param {ReverseMapEntry[]} values - The raw values of a reverse map (hash and ID hash pairs)
 * @param {number} [createdAfter=0] - Optional timestamp: The most current object is included
 * into the final result only if it has a version map timestamp *after* this time
 * @returns {HashAndIdHashAndTimestamp[]} Array of triples hash, ID hash and a creation
 * timestamp. Both the hashes as well as the ID hashes will be unique by themselves, because
 * there will be only and exactly one concrete object hash for any given ID hash.
 */
async function filterNonCurrentLinks<T extends OneVersionedObjectTypes>(
    values: Array<ReverseMapEntry<T>>,
    createdAfter: number = 0
): Promise<Array<HashAndIdHashAndTimestamp<T>>> {
    // STEP 1 -- Preparation: Transform the array of reverse map entries to get a Map

    // This Map is used to group reverse map entries by ID hash. Key: An ID hash, Value: Set of
    // hashes (versions) for the ID hash for which there are entries in the reverse map
    const idHashesMap: Map<SHA256IdHash, Set<SHA256Hash<OneVersionedObjectTypes>>> = new Map();

    for (const {toHash, toIdHash} of values) {
        if (!isString(toIdHash)) {
            throw createError('RMQ-FL1');
        }

        // We have to keep ALL hashes per ID hash: "Latest version", i.e. last entry in the
        // version map, does NOT mean it also has to be the last entry in the ReverseMap
        // (provided all versions link to the object the current reverse map is for).
        // Version maps can have duplicates while reverse maps don't. This means an old version
        // that once had a link might have been superseded by one that didn't, but was later
        // made the most current version again. This would leave the version that didn't have a
        // link as the last entry in the reverse map, and the entry pointing to the actually
        // most current version an earlier one.
        const hashesSet = idHashesMap.get(toIdHash);

        if (hashesSet instanceof Set) {
            hashesSet.add(toHash);
        } else {
            idHashesMap.set(toIdHash, new Set([toHash]));
        }
    }

    // STEP 2 -- For each ID hash find the latest version hash

    // The raw result will be one entry per ID hash with empty (undefined) items whenever the
    // reverse links don't point to the latest version of the referencing versioned object
    const rawResults = await Promise.all(
        Array.from(idHashesMap.keys()).map(
            async (idHash: SHA256IdHash): Promise<void | HashAndIdHashAndTimestamp<T>> => {
                const {timestamp, hash} = await getNthVersionMapEntry(idHash);

                if (timestamp > createdAfter) {
                    const hashesSet = idHashesMap.get(idHash);

                    if (hashesSet instanceof Set && hashesSet.has(hash)) {
                        return {
                            hash,
                            idHash,
                            timestamp
                        } as HashAndIdHashAndTimestamp<T>;
                    }
                }
            }
        )
    );

    // Filter all reverse map entries for ID hashes where that ID object's latest version does
    // not link to the object the current reverse map is for.
    return rawResults.filter(Boolean) as Array<HashAndIdHashAndTimestamp<T>>;
}

/**
 * Frontend to {@link reverse-map-query.module:ts.getAllValues|getAllValues} which only returns
 * entries that point to the most current version of a referencing object.
 *
 * This function is only useful if the reverse map is for referencing objects that are
 * *versioned*. If it is called for an unversioned referencing object type, where the
 * reverse map has no entries for ID hashes (the 2nd hash is empty), it throws a `Error`.
 *
 * The function takes the results returned by
 * {@link reverse-map-query.module:ts.getAllValues|reverse-map-query.getAllValues} and uses the
 * referencing object ID hashes (2nd reverse map column) to load the version maps for those
 * objects. It then checks if any of the concrete version hashes for each ID hash is the most
 * current version of that object. It returns only those concrete object hashes for which this
 * is the case.
 *
 * The original use case for this function is checking access rights: Both
 * {@link Access|Access} and {@link Group|Group} objects are versioned, and both only
 * grant access through the latest version. If a {@link Person|Person} once was member of a
 * group but is not a member in the latest version of the group they should not get access.
 * Similar for Access objects which revoke a previously granted right.
 * @static
 * @async
 * @param {SHA256Hash|SHA256IdHash} fromHash - Object owning the reverse map to query. **For
 * versioned objects this must be an ID hash.**
 * @param {boolean} fromHashIsIdHash - The name of the reverse map file includes an identifier
 * letter depending on if the reverse map belongs to a versioned object ("I") or not ("H").
 * @param {OneVersionedObjectTypeNames} toType - The specific reverse map from `idHash` back to
 * any object of this type with a hash link to `idHash` or one of the concrete versions
 * @param {number} [createdAfter] - Optional timestamp: The most current object is included
 * into the final result only if it has a version map timestamp *after* this time
 * @returns {Promise<HashAndIdHashAndTimestamp[]>} Returns an array of triples of hash, ID hash
 * and timestamp of the latest version of versioned objects referencing the object the reverse
 * map is for. **Note** that this function guarantees that there always are ID hashes, since it
 * throws a `Error` if invoked for unversioned object type reverse maps.
 * @throws {Error} Throws an error if the given 2nd parameter `toType` is not a versioned object
 * type (only versioned objects can have a "most current" version)
 */
export async function getAllValuesLinkingMostCurrent<T extends OneVersionedObjectTypeNames>(
    fromHash: SHA256Hash<HashTypes> | SHA256IdHash,
    fromHashIsIdHash: boolean,
    toType: T,
    createdAfter?: number
): Promise<Array<HashAndIdHashAndTimestamp<OneVersionedObjectInterfaces[T]>>> {
    if (!isVersionedObjectType(toType)) {
        throw createError('RMQ-AVMC1', {fromHash, toType});
    }

    const values = await getAllValues<T>(fromHash, fromHashIsIdHash, toType);

    return await filterNonCurrentLinks<OneObjectInterfaces[T]>(values, createdAfter);
}

/**
 * Reads the given reverse map and returns the data in a 1:N hash to hashes form. It collects
 * the fromHash,toIdHash,toHash tuples where fromHash can occur many times. It puts all toHash
 * and toIdHash values for the same fromHash key into an array for that fromHash. An unversioned
 * object's reverse map will contain only a single hash (key) because there are no other
 * versions. A versioned object will have an entry for each version.
 *
 * A non-existent map file is not an error, it simply means no object references the one the
 * given reverse map is for.
 *
 * The given reverse map filename is checked against the expected pattern for these files, which is
 *   Hash-of-object-the-map-is-for.[H|I].ReferencingOneObjectTypeName
 * and a `Error` is thrown if the pattern does not fit.
 * @static
 * @async
 * @param {SHA256Hash|SHA256IdHash} fromHash - Object owning the reverse map to query. **For
 * versioned objects this must be an ID hash.**
 * @param {boolean} fromHashIsIdHash - The name of the reverse map file includes an identifier
 * letter depending on if the reverse map belongs to a versioned object ("I") or not ("H").
 * @param {OneVersionedObjectTypeNames} toType - The specific reverse map from `idHash` back to
 * any object of this type with a hash link to `idHash` or one of the concrete versions
 * @returns {Promise<Map<SHA256Hash, ReverseMapEntry[]>>} Returns a Map object where the
 * keys are object hashes of all object versions the given map is for (exactly one for the reverse
 * map for an unversioned object). The values are arrays of pairs of {@link ReverseMapEntry}
 * objects.
 */
export function getAllEntries<T extends OneObjectTypeNames>(
    fromHash: SHA256Hash<HashTypes> | SHA256IdHash,
    fromHashIsIdHash: boolean,
    toType: T
): Promise<Map<SHA256Hash<HashTypes>, Array<ReverseMapEntry<OneObjectInterfaces[T]>>>> {
    async function getEntries(): Promise<
        Map<SHA256Hash<HashTypes>, Array<ReverseMapEntry<OneObjectInterfaces[T]>>>
    > {
        if (!/[0-9a-f]{64}\.[I|H]\.\w+/.test(mapName)) {
            throw createError('RMQ-AE1', {mapName});
        }

        let mapData;

        try {
            mapData = await readUTF8TextFile(mapName, 'reverse-maps');
        } catch (err) {
            if (err.name === 'FileNotFoundError') {
                return new Map();
            }

            throw err;
        }

        const from1HashToNTargets = createArrayValueMap<
            SHA256Hash<HashTypes>,
            ReverseMapEntry<OneObjectInterfaces[T]>
        >();

        mapData
            .slice(0, -1) // Remove the final newline character
            .split('\n')
            .forEach(entry => {
                const hasToIdHash = entry.charAt(65) === ',';

                // Exactly three hashes, 1st is the map key, 2nd + 3rd are the map value
                // The 2nd hash (ID hash) can be '' for undefined
                const revMapEntry = {
                    fromHash: ensureHash(substrForceMemCopy(entry, 0, 64)),
                    toIdHash: hasToIdHash
                        ? undefined
                        : ensureIdHash(substrForceMemCopy(entry, 65, 64)),
                    toHash: ensureHash<OneObjectInterfaces[T]>(
                        substrForceMemCopy(entry, hasToIdHash ? 66 : 130, 64)
                    )
                } as ReverseMapEntry<OneObjectInterfaces[T]>;

                // For versioned objects this can be the ID hash or any of the hashes of the
                // concrete versions, depending on what the referencing object linked to. For
                // unversioned objects this will always be the same as the "fromHash" given to
                // the function.
                from1HashToNTargets.add(revMapEntry.fromHash, revMapEntry);
            });

        return from1HashToNTargets.mapObj;
    }

    const mapName = `${fromHash}.${fromHashIsIdHash ? 'I' : 'H'}.${toType}`;

    return serializeWithType('ReverseMap ' + mapName, getEntries);
}
