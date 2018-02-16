// @flow
'use strict';

/**
 * This module provides functions that let a caller check if a person identified by the SHA-256
 * of the Person hash has access to a ONE object.
 *
 * Access checks are only necessary for network access - i.e. for Chum exchanges. Locally the
 * owner of the instance has full access, they control the device and the storage anyway. That
 * means this module is specifically made for Chum exchanges between instances.
 *
 * Access checks have multiple parts, of which this module only does one - a check against the
 * given Person hash. Authentication has to happen elsewhere, when a Person hash gets here that
 * step is presumed to have succeeded, otherwise there would be no point calling this module.
 *
 * There are three functions, and they are used in that sequence during a Chum exchange:
 *
 * 1. `findAccessibleAccessObjHashes` finds all <i>versioned</i> ONE objects that a given Person
 * hash has access to. Unversioned objects, CLOBs and BLOBs don't have any direct access rights
 * associated with them, they gain them from the versioned objects that link to them (by SHA-256)
 *
 * 2. `hasAccess` returns true or false to verify that a given Person hash has the right to
 *    access a given object (both identified by concrete non-ID hashes)
 *
 * 3. `hasPathAccess` returns true or false to verify that a given Person hash has the right to
 *    access a given unversioned object, CLOB or BLOB because access is granted through a
 *    versioned object higher up in the tree of linked objects, given by a concrete path through
 *    the tree (we won't bother to go look for a possible path here)
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {SHA256Hash} from './object-recipes';
import type {HashAndIdHashAndTimestamp} from './reverse-map-query';

const ReverseMapQuery = require('./reverse-map-query.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isHash = require('./type-checks.js').isHash;

/**
 * String constants for {@link SetAccessParam}'s `mode` parameter.
 * @type {{REPLACE: 'replace', ADD: 'add'}}
 */
module.exports.SET_ACCESS_MODE = {
    REPLACE: 'replace',
    ADD: 'add'
};

/**
 * This internal helper function takes an ID Person hash and returns the hashes of the Access
 * objects for that person.
 * @private
 * @param {SHA256Hash} personIdHash
 * @returns {Promise.<Map<SHA256Hash,Array.<number|SHA256Hash>>>} Hashes of Access objects and their
 * ID hash and creation timestamp according to their ID object's version map. Map key: Access
 * object hash, Map value: [timestamp, Access object ID hash]
 */
const findAccessObjHashes = async function (
    personIdHash: SHA256Hash
): Promise<Map<SHA256Hash, [number, SHA256Hash]>> {
    // Reverse maps are stored in their own directory and follow this naming schema, where the
    // hash component shows which object (or objects, for versioned objects) they are for, the
    // the final component (here "Access") shows which type of object has a link to the object
    // identified by the hash.
    const personAccessReverseMapName: string = personIdHash + '.I.to.Access';
    const personGroupReverseMapName: string = personIdHash + '.I.to.Group';

    // Look for groups that include the person, include those groups in the Access obj. search
    let groupHashes: Array<HashAndIdHashAndTimestamp>;

    try {
        // Group objects are versioned ONE objects, and only the most current version grants any
        // rights. Previous versions only record history.
        groupHashes = await ReverseMapQuery.getAllValuesLinkingMostCurrent(
            personGroupReverseMapName
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // Key: Access object hash
    // Value: [timestamp, Access object ID hash]
    const accessHashes: Map<SHA256Hash, [number, SHA256Hash]> = new Map();

    let accessHashesFromGroups: Array<Array<HashAndIdHashAndTimestamp>>;

    try {
        // 1) Hashes from Access objects referencing the Person ID object directly. There is only
        //    one reverse map to check, the one for the Person ID.
        const directAccess: Array<HashAndIdHashAndTimestamp> = await ReverseMapQuery.getAllValuesLinkingMostCurrent(
            personAccessReverseMapName
        );

        directAccess.forEach(
            ({hash, idHash, timestamp}) => accessHashes.set(hash, [timestamp, idHash])
        );

        // 2) Hashes from Access objects referencing Group objects that reference the Person ID.
        //    There are as many reverse maps to check as there are (current) Group objects
        //    referencing the Person ID.
        accessHashesFromGroups = await Promise.all(
            groupHashes.map(({idHash: groupIdHash}: HashAndIdHashAndTimestamp) =>
                ReverseMapQuery.getAllValuesLinkingMostCurrent(groupIdHash + '.I.to.Access')
            )
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    accessHashesFromGroups
    .reduce((prev, curr) => prev.concat(curr), [])  // Can be empty => needs initial value
    .forEach(({hash, idHash, timestamp}) => accessHashes.set(hash, [timestamp, idHash]));

    return accessHashes;
};

/**
 * This function returns an array of Access object hashes that set a positive Access right for
 * the given user - either directly or through a group membership. It only looks at the most
 * current version of the versioned Access object. By specifying a cutoff timestamp you can
 * limit the returned hashes to Access objects created after the given time (by timestamp entry
 * in the Access object's version map).
 * @param {SHA256Hash} personIdHash The ID hash of a Person object
 * @param {number} [cutoffTimestamp] Optional timestamp: Only include Access objects with a
 * version map timestamp <i>after</i> this time
 * @returns {Promise.<Map<SHA256Hash,Array.<number|SHA256Hash>>>} Hashes of Access objects and their
 * ID hash and creation timestamp according to their ID object's version map. Map key: Access
 * object hash, Map value: [timestamp, Access object ID hash]
 */
module.exports.findAccessibleAccessObjHashes = async function (
    personIdHash: SHA256Hash,
    cutoffTimestamp?: number
): Promise<Map<SHA256Hash, [number, SHA256Hash]>> {
    // TODO include Access object ID hash in result

    if (!isHash(personIdHash)) {
        throw new TypeError('Invalid "personIdHash" parameter: ' + String(personIdHash));
    }

    try {
        // The silly-looking "await" enables the try/catch for the promise
        return await findAccessObjHashes(personIdHash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};
