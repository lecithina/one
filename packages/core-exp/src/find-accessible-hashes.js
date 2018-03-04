// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {HashAndIdHashAndTimestamp} from './reverse-map-query';

const ReverseMapQuery = require('./reverse-map-query.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isHash = require('./type-checks.js').isHash;

/**
 * This internal helper function takes an ID Person hash and returns the hashes of the Access
 * objects for that person.
 * @private
 * @param {SHA256Hash} personIdHash
 * @param {number} [cutoffTimestamp] Optional timestamp: Only include Access objects with a
 * version map timestamp <i>after</i> this time
 * @returns {Promise.<Array<HashAndIdHashAndTimestamp>>} Hashes of Access objects and their
 * ID hash and creation timestamp according to their ID object's version map. Map key: Access
 * object hash, Map value: [timestamp, Access object ID hash]
 */
const findAccessObjHashes = async function (
    personIdHash: SHA256Hash,
    cutoffTimestamp?: number
): Promise<Array<HashAndIdHashAndTimestamp>> {
    let accessHashesFromGroups: Array<Array<HashAndIdHashAndTimestamp>>;

    try {
        // ACCESS OBJECT HASHES GRANTING ACCESS TO GROUPS (that the Person is a member of)
        // Two steps: From Person => Group, then from *each* Group => Access (objects)
        // Group objects are versioned ONE objects, and only the most current version grants any
        // rights. Previous versions only record history. Look for groups that include the
        // person, include those groups in the Access obj. search.
        const groupHashes: Array<HashAndIdHashAndTimestamp> = await ReverseMapQuery.getAllValuesLinkingMostCurrent(
            // Naming is explained in reverse-map-updater.js
            personIdHash + '.I.to.Group'
        );

        // Hashes from Access objects referencing Group objects that reference the Person ID.
        // There are as many reverse maps to check as there are (current) Group objects
        // referencing the Person ID.
        accessHashesFromGroups = await Promise.all(
            groupHashes.map(({idHash: groupIdHash}: HashAndIdHashAndTimestamp) =>
                ReverseMapQuery.getAllValuesLinkingMostCurrent(
                    groupIdHash + '.I.to.Access',
                    cutoffTimestamp
                )
            )
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    let accessHashes: Array<HashAndIdHashAndTimestamp>;

    try {
        // ACCESS OBJECT HASHES GRANTING ACCESS TO THE PERSON
        // One step: From Person => Access (objects)
        // Hashes from Access objects referencing the Person ID object directly. There is only
        // one reverse map to check, the one for the Person ID. Only (reverse) links to Access
        // objects that are the most recent version of their Access ID object may be used!
        accessHashes = await ReverseMapQuery.getAllValuesLinkingMostCurrent(
            // Naming is explained in reverse-map-updater.js
            personIdHash + '.I.to.Access',
            cutoffTimestamp
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }


    return [
        ...accessHashes,
        ...accessHashesFromGroups.reduce((prev, curr) => prev.concat(curr), [])
    ];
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
 * @returns {Promise.<Map.<SHA256Hash,Array.<(number|SHA256Hash)>>>} Hashes of Access objects and
 * their ID hash and creation timestamp according to their ID object's version map. Map key: Access
 * object hash, Map value: [timestamp, Access object ID hash]
 */
module.exports.find = async function (
    personIdHash: SHA256Hash,
    cutoffTimestamp?: number
): Promise<Array<HashAndIdHashAndTimestamp>> {
    // TODO include Access object ID hash in result

    if (!isHash(personIdHash)) {
        throw new TypeError('Invalid "personIdHash" parameter: ' + String(personIdHash));
    }

    try {
        // The silly-looking "await" enables the try/catch for the promise
        return await findAccessObjHashes(personIdHash, cutoffTimestamp);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};
