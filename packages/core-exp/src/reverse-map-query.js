// @flow
'use strict';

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
 * object <i>which contains the map of Mailbox objects linking to it</i>. It was updated each
 * time a(ny) Mailbox object was written that contained a link to this Email object. There will
 * be other reverse map files for other types of objects linking to the Email object.
 *
 * Map name pattern:
 *
 *     ${id-hash}.[H|I].to.${type}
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
 * ```
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {ReverseMapEntry} from './reverse-map-updater';
import type {VersionMapEntry} from './storage';
import type {Void} from './type-checks';

/**
 * A concrete version hash of a versioned object identified by an ID hash, and the timestamp of
 * version map entry creation for that concrete hash.
 * @typedef {Object} HashAndIdHashAndTimestamp
 * @property {SHA256Hash} hash
 * @property {SHA256Hash} idHash
 * @property {number} timestamp
 */
export type HashAndIdHashAndTimestamp = {|
    hash: SHA256Hash,
    idHash: SHA256Hash,
    timestamp: number
|};

const StorageBase = require('./system/storage-base.js');
const VersionMapQuery = require('./version-map-query.js');

const ensureHash = require('./type-checks.js').ensureHash;

/**
 * Reads the given reverse map and returns only the <i>values</i> as a flat array. It collects
 * the fromHash,toHash pairs where fromHash can occur many times in versioned objects - but only
 * once in unversioned ones. It collects all toHash values into a flat array (it concatenates
 * the values for all versions of an object for a versioned object reverse map, for an
 * unversioned one there is only one key to begin with).
 *
 * A non-existent map file is not an error, it simply means no object references the one the
 * given reverse map is for.
 *
 * The given reverse map filename is checked against the expected pattern for these files, which is
 *   Hash-of-object-the-map-is-for.[H|I].to.ReferencingOneObjectTypeName
 * and a `TypeError` is thrown if the pattern does not fit.
 *
 * @param {string} mapName The filename of the reverse map
 * @returns {Promise.<Array.<Array.<SHA256Hash>>>} Returns an array of pairs of hashes and ID
 * hashes (undefined for unversioned object hashes) of objects referencing the object(s) the
 * reverse map is for. If the map file does not exist an empty array is returned.
 */
module.exports.getAllValues = async function (
    mapName: string
): Promise<Array<ReverseMapEntry>> {
    if (!/[0-9a-f]{64}\.[I|H]\.to\.\w+/.test(mapName)) {
        throw new TypeError(`The given map filename "${mapName}" is an invalid reverse map name`);
    }

    let mapData: string;

    try {
        mapData = await StorageBase.readUTF8TextFile(mapName, 'reverse-maps');
    } catch (err) {
        if (err.name === 'FileNotFoundError') {
            return [];
        }

        err.stack += (new Error()).stack;
        throw err;
    }

    // DUPLICATES: Since the map key (fromHash) is left out of the result there may be duplicates.
    // Removal of duplicates is achieved by using a Map toHash => toIdHash, which prevents
    // duplicate toHash, and since the ID hash should be the same for any given object hash
    // we can simply ignore it for the purpose of duplicate removal.
    // Incidentally our Array of array-pairs is perfectly suited to be used to create exactly
    // the Map we need, and below to turn the Map back into the array of pairs, now free of dupes.
    // The original sequence of entries is maintained because the Map object preserves the
    // insertion order.
    return mapData
    .slice(0, -1)  // Remove the final newline character
    .split('\n')
    // Exactly three hashes, 2nd can be '' for undefined
    .map((line: string) => line.split(','))
    .map(([fromHash, toIdHash, toHash]) => ({
        fromHash: ensureHash(fromHash),
        toHash: ensureHash(toHash),
        toIdHash: toIdHash === '' ? undefined : ensureHash(toIdHash)
    }));
};

const getAllValues = module.exports.getAllValues;

/**
 * This function takes {@link ReverseMapEntry} entries found in a reverse map and filters out those
 * where the hash is not the most current version of the versioned object identified by the
 * ID hash. If there is any entry without an ID hash a `TypeError` is thrown.
 * This function only works for reverse maps pointing to versioned objects, since it reads the
 * version maps.
 * @private
 * @param {Array.<ReverseMapEntry>} values The raw values of a reverse map (hash and ID hash pairs)
 * @param {number} [createdAfter] Optional timestamp: The most current object is included
 * into the final result only if it has a version map timestamp <i>after</i> this time
 * @returns {Array.<HashAndIdHashAndTimestamp>} Array of triples hash, ID hash and a creation
 * timestamp. Both the hashes as well as the ID hashes will be unique by themselves, because
 * there will be only and exactly one concrete object hash for any given ID hash.
 */
const filterNonCurrentLinks = async function (
    values: Array<ReverseMapEntry>,
    createdAfter?: number
): Promise<Array<HashAndIdHashAndTimestamp>> {
    // STEP 1 -- Preparation: Transform the array of reverse map entries to get a Map

    // This Map is used to group reverse map entries by ID hash. Key: An ID hash, Value: Set of
    // hashes (versions) for the ID hash for which there are entries in the reverse map
    const idHashesMap: Map<SHA256Hash, Set<SHA256Hash>> = new Map();

    values.forEach(({fromHash, toHash, toIdHash}: ReverseMapEntry) => {
        if (typeof toIdHash !== 'string') {
            throw new TypeError('This reverse map is not for a versioned object');
        }

        // We have to keep ALL hashes per ID hash: "Latest version", i.e. last entry in the
        // version map, does NOT mean it also has to be the last entry in the ReverseMap
        // (provided all versions link to the object the current reverse map is for).
        // Version maps can have duplicates while reverse maps don't. This means an old version
        // that once had a link might have been superseded by one that didn't, but was later
        // made the most current version again. This would leave the version that didn't have a
        // link as the last entry in the reverse map, and the entry pointing to the actually
        // most current version an earlier one.
        const hashesSet: Void<Set<SHA256Hash>> = idHashesMap.get(toIdHash);

        if (hashesSet instanceof Set) {
            hashesSet.add(toHash);
        } else {
            idHashesMap.set(toIdHash, new Set([toHash]));
        }
    });

    // STEP 2 -- For each ID hash find the latest version hash

    try {
        // The raw result will be one entry per ID hash with empty (undefined) items whenever the
        // reverse links don't point to the latest version of the referencing versioned object
        const rawResults: Array<Void<HashAndIdHashAndTimestamp>> = await Promise.all(
            [...idHashesMap.keys()]
            .map(async (idHash: SHA256Hash): Promise<Void<HashAndIdHashAndTimestamp>> => {
                const {timestamp, objHash}: VersionMapEntry = await VersionMapQuery.getNthEntry(
                    idHash
                );

                if (typeof createdAfter !== 'number' || timestamp > createdAfter) {
                    const hashesSet: Void<Set<SHA256Hash>> = idHashesMap.get(idHash);

                    if (hashesSet instanceof Set && hashesSet.has(objHash)) {
                        return {
                            hash: objHash,
                            idHash,
                            timestamp
                        };
                    }
                }
            })
        );

        // Filter all reverse map entries for ID hashes where that ID object's latest version does
        // not link to the object the current reverse map is for.
        // filter(Boolean) is a special Flow hack - the only array filter(...) Flow accepts for type
        // refinement of array elements (and it only allows undefined or null but not `false`
        // itself for falsy values!).
        return rawResults.filter(Boolean);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * Frontend to {@link module:reverse-map-query.getAllValues|getAllValues} which only returns
 * entries that point to the most current version of a referencing object.
 *
 * This function is only useful if the reverse map is for referencing objects that are
 * <i>versioned</i>. If it is called for an unversioned referencing object type, where the
 * reverse map has no entries for ID hashes (the 2nd hash is empty), it throws a `TypeError`.
 *
 * The function takes the results returned by
 * {@link module:reverse-map-query.getAllValues|getAllValues} and uses the referencing object ID
 * hashes (2nd reverse map column) to load the version maps for those objects. It then checks if
 * any of the concrete version hashes for each ID hash is the most current version of that object.
 * It returns only those concrete object hashes for which this is the case.
 *
 * The original use case for this function is checking access rights: Both
 * {@link AccessObj|Access} and {@link GroupObj|Group} objects are versioned, and both only
 * grant access through the latest version. If a {@link PersonObj|Person} once was member of a
 * group but is not a member in the latest version of the group they should not get access.
 * Similar for Access objects which revoke a previously granted right.
 *
 * @param {string} mapName The filename of the reverse map
 * @param {number} [createdAfter] Optional timestamp: The most current object is included
 * into the final result only if it has a version map timestamp <i>after</i> this time
 * @returns {Promise.<Array.<HashAndIdHashAndTimestamp>>} Returns an array of pairs of hashes and
 * ID hashes of versioned objects referencing the object(s) the reverse map is for. Note that this
 * function guarantees that there always are ID hashes, since it throws a `TypeError` if invoked
 * for unversioned object type reverse maps.
 */
module.exports.getAllValuesLinkingMostCurrent = async function (
    mapName: string,
    createdAfter?: number
): Promise<Array<HashAndIdHashAndTimestamp>> {
    try {
        const values: Array<ReverseMapEntry> = await getAllValues(mapName);

        // The silly-looking "await" enables the try/catch for this promise
        return await filterNonCurrentLinks(values, createdAfter);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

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
 *   Hash-of-object-the-map-is-for.[H|I].to.ReferencingOneObjectTypeName
 * and a `TypeError` is thrown if the pattern does not fit.
 *
 * @param {string} mapName The filename of the reverse map to be loaded
 * @returns {Promise.<Map.<SHA256Hash, Array.<Array.<SHA256Hash>>>>} Returns a Map object where the
 * keys are object hashes of all object versions the given map is for (exactly one for the reverse
 * map for an unversioned object). The values are arrays of pairs of hashes and ID hashes
 * (undefined for unversioned object hashes) referencing the object the given reverse map is for.
 */
module.exports.getAllEntries = async function (
    mapName: string
): Promise<Map<SHA256Hash, Array<ReverseMapEntry>>> {
    if (!/[0-9a-f]{64}\.[I|H]\.to\.\w+/.test(mapName)) {
        throw new TypeError(`The given map filename "${mapName}" is an invalid reverse map name`);
    }

    let mapData: string;

    try {
        mapData = await StorageBase.readUTF8TextFile(mapName, 'reverse-maps');
    } catch (err) {
        if (err.name === 'FileNotFoundError') {
            return new Map();
        }

        err.stack += (new Error()).stack;
        throw err;
    }

    const from1HashToNTargets: Map<SHA256Hash, Array<ReverseMapEntry>> = new Map();

    mapData
    .slice(0, -1)  // Remove the final newline character
    .split('\n')
    .forEach((line: string) => {
        // Exactly three hashes, 1st is the map key, 2nd + 3rd are the map value
        // The 2nd hash (ID hash) can be '' for undefined
        const [part1, part2, part3] = line.split(',');
        const fromHash = ensureHash(part1);
        const toIdHash = ensureHash(part2);
        const toHash = ensureHash(part3);

        const targetsArray: Void<Array<ReverseMapEntry>> = from1HashToNTargets.get(fromHash);

        const mapValue: ReverseMapEntry = {
            fromHash: fromHash,
            toHash: toHash,
            toIdHash: toIdHash === '' ? undefined : toIdHash
        };

        if (targetsArray) {
            targetsArray.push(mapValue);
        } else {
            // Value: Array of arrays (pair of values in an array)
            from1HashToNTargets.set(fromHash, [mapValue]);
        }
    });

    return from1HashToNTargets;
};
