/* eslint-disable no-await-in-loop,jsdoc/require-param-type,jsdoc/require-returns */
import {createError} from '../errors.js';
import type {SHA256Hash, SHA256IdHash} from './type-checks.js';
import type {
    Access,
    IdAccess,
    OneUnversionedObjectTypeNames,
    OneUnversionedObjectTypes,
    OneVersionedObjectTypeNames,
    OneVersionedObjectTypes,
    Person
} from '../recipes.js';
import {getObject} from '../storage-unversioned-objects.js';
import {getIdObject} from '../storage-versioned-objects.js';
import {getAllVersionMapEntries} from '../version-map-query.js';
import {calculateIdHashForStoredObj} from '../microdata-to-id-hash.js';
import {getOnlyLatestReferencingObjsHashAndId} from '../reverse-map-query.js';
import {getOrCreate} from './MapUtils.js';

export interface AccessReasons {
    person?: SHA256IdHash<Person>;
    groups: string[];
}

export interface AccessibleUnversionedObject {
    type: 'unversioned';
    hash: SHA256Hash<OneUnversionedObjectTypes>;
    oneType: OneUnversionedObjectTypeNames;
    accessReasons?: AccessReasons;
}

export interface AccessibleVersionedObject {
    type: 'versioned';
    hash: SHA256Hash<OneVersionedObjectTypes>;
    idHash: SHA256IdHash;
    oneType: OneVersionedObjectTypeNames;
    accessReasons?: AccessReasons;
}

export interface AccessibleIdObject {
    type: 'id';
    idHash: SHA256IdHash;
    oneType: OneVersionedObjectTypeNames;
    accessReasons?: AccessReasons;
}

export type AccessibleObject =
    | AccessibleUnversionedObject
    | AccessibleVersionedObject
    | AccessibleIdObject;

/**
 * Returns a list of all objects that are accessible by a specific user.
 *
 * @param person
 * @param includeReasons
 */
export async function determineAccessibleObjects(
    person: SHA256IdHash<Person>,
    includeReasons = false
): Promise<AccessibleObject[]> {
    const accessibleObjects = new Map<SHA256Hash | SHA256IdHash, AccessibleObject>();

    // Determine access objs
    // Determine id access objs
    const personAccessObjs = await getOnlyLatestReferencingObjsHashAndId(person, 'Access');
    const personIdAccessObjs = await getOnlyLatestReferencingObjsHashAndId(person, 'IdAccess');

    for (const accessObjHashes of personAccessObjs) {
        await addObjToAccessibleObjectsMap(accessibleObjects, accessObjHashes.hash, {
            person: includeReasons ? person : undefined
        });
    }

    for (const idAccessObjHashes of personIdAccessObjs) {
        await addVersionedObjToAccessibleObjectsMap(accessibleObjects, idAccessObjHashes.hash, {
            person: includeReasons ? person : undefined
        });
    }

    // Determine groups
    const groupsContainingPerson = await getOnlyLatestReferencingObjsHashAndId(person, 'Group');

    // Determine access objs
    // Determine id access objs
    for (const group of groupsContainingPerson) {
        const groupName = (await getIdObject(group.idHash)).name;
        const groupAccess = await getOnlyLatestReferencingObjsHashAndId(group.idHash, 'Access');
        const groupIdAccess = await getOnlyLatestReferencingObjsHashAndId(group.idHash, 'IdAccess');

        for (const accessObjHashes of groupAccess) {
            await addObjToAccessibleObjectsMap(accessibleObjects, accessObjHashes.hash, {
                groupName: includeReasons ? groupName : undefined
            });
        }

        for (const idAccessObjHashes of groupIdAccess) {
            await addVersionedObjToAccessibleObjectsMap(accessibleObjects, idAccessObjHashes.hash, {
                groupName: includeReasons ? groupName : undefined
            });
        }
    }

    return [...accessibleObjects.values()];
}

export function parseAccessibleObjects(data: unknown): AccessibleObject[] {
    if (typeof data !== 'string') {
        throw createError('CIRF-AOER1'); // TODO change error
    }

    const accessibleObjects = JSON.parse(data);

    if (!Array.isArray(accessibleObjects)) {
        throw createError('TBD-CODE6');
    }

    for (const accessibleObject of accessibleObjects) {
        if (
            accessibleObject.type !== 'unversioned' &&
            accessibleObject.type !== 'versioned' &&
            accessibleObject.type !== 'id'
        ) {
            throw createError('TBD-CODE7');
        }
    }

    return accessibleObjects as AccessibleObject[];
}

// #### Private interface ####

interface AccessReason {
    person?: SHA256IdHash<Person>;
    groupName?: string;
}

/**
 * Appends the reason why the object was shared to the accessible object.
 * @param accessibleObject
 * @param accessReason
 */
function appendShareReason(accessibleObject: AccessibleObject, accessReason: AccessReason): void {
    if (accessReason.person !== undefined) {
        if (accessibleObject.accessReasons === undefined) {
            accessibleObject.accessReasons = {groups: []};
        }
        accessibleObject.accessReasons.person = accessReason.person;
    }

    if (accessReason.groupName !== undefined) {
        if (accessibleObject.accessReasons === undefined) {
            accessibleObject.accessReasons = {groups: []};
        }
        accessibleObject.accessReasons.groups.push(accessReason.groupName);
    }
}

/**
 * Adds the id object and all versions to the map of accessible objects.
 *
 * @param accessibleObjects
 * @param idAccessObjHash
 * @param accessReason
 */
async function addVersionedObjToAccessibleObjectsMap(
    accessibleObjects: Map<SHA256Hash | SHA256IdHash, AccessibleObject>,
    idAccessObjHash: SHA256Hash<IdAccess>,
    accessReason: AccessReason
): Promise<void> {
    const idHash = (await getObject(idAccessObjHash)).id;
    const idObj = await getIdObject(idHash);

    // Add the id object to list of accessible hashes
    const accessibleIdObject = getOrCreate(accessibleObjects, idHash, {
        type: 'id',
        idHash,
        oneType: idObj.$type$
    });
    appendShareReason(accessibleIdObject, accessReason);

    // Add all versions to the list of accessible hashes
    const versions = await getAllVersionMapEntries(idHash);

    for (const version of versions) {
        getOrCreate(accessibleObjects, version.hash, {
            type: 'versioned',
            hash: version.hash,
            idHash,
            oneType: idObj.$type$
        });
    }
}

/**
 * Adds the object and all versions to the map of accessible objects.
 *
 * @param accessibleObjects
 * @param accessObjHash
 * @param accessReason
 */
async function addObjToAccessibleObjectsMap(
    accessibleObjects: Map<SHA256Hash | SHA256IdHash, AccessibleObject>,
    accessObjHash: SHA256Hash<Access>,
    accessReason: AccessReason
): Promise<void> {
    const accessObj = await getObject(accessObjHash);

    // Determine whether it is a versioned or an unversioned object
    const idHash = await calculateIdHashForStoredObj(
        accessObj.object as SHA256Hash<OneVersionedObjectTypes>
    );

    if (idHash === undefined) {
        const accessibleObject = getOrCreate(accessibleObjects, accessObj.object, {
            type: 'unversioned',
            hash: accessObj.object as SHA256Hash<OneUnversionedObjectTypes>,
            oneType: ((await getObject(accessObj.object)) as OneUnversionedObjectTypes).$type$
        });
        appendShareReason(accessibleObject, accessReason);
    } else {
        const idObj = await getIdObject(idHash);
        getOrCreate(accessibleObjects, idHash, {
            type: 'id',
            idHash,
            oneType: idObj.$type$
        });

        const accessibleObject = getOrCreate(accessibleObjects, accessObj.object, {
            type: 'versioned',
            hash: accessObj.object as SHA256Hash<OneVersionedObjectTypes>,
            idHash,
            oneType: idObj.$type$
        });
        appendShareReason(accessibleObject, accessReason);
    }
}
