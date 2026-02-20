/**
 * ONE Profile Plan
 *
 * Platform-agnostic Plan for Profile management via LeuteModel.
 * Auth checks are handled at the transport layer, not here.
 */

import {
  storeVersionedObject,
  getObjectByIdHash
} from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Profile } from '@refinio/one.models-exp/lib/recipes/Leute/Profile.js';
import crypto from 'crypto';

/**
 * ONE Profile Plan
 *
 * Profile CRUD operations
 */
export class OneProfilePlan {
  /**
   * Create a new profile
   *
   * @param name - Nickname for the profile
   * @param personId - Person ID hash (owner)
   * @returns { profileId, hash }
   */
  async create(name: string, personId: SHA256IdHash<any>) {
    const profile: Partial<Profile> = {
      $type$: 'Profile',
      nickname: name,
      profileId: crypto.randomUUID(),
      personId,
      owner: personId
    };

    const result = await storeVersionedObject(profile as any);
    return {
      profileId: result.idHash,
      hash: result.hash
    };
  }

  /**
   * Get a profile by ID hash
   *
   * @param profileId - Profile ID hash
   */
  async get(profileId: SHA256IdHash<any>) {
    const result = await getObjectByIdHash(profileId);
    return {
      profile: result.obj as Profile,
      hash: result.hash
    };
  }

  /**
   * Update an existing profile
   *
   * @param profileId - Profile ID hash to update
   * @param updates - Partial profile updates
   * @returns { profileId, hash }
   */
  async update(profileId: SHA256IdHash<any>, updates: Partial<Profile>) {
    const current = await getObjectByIdHash(profileId);
    const updated = {
      ...current.obj,
      ...updates,
      $type$: 'Profile'
    };

    const result = await storeVersionedObject(updated as any);
    return {
      profileId: result.idHash,
      hash: result.hash
    };
  }

  /**
   * Mark a profile as deleted (soft delete)
   *
   * @param profileId - Profile ID hash to delete
   * @param deletedBy - Person ID who deleted it
   * @returns { profileId, hash }
   */
  async markDeleted(profileId: SHA256IdHash<any>, deletedBy: SHA256IdHash<any>) {
    const current = await getObjectByIdHash(profileId);
    const deleted = {
      ...current.obj,
      $type$: 'Profile',
      deleted: true,
      deletedAt: new Date().toISOString(),
      deletedBy
    };

    const result = await storeVersionedObject(deleted as any);
    return {
      profileId: result.idHash,
      hash: result.hash
    };
  }
}
