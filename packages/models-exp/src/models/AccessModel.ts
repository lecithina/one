/**
 * @author Sebastian Șandru <sebastian@refinio.net>
 */

import type {
    Access,
    Group,
    IdAccess,
    OneObjectTypes,
    Person
} from '@refinio/one.core/lib/recipes.js';
import {serializeWithType} from '@refinio/one.core/lib/util/promise.js';
import {createAccess} from '@refinio/one.core/lib/access.js';
import {OEvent} from '../misc/OEvent.js';
import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core/lib/util/type-checks.js';
import {Model} from './Model.js';
import type {VersionedObjectResult} from '@refinio/one.core/lib/storage-versioned-objects.js';
import {
    getObjectByIdObj,
    storeVersionedObject
} from '@refinio/one.core/lib/storage-versioned-objects.js';
import {SET_ACCESS_MODE} from '@refinio/one.core/lib/storage-base-common.js';

const ACCESS_LOCKS = {
    GROUP_LOCK: 'GROUP_LOCK'
} as const;

/**
 * @deprecated
 * @description Access Model class
 * @augments EventEmitter
 */
export default class AccessModel extends Model {
    /**
     * Event is emitted when:
     * - a access group is created
     * - persons are added to the access group
     * - persons are removed from the access group
     */
    public onGroupsUpdated = new OEvent<() => void>();

    constructor() {
        super();
    }

    async init() {
        this.state.assertCurrentState('Uninitialised');
        this.state.triggerEvent('init');
    }

    async shutdown(): Promise<void> {
        this.state.triggerEvent('shutdown');
    }

    /**
     *
     * @param groupName
     * @returns
     */
    async getAccessGroupPersons(groupName: string | string[]): Promise<SHA256IdHash<Person>[]> {
        this.state.assertCurrentState('Initialised');
        return await serializeWithType(ACCESS_LOCKS.GROUP_LOCK, async (): Promise<SHA256IdHash<Person>[]> => {
            if (Array.isArray(groupName)) {
                const allMembers: SHA256IdHash<Person>[] = (
                    await Promise.all(
                        groupName.map(async group => {
                            const groupObj = await this.getAccessGroupByName(group);
                            if (groupObj === undefined) return [];
                            // Resolve HashGroup to get members
                            const { getObjectByIdHash } = await import('@refinio/one.core/lib/storage-versioned-objects.js');
                            const hashGroupObj = await getObjectByIdHash(groupObj.obj.hashGroup);
                            return hashGroupObj.obj.members;
                        })
                    )
                ).reduce((acc: SHA256IdHash<Person>[], curr: SHA256IdHash<Person>[]) => acc.concat(curr), []);
                return [...new Set(allMembers)];
            } else {
                const group = await this.getAccessGroupByName(groupName);
                if (group === undefined) return [];
                // Resolve HashGroup to get members
                const { getObjectByIdHash } = await import('@refinio/one.core/lib/storage-versioned-objects.js');
                const hashGroupObj = await getObjectByIdHash(group.obj.hashGroup);
                return hashGroupObj.obj.members;
            }
        });
    }

    /**
     *
     * @param name
     * @param personId
     */
    async removePersonFromAccessGroup(name: string, personId: SHA256IdHash<Person>): Promise<void> {
        this.state.assertCurrentState('Initialised');

        const group = await this.getAccessGroupByName(name);
        const { getObjectByIdHash, storeVersionedObject } = await import('@refinio/one.core/lib/storage-versioned-objects.js');

        // Resolve HashGroup to get current members
        const hashGroupObj = await getObjectByIdHash(group.obj.hashGroup);
        const members = hashGroupObj.obj.members;

        const foundIndex = members.findIndex(
            (accPersonIdHash: SHA256IdHash<Person>) => accPersonIdHash === personId
        );
        if (foundIndex !== -1) {
            // Remove person from members
            members.splice(foundIndex, 1);

            // Create new HashGroup with updated members
            const newHashGroup = await storeVersionedObject({
                $type$: 'HashGroup',
                members
            });

            // Update Group to reference new HashGroup
            await storeVersionedObject({
                $type$: 'Group',
                $versionHash$: (group.obj as any).$versionHash$,
                name: group.obj.name,
                hashGroup: newHashGroup.idHash
            });

            this.onGroupsUpdated.emit();
        }
    }

    /**
     * @param name
     * @param personId
     */
    async addPersonToAccessGroup(name: string, personId: SHA256IdHash<Person>): Promise<void> {
        this.state.assertCurrentState('Initialised');

        return await serializeWithType(ACCESS_LOCKS.GROUP_LOCK, async () => {
            const group = await this.getAccessGroupByName(name);
            const { getObjectByIdHash, storeVersionedObject } = await import('@refinio/one.core/lib/storage-versioned-objects.js');

            // Resolve HashGroup to get current members
            const hashGroupObj = await getObjectByIdHash(group.obj.hashGroup);
            const members = [...hashGroupObj.obj.members]; // Make a copy

            /** add the person only if it does not exist and prevent unnecessary one updates **/
            if (
                members.find(
                    (accPersonIdHash: SHA256IdHash<Person>) => accPersonIdHash === personId
                ) === undefined
            ) {
                members.push(personId);

                // Create new HashGroup with updated members
                const newHashGroup = await storeVersionedObject({
                    $type$: 'HashGroup',
                    members
                });

                // Update Group to reference new HashGroup
                await storeVersionedObject({
                    $type$: 'Group',
                    $versionHash$: (group.obj as any).$versionHash$,
                    name: group.obj.name,
                    hashGroup: newHashGroup.idHash
                });

                this.onGroupsUpdated.emit();
            }
        });
    }

    async giveGroupAccessToObject(
        groupName: string,
        objectHash: SHA256Hash<OneObjectTypes>
    ): Promise<VersionedObjectResult<Access | IdAccess>> {
        this.state.assertCurrentState('Initialised');

        const group = await this.getAccessGroupByName(groupName);
        const [accResult] = await createAccess([
            {
                object: objectHash,
                person: [],
                group: [group.idHash],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);

        return accResult;
    }

    /**
     *
     * @param name
     * @returns
     */
    async getAccessGroupByName(name: string): Promise<VersionedObjectResult<Group>> {
        this.state.assertCurrentState('Initialised');

        return await getObjectByIdObj({$type$: 'Group', name: name});
    }

    /**
     *
     * @param name
     */
    async createAccessGroup(name: string): Promise<void> {
        this.state.assertCurrentState('Initialised');

        try {
            await getObjectByIdObj({$type$: 'Group', name: name});
        } catch (ignored) {
            const { storeVersionedObject } = await import('@refinio/one.core/lib/storage-versioned-objects.js');
            // Create empty HashGroup first
            const hashGroup = await storeVersionedObject({
                $type$: 'HashGroup',
                members: []
            });
            // Create Group referencing the empty HashGroup
            await storeVersionedObject({
                $type$: 'Group',
                name: name,
                hashGroup: hashGroup.idHash
            });
            this.onGroupsUpdated.emit();
        }
    }
}
