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

import type {Access, IdAccess, Person} from './recipes';
import type {HashAndIdHashAndTimestamp} from './reverse-map-query';
import {getAllValuesLinkingMostCurrent} from './reverse-map-query';
import {concatArrays, flat} from './util/function';
import type {SHA256IdHash} from './util/type-checks';

/**
 * This function checks if an Access object grants access to a given Person ID object
 * - directly, if the Person ID hash is included (easy)
 * - indirectly, if a Person ID hash is included in a group whose ID hash is included in the
 * Access object.
 * @static
 * @async
 * @param {SHA256IdHash} personIdHash
 * @param {(Access|IdAccess)} accessObj
 * @returns {Promise<boolean>} Returns `true` if the given Access object grants access to the
 * given Person ID, `false` otherwise
 */
export async function isAccessObjectForPerson(
    personIdHash: SHA256IdHash<Person>,
    accessObj: Readonly<Access | IdAccess>
): Promise<boolean> {
    if (accessObj.person.some(idRef => idRef === personIdHash)) {
        return true;
    }

    const groupHashes = await getAllValuesLinkingMostCurrent(personIdHash, true, 'Group');

    for (const {idHash} of groupHashes) {
        if (accessObj.group.some(idRef => idRef === idHash)) {
            return true;
        }
    }

    return false;
}

/**
 * This function takes a group ID hash and returns an array of all
 * {@link Access} objects} granting access to that group (and through it to
 * its members). It only uses the most current version of the group object.
 * @static
 * @async
 * @param {SHA256Hash} groupIdHash
 * @returns {Promise<HashAndIdHashAndTimestamp[]>} Array of `{hash, idHash, timestamp}`
 * objects
 */
export async function findAccessObjsForGroup(
    groupIdHash: SHA256IdHash
): Promise<Array<HashAndIdHashAndTimestamp<Access>>> {
    return await getAllValuesLinkingMostCurrent(groupIdHash, true, 'Access');
}

/**
 * This function takes a group ID hash and returns an array of all
 * {@link IdAccess} objects} granting access to that group (and through it to
 * its members). It only uses the most current version of the group object.
 * @static
 * @async
 * @param {SHA256Hash} groupIdHash
 * @returns {Promise<HashAndIdHashAndTimestamp[]>} Array of `{hash, idHash, timestamp}`
 * objects
 */
export async function findIdAccessObjsForGroup(
    groupIdHash: SHA256IdHash
): Promise<Array<HashAndIdHashAndTimestamp<IdAccess>>> {
    return await getAllValuesLinkingMostCurrent(groupIdHash, true, 'IdAccess');
}

/**
 * @static
 * @async
 * @param {SHA256IdHash<Person>} personIdHash
 * @returns {Promise<Array<HashAndIdHashAndTimestamp<Access>>>}
 */
export async function findAccessObjsForGroupsWithPerson(
    personIdHash: SHA256IdHash<Person>
): Promise<Array<HashAndIdHashAndTimestamp<Access>>> {
    // ACCESS OBJECT HASHES GRANTING ACCESS TO GROUPS (that the Person is a member of)
    // Two steps: From Person => Group, then from *each* Group => Access (objects)
    // Group objects are versioned ONE objects, and only the most current version grants any
    // rights. Previous versions only record history. Look for groups that include the
    // person, include those groups in the Access obj. search.
    const groupHashes = await getAllValuesLinkingMostCurrent(personIdHash, true, 'Group');

    // Hashes from Access objects referencing Group objects that reference the Person ID.
    // There are as many reverse maps to check as there are (current) Group objects
    // referencing the Person ID.
    return flat(
        await Promise.all(
            groupHashes.map(({idHash}) => getAllValuesLinkingMostCurrent(idHash, true, 'Access'))
        )
    );
}

/**
 * @static
 * @async
 * @param {SHA256IdHash<Person>} personIdHash
 * @returns {Promise<Array<HashAndIdHashAndTimestamp<IdAccess>>>}
 */
export async function findIdAccessObjsForGroupsWithPerson(
    personIdHash: SHA256IdHash<Person>
): Promise<Array<HashAndIdHashAndTimestamp<IdAccess>>> {
    // ACCESS OBJECT HASHES GRANTING ACCESS TO GROUPS (that the Person is a member of)
    // Two steps: From Person => Group, then from *each* Group => Access (objects)
    // Group objects are versioned ONE objects, and only the most current version grants any
    // rights. Previous versions only record history. Look for groups that include the
    // person, include those groups in the Access obj. search.
    const groupHashes = await getAllValuesLinkingMostCurrent(personIdHash, true, 'Group');

    // Hashes from Access objects referencing Group objects that reference the Person ID.
    // There are as many reverse maps to check as there are (current) Group objects
    // referencing the Person ID.
    return flat(
        await Promise.all(
            groupHashes.map(({idHash}) => getAllValuesLinkingMostCurrent(idHash, true, 'IdAccess'))
        )
    );
}

/**
 * This function returns an array of Access object hashes that set a positive Access right for
 * the given user - either directly or through a group membership. It only looks at the most
 * current version of the versioned Access object. By specifying a cutoff timestamp you can
 * limit the returned hashes to Access objects created after the given time (by timestamp entry
 * in the Access object's version map).
 * @static
 * @async
 * @param {SHA256IdHash} personIdHash - The ID hash of a Person object
 * @param {number} [createdAfter] - Optional numeric timestamp to only list Access objects created
 * later than this if. "Access" objects point to an immutable graph (without ID hash links) so
 * we can use the Access object's timestamp as upper limit creation date of the whole graph.
 * @returns {Promise<HashAndIdHashAndTimestamp[]>} Array of `{hash, idHash, timestamp}`
 * objects
 */
export async function findAccessObjsForPerson(
    personIdHash: SHA256IdHash<Person>, // Runtime type-checked at first use
    createdAfter?: number
): Promise<HashAndIdHashAndTimestamp[]> {
    return await getAllValuesLinkingMostCurrent(personIdHash, true, 'Access', createdAfter);
}

/**
 * This function returns an array of Access object hashes that set a positive Access right for
 * the given user - either directly or through a group membership. It only looks at the most
 * current version of the versioned Access object. By specifying a cutoff timestamp you can
 * limit the returned hashes to Access objects created after the given time (by timestamp entry
 * in the Access object's version map).
 * @static
 * @async
 * @param {SHA256IdHash} personIdHash - The ID hash of a Person object
 * @returns {Promise<HashAndIdHashAndTimestamp[]>} Array of `{hash, idHash, timestamp}`
 * objects
 */
export async function findIdAccessObjsForPerson(
    personIdHash: SHA256IdHash<Person> // Runtime type-checked at first use
): Promise<HashAndIdHashAndTimestamp[]> {
    return await getAllValuesLinkingMostCurrent(personIdHash, true, 'IdAccess');
}
