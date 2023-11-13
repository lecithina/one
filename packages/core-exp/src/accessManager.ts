import type {OneObjectTypeNames, Person} from './recipes.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';

/**
 * Event ... change to event listener or something like this
 * @param {SHA256IdHash<Person>} person
 * @param {(p: {idHash?: SHA256IdHash, hash: SHA256Hash, type: OneObjectTypeNames}) => void} fn
 * @returns {Promise<void>}
 */
async function onAccessibleRoot(
    person: SHA256IdHash<Person>,
    fn: (p: {
        idHash?: SHA256IdHash;
        hash: SHA256Hash;
        type: OneObjectTypeNames;
        // Future: add other metadata as size etc. so that the importer can filter
    }) => void
): Promise<void> {}

/**
 * Retrieves all roots accessible by the person.
 *
 * @param {SHA256IdHash<Person>} person
 * @returns {Promise<Array<{idHash?: SHA256IdHash, hash: SHA256Hash, type: OneObjectTypeNames}>>}
 */
export async function getAccessibleRoots(person: SHA256IdHash<Person>): Promise<
    Array<{
        idHash?: SHA256IdHash;
        hash: SHA256Hash;
        type: OneObjectTypeNames;
        // Future: add other metadata as size etc. so that the importer can filter
    }>
> {
    return [];
}

/**
 * Note: The importer needs to fetch IDObjects if a specific version is referenced and the
 * IDObject does not exist
 *
 * @param {SHA256IdHash<Person>} person
 * @param {SHA256Hash} hash
 * @returns {Person<Array<{hash: SHA256Hash, type: OneObjectTypeNames}>>}
 */
export async function getAccessibleChildren(
    person: SHA256IdHash<Person>,
    hash: SHA256Hash
): Promise<
    Array<{
        hash: SHA256Hash;
        type: OneObjectTypeNames;
        // Future: add other metadata as size etc. so that the importer can filter
    }>
> {
    return [];
}

/**
 * Check if object / IDObject is accessible by person
 *
 * @param {SHA256IdHash<Person>} person
 * @param {SHA256Hash | SHA256IdHash} hash
 * @returns {Promise<Array<{hash: SHA256Hash, type: OneObjectTypeNames}>>}
 */
export async function isAccessible(
    person: SHA256IdHash<Person>,
    hash: SHA256Hash | SHA256IdHash
): Promise<boolean> {
    return true;
}
