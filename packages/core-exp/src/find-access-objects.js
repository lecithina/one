// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

import type {HashAndIdHashAndTimestamp} from './reverse-map-query.js';
import type {AccessObj, IdAccessObj, ReferenceToIdObj} from './core-types.js';

import {flat} from './util/function.js';
import {getAllValuesLinkingMostCurrent} from './reverse-map-query.js';
import {isHash} from './util/type-checks.js';

/**
 * This function checks if an Access[Mutable] object grants access to a given Person ID object
 * - directly, if the Person ID hash is included (easy)
 * - indirectly, if a Person ID hash is included in a group whose ID hash is included in the
 * Access object.
 * @static
 * @async
 * @param {SHA256Hash} personIdHash
 * @param {(AccessObj|IdAccessObj)} accessObj
 * @returns {Promise<boolean>} Returns `true` if the given Access object grants access to the
 * given Person ID, `false` otherwise
 */
async function isAccessObjectForPerson (
    personIdHash: SHA256Hash,
    accessObj: $ReadOnly<AccessObj | IdAccessObj>
): Promise<boolean> {
    if (accessObj.person.some((idRef: ReferenceToIdObj): boolean => idRef.idHash === personIdHash)) {
        return true;
    }

    const groupHashes: Array<HashAndIdHashAndTimestamp> = await getAllValuesLinkingMostCurrent(
        personIdHash + '.I.to.Group'
    );

    for (const {idHash}: HashAndIdHashAndTimestamp of groupHashes) {
        if (accessObj.group.some((idRef: ReferenceToIdObj): boolean => idRef.idHash === idHash)) {
            return true;
        }
    }

    return false;
}

/**
 * This function takes a group ID hash and returns an array of all
 * {@link AccessObj|Access[Mutable] objects} granting access to that group (and through it to
 * its members). It only uses the most current version of the group object.
 * @static
 * @async
 * @param {SHA256Hash} groupIdHash
 * @returns {Promise<Array<HashAndIdHashAndTimestamp>>} Array of `{hash, idHash, timestamp}`
 * objects
 */
async function findForGroup (
    groupIdHash: SHA256Hash
): Promise<Array<HashAndIdHashAndTimestamp>> {
    return [
        ...(await getAllValuesLinkingMostCurrent(
            groupIdHash + '.I.to.Access'
        )),
        ...(await getAllValuesLinkingMostCurrent(
            groupIdHash + '.I.to.AccessMutable'
        )),
        ...(await getAllValuesLinkingMostCurrent(
            groupIdHash + '.I.to.IdAccess'
        ))
    ];
}

/**
 * This function returns an array of Access object hashes that set a positive Access right for
 * the given user - either directly or through a group membership. It only looks at the most
 * current version of the versioned Access object. By specifying a cutoff timestamp you can
 * limit the returned hashes to Access objects created after the given time (by timestamp entry
 * in the Access object's version map).
 * @static
 * @async
 * @param {SHA256Hash} personIdHash - The ID hash of a Person object
 * @param {number} [createdAfter] - Optional numeric timestamp to only list Access objects created
 * later than this if they are of type `Access`, i.e. they point to an immutable graph without
 * ID object links. The timestamp is not used for access objects of type 'AccessMutable', since
 * we don't know if a new version was created later than `timestamp` for any ID object link in
 * the graph.
 * @returns {Promise<Array<HashAndIdHashAndTimestamp>>} Array of `{hash, idHash, timestamp}`
 * objects
 */
async function findForPerson (
    personIdHash: SHA256Hash,
    createdAfter?: number
): Promise<Array<HashAndIdHashAndTimestamp>> {
    if (!isHash(personIdHash)) {
        throw new TypeError('Invalid "personIdHash" parameter: ' + String(personIdHash));
    }

    // NOTE: Reverse map naming is explained in reverse-map-updater.js (names are used below)

    try {
        // ACCESS OBJECT HASHES GRANTING ACCESS TO GROUPS (that the Person is a member of)
        // Two steps: From Person => Group, then from *each* Group => Access (objects)
        // Group objects are versioned ONE objects, and only the most current version grants any
        // rights. Previous versions only record history. Look for groups that include the
        // person, include those groups in the Access obj. search.
        const groupHashes: Array<HashAndIdHashAndTimestamp> = await getAllValuesLinkingMostCurrent(
            personIdHash + '.I.to.Group'
        );

        // Hashes from Access objects referencing Group objects that reference the Person ID.
        // There are as many reverse maps to check as there are (current) Group objects
        // referencing the Person ID.
        const accessHashesFromGroups: Array<Array<HashAndIdHashAndTimestamp>> = await Promise.all(
            groupHashes.map(
                ({idHash: groupIdHash}: HashAndIdHashAndTimestamp) => findForGroup(groupIdHash)
            )
        );

        // ACCESS OBJECT HASHES GRANTING ACCESS TO THE PERSON
        // One step: From Person => Access (objects)
        // Hashes from Access objects referencing the Person ID object directly. There is only
        // one reverse map to check, the one for the Person ID. Only (reverse) links to Access
        // objects that are the most recent version of their Access ID object may be used!
        const accessHashesForPerson: Array<HashAndIdHashAndTimestamp> = await Promise.all([
            ...(await getAllValuesLinkingMostCurrent(
                // Reverse map naming is explained in reverse-map-updater.js
                // "Access" points to an immutable graph (without ID hash links) so we can use
                // the Access object's timestamp as upper limit creation date of the whole graph
                personIdHash + '.I.to.Access', createdAfter
            )),
            ...(await getAllValuesLinkingMostCurrent(
                // Reverse map naming is explained in reverse-map-updater.js
                personIdHash + '.I.to.AccessMutable'
            )),
            ...(await getAllValuesLinkingMostCurrent(
                // Reverse map naming is explained in reverse-map-updater.js
                personIdHash + '.I.to.IdAccess'
            ))
        ]);

        return [
            ...accessHashesForPerson,
            ...flat(accessHashesFromGroups)
        ];
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
}

export {
    isAccessObjectForPerson,
    findForGroup,
    findForPerson
};
