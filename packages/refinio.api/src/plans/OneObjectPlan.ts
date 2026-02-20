/**
 * ONE Object Plan
 *
 * Platform-agnostic Plan for ONE.core object CRUD operations.
 * Exposes create, read, update operations for versioned and unversioned objects.
 */

import {
  storeVersionedObject,
  getObjectByIdHash
} from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import {
  storeUnversionedObject,
  getObject
} from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import type {
  SHA256Hash,
  SHA256IdHash
} from '@refinio/one.core-exp/lib/util/type-checks.js';
import type {
  OneVersionedObjectTypes,
  OneUnversionedObjectTypes
} from '@refinio/one.core-exp/lib/recipes.js';

/**
 * ONE Object Plan
 *
 * CRUD operations for ONE platform objects
 */
export class OneObjectPlan {
  /**
   * Create a versioned object
   *
   * @param type - The $type$ of the object
   * @param data - Object data (without $type$)
   * @returns { hash, idHash }
   */
  async createVersioned(type: string, data: Record<string, any>) {
    const obj = { $type$: type, ...data } as OneVersionedObjectTypes;
    const result = await storeVersionedObject(obj);
    return {
      hash: result.hash,
      idHash: result.idHash
    };
  }

  /**
   * Create an unversioned object
   *
   * @param type - The $type$ of the object
   * @param data - Object data (without $type$)
   * @returns { hash }
   */
  async createUnversioned(type: string, data: Record<string, any>) {
    const obj = { $type$: type, ...data } as OneUnversionedObjectTypes;
    const result = await storeUnversionedObject(obj);
    return { hash: result.hash };
  }

  /**
   * Read a versioned object by ID hash (latest version)
   *
   * @param idHash - The ID hash of the versioned object
   */
  async readVersioned(idHash: SHA256IdHash<any>) {
    const result = await getObjectByIdHash(idHash);
    return {
      obj: result.obj,
      idHash: result.idHash,
      hash: result.hash
    };
  }

  /**
   * Read an unversioned object by hash
   *
   * @param hash - The content hash of the unversioned object
   */
  async readUnversioned(hash: SHA256Hash<any>) {
    return await getObject(hash);
  }

  /**
   * Update a versioned object (creates new version)
   *
   * @param idHash - The ID hash of the object to update
   * @param data - New data to merge with existing object
   * @returns { hash, idHash }
   */
  async update(idHash: SHA256IdHash<any>, data: Record<string, any>) {
    const current = await getObjectByIdHash(idHash);
    const updated = {
      ...current.obj,
      ...data,
      $type$: current.obj.$type$ // Preserve type
    } as OneVersionedObjectTypes;

    const result = await storeVersionedObject(updated);
    return {
      hash: result.hash,
      idHash: result.idHash
    };
  }
}
