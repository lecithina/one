/**
 * ONE Instance Plan
 *
 * Platform-agnostic handler for ONE.core instance management.
 * Exposes instance lifecycle and configuration.
 */

import {
  getInstanceIdHash,
  getInstanceOwnerIdHash,
  getInstanceOwnerEmail,
  getInstanceName
} from '@refinio/one.core-exp/lib/instance.js';

/**
 * ONE Instance Plan
 *
 * Universal instance operations
 */
export class OneInstancePlan {
  /**
   * Get instance ID hash
   */
  async getInstanceId() {
    const idHash = getInstanceIdHash();
    return { idHash };
  }

  /**
   * Get instance owner person ID
   */
  async getOwner() {
    const ownerId = getInstanceOwnerIdHash();
    const email = getInstanceOwnerEmail();
    return { ownerId, email };
  }

  /**
   * Get instance info
   */
  async getInfo() {
    const idHash = getInstanceIdHash();
    const ownerId = getInstanceOwnerIdHash();
    const email = getInstanceOwnerEmail();
    const name = getInstanceName();
    return {
      idHash,
      ownerId,
      email,
      name,
      initialized: idHash !== undefined
    };
  }
}
