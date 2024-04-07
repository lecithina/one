/**
 * @file This file is the entry point for all operations related to access. It will defer most
 * operations to child modules, but having a central entry point makes the architecture cleaner
 * - at least until we have implemented all of them. Some of them are placeholders for the future.
 */
import type {
    BLOB,
    CLOB,
    HashTypes,
    OneObjectTypes,
    OneVersionedObjectTypes,
    Person
} from './recipes.js';
import type {AccessibleObject} from './util/determine-accessible-hashes.js';
import {determineAccessibleHashes} from './util/determine-accessible-hashes.js';
import {determineChildren, determineChildrenForIdObject} from './util/determine-children.js';
import type {ChildObject} from './util/determine-children.js';
import {getOrCreate} from './util/map.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';

type AccessibleEntry = Set<SHA256Hash<HashTypes> | SHA256IdHash>;

// For each Person(Id):
// Map of root-[ID-]hash => Array<ID|OBJ|VERSION_HEAD|BLOB|CLOB>
const ACCESSIBLE: Map<SHA256IdHash<Person>, AccessibleEntry> = new Map();

/**
 * Get a list of accessible root hashes for a specific person.
 *
 * @param {SHA256IdHash<Person>} personId
 * @returns {Promise<AccessibleObject[]>}
 */
export async function getAccessibleRootHashes(
    personId: SHA256IdHash<Person>
): Promise<AccessibleObject[]> {
    const result = await determineAccessibleHashes(personId);
    const rootsMap = getOrCreate(ACCESSIBLE, personId, new Set());
    result.forEach(r => {
        switch (r.type) {
            case 'id':
                rootsMap.add(r.idHash);
                break;
            case 'unversioned':
                rootsMap.add(r.hash);
                break;
            case 'versioned':
                rootsMap.add(r.idHash);
                rootsMap.add(r.hash);
                break;
            case 'version_head':
                rootsMap.add(r.head);
                break;
        }
    });
    return result;
}

/**
 * Get a list of children for a specified object.
 *
 * @param {SHA256IdHash} personId
 * @param {SHA256Hash} hash
 * @returns {Promise<ChildObject[]>}
 */
export async function getChildren(
    personId: SHA256IdHash<Person>,
    hash: SHA256Hash
): Promise<ChildObject[]> {
    const result = await determineChildren(hash);

    const accessibleHashes = ACCESSIBLE.get(personId);

    if (accessibleHashes === undefined) {
        throw new Error('Impossible');
    }

    result.forEach(r => {
        accessibleHashes.add(r.hash);
    });

    return result;
}

/**
 * Get a list of children for a specified id-object.
 *
 * @param {SHA256IdHash} personId
 * @param {SHA256Hash} idHash
 * @returns {Promise<ChildObject[]>}
 */
export async function getChildrenForIdObject(
    personId: SHA256IdHash<Person>,
    idHash: SHA256IdHash
): Promise<ChildObject[]> {
    const result = await determineChildrenForIdObject(idHash);

    const accessibleHashes = ACCESSIBLE.get(personId);

    if (accessibleHashes === undefined) {
        throw new Error('Impossible');
    }

    result.forEach(r => {
        accessibleHashes.add(r.hash);
    });

    return result;
}

/**
 * Check if a hash / object is accessible by a specific person.
 *
 * TODO: Impelement me - wihout implementation everybody can access everything.
 *
 * @param {SHA256IdHash<Person>} personId
 * @param {SHA256Hash<OneObjectTypes | BLOB | CLOB>} hash
 * @returns {Promise<boolean>}
 */
export async function isAccessibleBy(
    personId: SHA256IdHash<Person>,
    hash: SHA256Hash<OneObjectTypes | BLOB | CLOB>
): Promise<boolean> {
    const accessibleHashes = ACCESSIBLE.get(personId);

    if (accessibleHashes === undefined) {
        return false;
    }

    return accessibleHashes.has(hash);
}

/**
 * Check if an id-hash / id-object is accessible by a specific person.
 *
 * TODO: Impelement me - wihout implementation everybody can access everything.
 *
 * @param {SHA256IdHash<Person>} personId
 * @param {SHA256Hash<OneObjectTypes | BLOB | CLOB>} hash
 * @returns {Promise<boolean>}
 */
export async function isIdAccessibleBy(
    personId: SHA256IdHash<Person>,
    hash: SHA256IdHash<OneVersionedObjectTypes>
): Promise<boolean> {
    const accessibleHashes = ACCESSIBLE.get(personId);

    if (accessibleHashes === undefined) {
        return false;
    }

    return accessibleHashes.has(hash);
}
