import type {BLOB, CLOB, OneObjectTypes, OneVersionedObjectTypes, Person} from './recipes.js';
import type {AccessibleObject} from './util/determineAccessibleHashes.js';
import {determineAccessibleObjects} from './util/determineAccessibleHashes.js';
import {determineChildren, determineChildrenForIdObject} from './util/determineChildren.js';
import type {ChildObject} from './util/determineChildren.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';

export async function getAccessibleRootHashes(
    personId: SHA256IdHash<Person>
): Promise<AccessibleObject[]> {
    return determineAccessibleObjects(personId);
}

export async function getChildren(hash: SHA256Hash): Promise<ChildObject[]> {
    return determineChildren(hash);
}

export async function getChildrenForIdObject(idHash: SHA256IdHash): Promise<ChildObject[]> {
    return determineChildrenForIdObject(idHash);
}

export async function isAccessibleBy(
    _personId: SHA256IdHash<Person>,
    _hash: SHA256Hash<OneObjectTypes | BLOB | CLOB>
): Promise<boolean> {
    return true;
}

export async function isIdAccessibleBy(
    _personId: SHA256IdHash<Person>,
    _hash: SHA256IdHash<OneVersionedObjectTypes>
): Promise<boolean> {
    return true;
}
