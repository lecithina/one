/**
 * @author Sebastian Șandru <sebastian@refinio.net>
 */

import type {
    Access,
    Group,
    IdAccess,
    OneObjectTypes,
    Person
} from '@refinio/one.core-exp/lib/recipes.js';
import {serializeWithType} from '@refinio/one.core-exp/lib/util/promise.js';
import {createAccess} from '@refinio/one.core-exp/lib/access.js';
import {OEvent} from '../misc/OEvent.js';
import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import {Model} from './Model.js';
import type {VersionedObjectResult} from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import {
    getObjectByIdObj,
    storeVersionedObject
} from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import {
    getObject as getUnversionedObject,
    storeUnversionedObject
} from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import {SET_ACCESS_MODE} from '@refinio/one.core-exp/lib/storage-base-common.js';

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
                            const hashGroupObj = await getUnversionedObject(groupObj.obj.hashGroup);
                            return Array.from(hashGroupObj.person);
                        })
                    )
                ).reduce((acc: SHA256IdHash<Person>[], curr: SHA256IdHash<Person>[]) => acc.concat(curr), []);
                return [...new Set(allMembers)];
            } else {
                const group = await this.getAccessGroupByName(groupName);
                if (group === undefined) return [];
                // Resolve HashGroup to get members
                const hashGroupObj = await getUnversionedObject(group.obj.hashGroup);
                return Array.from(hashGroupObj.person);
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

        // Resolve HashGroup to get current members
        const hashGroupObj = await getUnversionedObject(group.obj.hashGroup);
        const person = new Set(hashGroupObj.person);

        if (person.has(personId)) {
            // Remove person from set
            person.delete(personId);

            // Create new HashGroup with updated members
            const newHashGroup = await storeUnversionedObject({
                $type$: 'HashGroup',
                person
            });

            // Update Group to reference new HashGroup
            await storeVersionedObject({
                $type$: 'Group',
                $versionHash$: (group.obj as any).$versionHash$,
                name: group.obj.name,
                hashGroup: newHashGroup.hash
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

            // Resolve HashGroup to get current members
            const hashGroupObj = await getUnversionedObject(group.obj.hashGroup);
            const person = new Set(hashGroupObj.person); // Make a copy

            /** add the person only if it does not exist and prevent unnecessary one updates **/
            if (!person.has(personId)) {
                person.add(personId);

                // Create new HashGroup with updated members
                const newHashGroup = await storeUnversionedObject({
                    $type$: 'HashGroup',
                    person
                });

                // Update Group to reference new HashGroup
                await storeVersionedObject({
                    $type$: 'Group',
                    $versionHash$: (group.obj as any).$versionHash$,
                    name: group.obj.name,
                    hashGroup: newHashGroup.hash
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
                hashGroup: [group.obj.hashGroup],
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
            // Create empty HashGroup first
            const hashGroup = await storeUnversionedObject({
                $type$: 'HashGroup',
                person: new Set()
            });
            // Create Group referencing the empty HashGroup
            await storeVersionedObject({
                $type$: 'Group',
                name: name,
                hashGroup: hashGroup.hash
            });
            this.onGroupsUpdated.emit();
        }
    }
}
