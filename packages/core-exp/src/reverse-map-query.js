// @flow
'use strict';

/**
 * Map name pattern:
 *
 *     [H|I].${id-hash}.to.${type}
 *
 * The leading character "H" (for "Hash") indicates that this is a map for an unversioned
 * (single) object, the "I" (for "ID hash") shows it is for a versioned object (with many objects).
 *
 * ```
 * targetObjHash,referencingObjHash;targetObjHash,referencingObjHash;...
 * ```
 *
 * System-internal reverse maps for referenced objects will have an additional property (in
 * first place) called "object". It contains the ID-hash of the object they belong to, and their
 * name is not based on the entirety of the file, but on the <i>empty</i> map file without any
 * data items. The name (hash) remains the same independent of what data is added to those maps.
 * These maps are found using
 * 1) the ID-hash of the object they belong to, in combination with
 * 2) their target type - the type of the object referencing one of the objects this map is for.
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
 * @param {string} mapName The filename of the map to be loaded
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
 * will contain only a single hash because there are no other versions.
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
        const fromHash: SHA256Hash = line.substr(0, 64);
        const toHash: SHA256Hash = line.substr(-64);

        const targetsArray: ?SHA256Hash[] = from1HashToNTargets.get(fromHash);

        if (targetsArray) {
            targetsArray.push(toHash);
        } else {
            from1HashToNTargets.set(fromHash, [toHash]);
        }
    });

    return from1HashToNTargets;
};
