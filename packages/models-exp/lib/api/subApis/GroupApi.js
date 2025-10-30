import GroupModel from '../../models/Leute/GroupModel.js';
/**
 * GroupApi provides high-level operations for managing groups and group attestation.
 */
export default class GroupApi {
    oneApi;
    models;
    constructor(oneApi, models) {
        this.oneApi = oneApi;
        this.models = models;
    }
    /**
     * Create a new group with the specified members and optionally attest it with a certificate.
     *
     * @param groupName - Name of the group
     * @param members - Array of person ID hashes to include in the group
     * @param attestGroup - Whether to create an AffirmationCertificate for the group (default: false)
     * @returns Object containing the GroupModel and optionally certificate hashes
     */
    async createGroup(groupName, members, attestGroup = false) {
        // Create the group
        const groupModel = await GroupModel.constructWithNewGroup(groupName);
        // Add members to the group
        groupModel.persons = members;
        await groupModel.saveAndLoad();
        const result = {
            groupModel,
            groupIdHash: groupModel.groupIdHash
        };
        // Optionally create attestation certificate
        if (attestGroup) {
            const myMainId = await this.models.getLeuteModel().myMainIdentity();
            const certResult = await this.models.getLeuteModel().trust.certify('AffirmationCertificate', { data: groupModel.groupIdHash }, myMainId);
            result.certificateHash = certResult.certificate.hash;
            result.signatureHash = certResult.signature.hash;
            result.licenseHash = certResult.license.hash;
        }
        return result;
    }
    /**
     * Get a group by its internal name.
     *
     * @param groupName - The internal name of the group
     * @returns The GroupModel instance
     */
    async getGroupByName(groupName) {
        return GroupModel.constructFromLatestProfileVersionByGroupName(groupName);
    }
    /**
     * Get a group by its ID hash.
     *
     * @param groupIdHash - The ID hash of the group
     * @returns The GroupModel instance
     */
    async getGroupById(groupIdHash) {
        return GroupModel.constructFromLatestProfileVersion(groupIdHash);
    }
    /**
     * Add members to an existing group.
     *
     * @param groupModel - The GroupModel to modify
     * @param newMembers - Array of person ID hashes to add
     */
    async addMembersToGroup(groupModel, newMembers) {
        // Add new members without duplicates
        const currentMembers = new Set(groupModel.persons);
        for (const member of newMembers) {
            currentMembers.add(member);
        }
        groupModel.persons = Array.from(currentMembers);
        await groupModel.saveAndLoad();
    }
    /**
     * Remove members from an existing group.
     *
     * @param groupModel - The GroupModel to modify
     * @param membersToRemove - Array of person ID hashes to remove
     */
    async removeMembersFromGroup(groupModel, membersToRemove) {
        const toRemove = new Set(membersToRemove);
        groupModel.persons = groupModel.persons.filter(member => !toRemove.has(member));
        await groupModel.saveAndLoad();
    }
    /**
     * Create an attestation certificate for a group.
     *
     * @param groupIdHash - The ID hash of the group to attest
     * @param issuer - Optional issuer person ID (defaults to main identity)
     * @returns Object containing certificate, signature, and license hashes
     */
    async attestGroup(groupIdHash, issuer) {
        if (!issuer) {
            issuer = await this.models.getLeuteModel().myMainIdentity();
        }
        const certResult = await this.models.getLeuteModel().trust.certify('AffirmationCertificate', { data: groupIdHash }, issuer);
        return {
            certificateHash: certResult.certificate.hash,
            signatureHash: certResult.signature.hash,
            licenseHash: certResult.license.hash
        };
    }
    /**
     * Check if a group has been attested (has an AffirmationCertificate).
     *
     * @param groupIdHash - The ID hash of the group to check
     * @returns True if the group has an attestation certificate
     */
    async isGroupAttested(groupIdHash) {
        return this.models.getLeuteModel().trust.isAffirmedByAnyone(groupIdHash);
    }
    /**
     * Get all members of a group.
     *
     * @param groupModel - The GroupModel to query
     * @returns Array of person ID hashes
     */
    getGroupMembers(groupModel) {
        return groupModel.persons;
    }
    /**
     * Update group name and/or picture.
     *
     * @param groupModel - The GroupModel to update
     * @param name - Optional new name
     * @param picture - Optional new picture as ArrayBuffer
     */
    async updateGroupProfile(groupModel, name, picture) {
        if (name !== undefined) {
            groupModel.name = name;
        }
        if (picture !== undefined) {
            groupModel.picture = picture;
        }
        await groupModel.saveAndLoad();
    }
}
//# sourceMappingURL=GroupApi.js.map