/**
 * ONE Group Plan
 *
 * Platform-agnostic Plan for Group management with AffirmationCertificates.
 * Groups are validated via trust certificates from known persons.
 */

import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';

/**
 * ONE Group Plan
 *
 * Group creation and certificate validation
 */
export class OneGroupPlan {
  private leuteModel: LeuteModel;

  constructor(leuteModel: LeuteModel) {
    this.leuteModel = leuteModel;
  }

  /**
   * Create a HashGroup with AffirmationCertificate
   *
   * @param members - Array of member person ID hashes
   */
  async createWithCertificate(members: string[]) {
    // Dynamic imports for runtime loading
    const { storeUnversionedObject } = await import('@refinio/one.core-exp/lib/storage-unversioned-objects.js');
    const { createAccess } = await import('@refinio/one.core-exp/lib/access.js');

    const trust: any = this.leuteModel.trust;
    const myPersonId = await this.leuteModel.myMainIdentity();

    // Create HashGroup with members as a Set
    const hashGroup = {
      $type$: 'HashGroup' as const,
      person: new Set(members)
    };
    const groupResult = await storeUnversionedObject(hashGroup);
    const groupHash = groupResult.hash;

    // Create AffirmationCertificate for the HashGroup
    const certificate: any = await trust.certify('AffirmationCertificate', { data: groupHash });

    // Grant access to all members using createAccess
    // HashGroup is unversioned, so use 'object' not 'id'
    await createAccess([
      { object: groupHash, person: members as any, hashGroup: [], mode: 'add' as const },
      { object: certificate.certificateIdHash, person: members as any, hashGroup: [], mode: 'add' as const },
      { object: certificate.signatureIdHash, person: members as any, hashGroup: [], mode: 'add' as const },
      { object: certificate.licenseIdHash, person: members as any, hashGroup: [], mode: 'add' as const }
    ]);

    return {
      groupId: groupHash,
      memberCount: members.length,
      certificate: {
        certificateId: certificate.certificateIdHash,
        signatureId: certificate.signatureIdHash,
        licenseId: certificate.licenseIdHash,
        issuer: myPersonId
      }
    };
  }

  /**
   * Validate a Group
   *
   * Checks if the Group has a valid AffirmationCertificate from a trusted person.
   *
   * @param groupId - Group ID hash
   */
  async validate(groupId: string) {
    const trust: any = this.leuteModel.trust;
    const myId = await this.leuteModel.myMainIdentity();

    const knownPeople = await this.leuteModel.others();
    const trustedPeople = [myId, ...knownPeople];

    const affirmedBy = await trust.affirmedBy(groupId);

    if (affirmedBy.length === 0) {
      return {
        valid: false,
        reason: 'NO_CERTIFICATE',
        affirmedBy: [],
        trustedAffirmers: []
      };
    }

    const trustedAffirmers: string[] = [];
    for (const affirmerId of affirmedBy) {
      if (trustedPeople.includes(affirmerId)) {
        const isAffirmed = await trust.isAffirmedBy(groupId, affirmerId);
        if (isAffirmed) {
          trustedAffirmers.push(affirmerId);
        }
      }
    }

    if (trustedAffirmers.length === 0) {
      return {
        valid: false,
        reason: 'NO_TRUSTED_CERTIFICATE',
        affirmedBy,
        trustedAffirmers: []
      };
    }

    return {
      valid: true,
      affirmedBy,
      trustedAffirmers
    };
  }

  /**
   * Check certificate status for any object
   *
   * @param objectId - Object ID hash
   */
  async checkCertificate(objectId: string) {
    const trust: any = this.leuteModel.trust;
    const myPersonId = await this.leuteModel.myMainIdentity();

    const affirmedBy = await trust.affirmedBy(objectId);
    const isAffirmedByMe = await trust.isAffirmedBy(objectId, myPersonId);

    return {
      objectId,
      affirmedBy,
      isAffirmedByMe,
      certificateCount: affirmedBy.length
    };
  }

  /**
   * Get my identity
   */
  async getMyIdentity() {
    return this.leuteModel.myMainIdentity();
  }

  /**
   * Get contacts (people we've paired with)
   */
  async getContacts() {
    return this.leuteModel.others();
  }
}
