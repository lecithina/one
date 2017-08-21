// @flow
'use strict';

/**
 * System-internal reverse maps are used to search backwards (upwards) in the ONE object tree.
 * It is easy to follow the links in objects to find a leave node, but to go the other way and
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
 * targetObjHash,referencingObjHash
 * targetObjHash,referencingObjHash
 * targetObjHash,referencingObjHash
 * ...
 * ```
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {SHA256Hash} from './object-recipes';

const StorageBase = require('./system/storage-base.js');

/**
 * Reads the given reverse map and returns only the <i>values</i> as a flat array. It collects
 * the fromHash,toHash pairs where fromHash can occur many times in versioned objects - but only
 * once in unversioned ones. It collects all toHash values into a flat array (it concatenates
 * the values for all versions of an object for a versioned object reverse map, for an
 * unversioned one there is only one key to begin with).
 * @param {string} mapName The filename of the reverse map
 * @returns {Promise.<Array.<SHA256Hash>>} Returns an array of hashes of objects referencing the
 * object(s) the reverse map is for.
 */
module.exports.allValues = async function (mapName: string): Promise<Array<SHA256Hash>> {
    let mapData: string;

    try {
        mapData = await StorageBase.readUTF8TextFile(mapName, 'ReverseMap');
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    return mapData
    .slice(0, -1)  // remove the final newline character
    .split('\n')
    .map((line: string) => line.substr(-64));
};

/**
 * Reads the given reverse map and returns the data in a 1:N hash to hashes form. It collects
 * the fromHash,toHash pairs where fromHash can occur many times. It puts all toHash values for
 * the same fromHash keys into an array for that from Hash. An unversioned object's reverse map
 * will contain only a single hash (key) because there are no other versions. A versioned object
 * will have an entry for each version.
 * @param {string} mapName The hash and filename of the map to be loaded
 * @returns {Promise.<Map.<SHA256Hash, Array.<SHA256Hash>>>} Returns a Map object where the
 * keys are object hashes of object versions under the ID hash the given map is for and the
 * values are arrays of hashes referencing the object the given reverse map is for.
 */
module.exports.allEntries = async function (
    mapName: string
): Promise<Map<SHA256Hash, Array<SHA256Hash>>> {
    let mapData: string;

    try {
        mapData = await StorageBase.readUTF8TextFile(mapName, 'ReverseMap');
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    const from1HashToNTargets: Map<SHA256Hash, Array<SHA256Hash>> = new Map();

    mapData
    .slice(0, -1)  // remove the final newline character
    .split('\n')
    .forEach((line: string) => {
        // At the end we need to  "convince" Flow to accept our unproven ASSUMPTION that the line
        // splits into two SHA-256 hashes
        const [fromHash, toHash]: [SHA256Hash, SHA256Hash] = (line.split(','): any);

        const targetsArray: ?SHA256Hash[] = from1HashToNTargets.get(fromHash);

        if (targetsArray) {
            targetsArray.push(toHash);
        } else {
            from1HashToNTargets.set(fromHash, [toHash]);
        }
    });

    return from1HashToNTargets;
};
