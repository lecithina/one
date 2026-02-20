/**
 * ONE Leute Plan
 *
 * Platform-agnostic Plan for ONE.models Leute operations.
 * Exposes identity, contact, and group management.
 */

import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * ONE Leute Plan
 *
 * Universal identity and contact operations
 */
export class OneLeutePlan {
  constructor(private leuteModel: LeuteModel) {}

  /**
   * Get own identity (SomeoneModel)
   */
  async getOwnIdentity() {
    return await this.leuteModel.me();
  }

  /**
   * Get own main identity Person ID
   */
  async getMyPersonId(): Promise<SHA256IdHash<Person>> {
    return await this.leuteModel.myMainIdentity();
  }

  /**
   * Get all contacts (others)
   */
  async getContacts() {
    return await this.leuteModel.others();
  }

  /**
   * Get contact by person ID
   */
  async getContact(personIdHash: SHA256IdHash<Person>) {
    return await this.leuteModel.getSomeone(personIdHash);
  }

  /**
   * Create a new contact with shallow identity
   */
  async createContact(params: { email?: string }) {
    return await this.leuteModel.createSomeoneWithShallowIdentity(params.email);
  }

  /**
   * Get all groups
   */
  async getGroups() {
    return await this.leuteModel.groups();
  }

  /**
   * Create a group
   */
  async createGroup(params: { name?: string }) {
    return await this.leuteModel.createGroup(params.name);
  }

  /**
   * Get main profile for a person
   */
  async getMainProfile(personId: SHA256IdHash<Person>) {
    return await this.leuteModel.getMainProfile(personId);
  }

  /**
   * Get my main profile
   */
  async getMyMainProfile() {
    return await this.leuteModel.getMyMainProfile();
  }
}
