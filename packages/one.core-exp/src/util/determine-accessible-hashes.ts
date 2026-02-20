import {createError} from '../errors.js';
import type {SHA256Hash, SHA256IdHash} from './type-checks.js';
import type {
    Access,
    Group,
    IdAccess,
    OneUnversionedObjectTypeNames,
    OneUnversionedObjectTypes,
    OneVersionedObjectTypeNames,
    OneVersionedObjectTypes,
    Person,
    VersionNode
} from '../recipes.js';
import {getObject} from '../storage-unversioned-objects.js';
import {getIdObject, getVersionsNodeHashes} from '../storage-versioned-objects.js';
import {calculateIdHashForStoredObj} from '../microdata-to-id-hash.js';
import {getOnlyLatestReferencingObjsHashAndId} from '../reverse-map-query.js';
import {getOrCreate} from './map.js';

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

export interface AccessibleVersionNode<T extends OneVersionedObjectTypes = OneVersionedObjectTypes> {
    type: 'version_node';
    node: SHA256Hash<VersionNode<T>>;
    dataIdHash: SHA256IdHash;
    dataType: OneVersionedObjectTypeNames;
    accessReasons?: AccessReasons;
}

export interface AccessibleIdObject {
    type: 'id';
    idHash: SHA256IdHash;
    oneType: OneVersionedObjectTypeNames;
    accessReasons?: AccessReasons;
}

export type AccessibleObject<T extends OneVersionedObjectTypes = OneVersionedObjectTypes> =
    | AccessibleUnversionedObject
    | AccessibleVersionedObject
    | AccessibleVersionNode<T>
    | AccessibleIdObject;

/**
 * Returns a list of all objects that are accessible by a specific user.
 *
 * @param {SHA256IdHash<Person>} person
 * @param {boolean} includeReasons
 * @param {Function} objectFilter - Optional filter function to determine if an object should be shared
 * @returns {AccessibleObject[]}
 */
export async function determineAccessibleHashes(
    person: SHA256IdHash<Person>,
    includeReasons = false,
    objectFilter?: (hash: SHA256Hash | SHA256IdHash, type: string) => Promise<boolean>
): Promise<AccessibleObject[]> {
    const accessibleObjects = new Map<SHA256Hash | SHA256IdHash, AccessibleObject>();

    const personAccessObjs = await getOnlyLatestReferencingObjsHashAndId(person, 'Access');
    const personIdAccessObjs = await getOnlyLatestReferencingObjsHashAndId(person, 'IdAccess');

    // IMPORTANT: Consistent security default across ALL paths
    // If objectFilter is provided, use it. If not, share EVERYTHING (original behavior for backward compatibility)
    // The objectFilter is responsible for security - without it, we default to sharing all accessible objects

    for (const accessObjHashes of personAccessObjs) {
        const shouldShare = objectFilter ? await objectFilter(accessObjHashes.hash, 'Access') : true;
        if (shouldShare) {
            await addObjToAccessibleObjectsMap(accessibleObjects, accessObjHashes.hash, {
                person: includeReasons ? person : undefined
            }, objectFilter);
        }
    }

    for (const idAccessObjHashes of personIdAccessObjs) {
        const shouldShare = objectFilter ? await objectFilter(idAccessObjHashes.hash, 'IdAccess') : true;
        if (shouldShare) {
            await addVersionedObjToAccessibleObjectsMap(accessibleObjects, idAccessObjHashes.hash, {
                person: includeReasons ? person : undefined
            });
        }
    }

    // Determine HashGroups containing this Person
    const {getAllEntries} = await import('../reverse-map-query.js');
    const hashGroupHashesContainingPerson = await getAllEntries(person, 'HashGroup');

    // Filter HashGroups if objectFilter is provided
    const allowedHashGroups: typeof hashGroupHashesContainingPerson = [];

    for (const hashGroupHash of hashGroupHashesContainingPerson) {
        const allowed = objectFilter ? await objectFilter(hashGroupHash, 'HashGroup') : true;
        if (allowed) {
            allowedHashGroups.push(hashGroupHash);
        }
    }

    // Add allowed HashGroups to accessible objects
    for (const hashGroupHash of allowedHashGroups) {
        const accessibleHashGroup: AccessibleUnversionedObject = {
            type: 'unversioned',
            hash: hashGroupHash,
            oneType: 'HashGroup'
        };

        if (includeReasons) {
            accessibleHashGroup.accessReasons = {
                person,
                groups: []
            };
        }

        accessibleObjects.set(hashGroupHash, accessibleHashGroup);
    }

    // Find objects accessible via HashGroup membership
    // Now that Access/IdAccess.hashGroup references HashGroup directly, we can find all
    // Access/IdAccess objects that grant access via a specific HashGroup.
    // Use getOnlyLatestReferencingObjsHashAndId which returns {hash, idHash} pairs
    for (const hashGroupHash of allowedHashGroups) {
        // Find Access objects referencing this HashGroup
        const accessObjs = await getOnlyLatestReferencingObjsHashAndId(hashGroupHash, 'Access');

        for (const accessObj of accessObjs) {
            const shouldShare = objectFilter ? await objectFilter(accessObj.hash, 'Access') : true;
            if (shouldShare) {
                await addObjToAccessibleObjectsMap(accessibleObjects, accessObj.hash as SHA256Hash<Access>, {
                    person: includeReasons ? person : undefined
                }, objectFilter);
            }
        }

        // Find IdAccess objects referencing this HashGroup
        const idAccessObjs = await getOnlyLatestReferencingObjsHashAndId(hashGroupHash, 'IdAccess');

        for (const idAccessObj of idAccessObjs) {
            const shouldShare = objectFilter ? await objectFilter(idAccessObj.hash, 'IdAccess') : true;
            if (shouldShare) {
                await addVersionedObjToAccessibleObjectsMap(accessibleObjects, idAccessObj.hash as SHA256Hash<IdAccess>, {
                    person: includeReasons ? person : undefined
                });
            }
        }

        // Find ChannelInfo objects referencing this HashGroup (via participants field)
        const channelInfoHashes = await getAllEntries(
            hashGroupHash,
            'ChannelInfo' as OneVersionedObjectTypeNames
        ) as Array<SHA256Hash<OneVersionedObjectTypes>>;

        for (const channelInfoHash of channelInfoHashes) {
            // Check if objectFilter allows this ChannelInfo
            const shouldShare = objectFilter ? await objectFilter(channelInfoHash, 'ChannelInfo') : true;
            if (!shouldShare) {
                continue;
            }

            // Calculate idHash for ChannelInfo (it's versioned)
            const channelInfoIdHash = await calculateIdHashForStoredObj(channelInfoHash);
            if (channelInfoIdHash === undefined) {
                continue;
            }

            // Add ChannelInfo idHash
            const accessibleIdObject: AccessibleIdObject = {
                type: 'id',
                idHash: channelInfoIdHash,
                oneType: 'ChannelInfo' as OneVersionedObjectTypeNames
            };
            if (includeReasons) {
                accessibleIdObject.accessReasons = {person, groups: []};
            }
            accessibleObjects.set(channelInfoIdHash, accessibleIdObject);

            // Add all version nodes for this ChannelInfo
            const versionNodeHashes = await getVersionsNodeHashes(channelInfoIdHash);
            if (versionNodeHashes) {
                for (const versionNode of versionNodeHashes) {
                    const accessibleVersionNode: AccessibleVersionNode = {
                        type: 'version_node',
                        node: versionNode,
                        dataIdHash: channelInfoIdHash,
                        dataType: 'ChannelInfo' as OneVersionedObjectTypeNames
                    };
                    if (includeReasons) {
                        accessibleVersionNode.accessReasons = {person, groups: []};
                    }
                    accessibleObjects.set(versionNode, accessibleVersionNode);
                }
            }
        }
    }

    return [...accessibleObjects.values()];
}

/**
 * Parse and validate a JSON serialized AccessibleObject array.
 *
 * @param {unknown} data - string with JSON array of AccessibleObjects
 * @returns {ChildObject[]}
 */
export function parseAccessibleObjects(data: unknown): AccessibleObject[] {
    if (typeof data !== 'string') {
        throw createError('DAH-PAO1', {data});
    }

    const accessibleObjects = JSON.parse(data);

    if (!Array.isArray(accessibleObjects)) {
        throw createError('DAH-PAO2', {data: accessibleObjects});
    }

    for (const accessibleObject of accessibleObjects) {
        if (
            accessibleObject.type !== 'unversioned' &&
            accessibleObject.type !== 'versioned' &&
            accessibleObject.type !== 'version_node' &&
            accessibleObject.type !== 'id'
        ) {
            throw createError('DAH-PAO3', {type: accessibleObject.type});
        }
    }

    return accessibleObjects;
}

// #### Private interface ####

interface AccessReason {
    person?: SHA256IdHash<Person>;
    groupName?: string;
}

/**
 * Appends the reason why the object was shared to the accessible object.
 *
 * @param {AccessibleObject} accessibleObject
 * @param {AccessReason} accessReason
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
 * @param {Map} accessibleObjects
 * @param {SHA256Hash<IdAccess>} idAccessObjHash
 * @param {AccessReason} accessReason
 */
async function addVersionedObjToAccessibleObjectsMap(
    accessibleObjects: Map<SHA256Hash | SHA256IdHash, AccessibleObject>,
    idAccessObjHash: SHA256Hash<IdAccess>,
    accessReason: AccessReason
): Promise<void> {
    const idHashUnchecked = (await getObject(idAccessObjHash)).id;
    const idObj = await getIdObject(idHashUnchecked);

    const idHash = idHashUnchecked as SHA256IdHash<OneVersionedObjectTypes>;

    // Add the id object to list of accessible hashes
    // We need to share it, because if no versions exist, then at least we need to share the id
    // object.
    const accessibleIdObject = getOrCreate(accessibleObjects, idHash, {
        type: 'id',
        idHash,
        oneType: idObj.$type$
    });
    appendShareReason(accessibleIdObject, accessReason);

    // Add versions to the list of accessible hashes
    const versions = await getVersionsNodeHashes(idHash);

    if (versions === undefined || versions.length === 0) {
        return;
    }

    for (const version of versions) {
        const accessibleVersionNode = getOrCreate(accessibleObjects, version, {
            type: 'version_node',
            node: version,
            dataIdHash: idHash,
            dataType: idObj.$type$
        });
        appendShareReason(accessibleVersionNode, accessReason);
    }
}

/**
 * Adds the object and all versions to the map of accessible objects.
 *
 * @param {Map} accessibleObjects
 * @param {SHA256Hash<Access>} accessObjHash
 * @param {AccessReason} accessReason
 * @param {Function} objectFilter - Optional filter function to determine if an object should be shared
 */
async function addObjToAccessibleObjectsMap(
    accessibleObjects: Map<SHA256Hash | SHA256IdHash, AccessibleObject>,
    accessObjHash: SHA256Hash<Access>,
    accessReason: AccessReason,
    objectFilter?: (hash: SHA256Hash | SHA256IdHash, type: string) => Promise<boolean>
): Promise<void> {
    const accessObj = await getObject(accessObjHash);

    // Determine whether it is a versioned or an unversioned object
    const idHash = await calculateIdHashForStoredObj(
        accessObj.object as SHA256Hash<OneVersionedObjectTypes>
    );

    if (idHash === undefined) {
        const targetObj = (await getObject(accessObj.object)) as OneUnversionedObjectTypes;
        const targetType = targetObj.$type$;

        // Apply objectFilter if provided, otherwise allow all types including HashGroup
        if (objectFilter) {
            const allowed = await objectFilter(accessObj.object, targetType);
            if (!allowed) {
                return;
            }
        }

        const accessibleObject = getOrCreate(accessibleObjects, accessObj.object, {
            type: 'unversioned',
            hash: accessObj.object as SHA256Hash<OneUnversionedObjectTypes>,
            oneType: targetType
        });
        appendShareReason(accessibleObject, accessReason);
    } else {
        const targetObj = (await getObject(accessObj.object)) as OneVersionedObjectTypes;
        const targetType = targetObj.$type$;

        // Filter the target object if objectFilter is provided
        if (objectFilter) {
            const allowed = await objectFilter(accessObj.object, targetType);
            if (!allowed) {
                return;
            }
        }

        const accessibleObject = getOrCreate(accessibleObjects, accessObj.object, {
            type: 'versioned',
            hash: accessObj.object as SHA256Hash<OneVersionedObjectTypes>,
            idHash,
            oneType: targetType
        });
        appendShareReason(accessibleObject, accessReason);
    }
}
