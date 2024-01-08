/**
 * @file This file is the entry point for all operations related to access. It will defer most
 * operations to child modules, but having a central entry point makes the architecture cleaner
 * - at least until we have implemented all of them. Some of them are placeholders for the future.
 */
import type {BLOB, CLOB, OneObjectTypes, OneVersionedObjectTypes, Person} from './recipes.js';
import type {AccessibleObject} from './util/determine-accessible-hashes.js';
import {determineAccessibleHashes} from './util/determine-accessible-hashes.js';
import {determineChildren, determineChildrenForIdObject} from './util/determine-children.js';
import type {ChildObject} from './util/determine-children.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';

/**
 * Get a list of accessible root hashes for a specific person.
 *
 * @param {SHA256IdHash<Person>} personId
 * @returns {Promise<AccessibleObject[]>}
 */
export async function getAccessibleRootHashes(
    personId: SHA256IdHash<Person>
): Promise<AccessibleObject[]> {
    return determineAccessibleHashes(personId);
}

/**
 * Get a list of children for a specified object.
 *
 * @param {SHA256Hash} hash
 * @returns {Promise<ChildObject[]>}
 */
export async function getChildren(hash: SHA256Hash): Promise<ChildObject[]> {
    return determineChildren(hash);
}

/**
 * Get a list of children for a specified id-object.
 *
 * @param {SHA256Hash} idHash
 * @returns {Promise<ChildObject[]>}
 */
export async function getChildrenForIdObject(idHash: SHA256IdHash): Promise<ChildObject[]> {
    return determineChildrenForIdObject(idHash);
}

/**
 * Check if a hash / object is accessible by a specific person.
 *
 * TODO: Impelement me - wihout implementation everybody can access everything.
 *
 * @param {SHA256IdHash<Person>} _personId
 * @param {SHA256Hash<OneObjectTypes | BLOB | CLOB>} _hash
 * @returns {Promise<boolean>}
 */
export async function isAccessibleBy(
    _personId: SHA256IdHash<Person>,
    _hash: SHA256Hash<OneObjectTypes | BLOB | CLOB>
): Promise<boolean> {
    return true;
}

/**
 * Check if an id-hash / id-object is accessible by a specific person.
 *
 * TODO: Impelement me - wihout implementation everybody can access everything.
 *
 * @param {SHA256IdHash<Person>} _personId
 * @param {SHA256Hash<OneObjectTypes | BLOB | CLOB>} _hash
 * @returns {Promise<boolean>}
 */
export async function isIdAccessibleBy(
    _personId: SHA256IdHash<Person>,
    _hash: SHA256IdHash<OneVersionedObjectTypes>
): Promise<boolean> {
    return true;
}
