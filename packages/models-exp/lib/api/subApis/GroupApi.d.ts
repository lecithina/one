import type { Group, Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { ModelsHelperType, OneApi } from '../utils/types.js';
import GroupModel from '../../models/Leute/GroupModel.js';
/**
 * GroupApi provides high-level operations for managing groups and group attestation.
 */
export default class GroupApi {
    private oneApi;
    private models;
    constructor(oneApi: OneApi, models: ModelsHelperType);
    /**
     * Create a new group with the specified members and optionally attest it with a certificate.
     *
     * @param groupName - Name of the group
     * @param members - Array of person ID hashes to include in the group
     * @param attestGroup - Whether to create an AffirmationCertificate for the group (default: false)
     * @returns Object containing the GroupModel and optionally certificate hashes
     */
    createGroup(groupName: string, members: SHA256IdHash<Person>[], attestGroup?: boolean): Promise<{
        groupModel: GroupModel;
        groupIdHash: SHA256IdHash<Group>;
        certificateHash?: SHA256Hash;
        signatureHash?: SHA256Hash;
        licenseHash?: SHA256Hash;
    }>;
    /**
     * Get a group by its internal name.
     *
     * @param groupName - The internal name of the group
     * @returns The GroupModel instance
     */
    getGroupByName(groupName: string): Promise<GroupModel>;
    /**
     * Get a group by its ID hash.
     *
     * @param groupIdHash - The ID hash of the group
     * @returns The GroupModel instance
     */
    getGroupById(groupIdHash: SHA256IdHash<Group>): Promise<GroupModel>;
    /**
     * Add members to an existing group.
     *
     * @param groupModel - The GroupModel to modify
     * @param newMembers - Array of person ID hashes to add
     */
    addMembersToGroup(groupModel: GroupModel, newMembers: SHA256IdHash<Person>[]): Promise<void>;
    /**
     * Remove members from an existing group.
     *
     * @param groupModel - The GroupModel to modify
     * @param membersToRemove - Array of person ID hashes to remove
     */
    removeMembersFromGroup(groupModel: GroupModel, membersToRemove: SHA256IdHash<Person>[]): Promise<void>;
    /**
     * Create an attestation certificate for a group.
     *
     * @param groupIdHash - The ID hash of the group to attest
     * @param issuer - Optional issuer person ID (defaults to main identity)
     * @returns Object containing certificate, signature, and license hashes
     */
    attestGroup(groupIdHash: SHA256IdHash<Group>, issuer?: SHA256IdHash<Person>): Promise<{
        certificateHash: SHA256Hash;
        signatureHash: SHA256Hash;
        licenseHash: SHA256Hash;
    }>;
    /**
     * Check if a group has been attested (has an AffirmationCertificate).
     *
     * @param groupIdHash - The ID hash of the group to check
     * @returns True if the group has an attestation certificate
     */
    isGroupAttested(groupIdHash: SHA256IdHash<Group>): Promise<boolean>;
    /**
     * Get all members of a group.
     *
     * @param groupModel - The GroupModel to query
     * @returns Array of person ID hashes
     */
    getGroupMembers(groupModel: GroupModel): SHA256IdHash<Person>[];
    /**
     * Update group name and/or picture.
     *
     * @param groupModel - The GroupModel to update
     * @param name - Optional new name
     * @param picture - Optional new picture as ArrayBuffer
     */
    updateGroupProfile(groupModel: GroupModel, name?: string, picture?: ArrayBuffer): Promise<void>;
}
//# sourceMappingURL=GroupApi.d.ts.map