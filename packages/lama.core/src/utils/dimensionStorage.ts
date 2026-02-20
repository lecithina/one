/**
 * Dimension Storage Adapter - ONE.core integration for cube.core dimensions
 *
 * Provides a factory function to create DimensionStateStorage adapters
 * that bridge cube.core's dimension persistence with ONE.core storage.
 */

import type { DimensionState, DimensionStateStorage } from '@refinio/cube.core';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { storeUnversionedObject, getObject } from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';

/**
 * Create a DimensionStateStorage adapter for ONE.core
 *
 * This bridges cube.core's storage-agnostic dimension persistence
 * with ONE.core's content-addressable storage system.
 *
 * @returns DimensionStateStorage adapter configured for ONE.core
 */
export function createOneCoreStorageAdapter(): DimensionStateStorage {
    return {
        // Store unversioned dimension state blob
        storeUnversionedObject: async (obj: DimensionState) => {
            const result = await storeUnversionedObject(obj as any);
            return { hash: result.hash as any };
        },

        // Retrieve dimension state by hash
        getObject: async (hash: any) => {
            return await getObject(hash) as unknown as DimensionState;
        },

        // Store versioned reference for automatic state loading
        storeVersionedObject: async (obj: any) => {
            const result = await storeVersionedObject(obj);
            return { idHash: result.idHash, hash: result.hash };
        },

        // Load versioned reference by ID hash
        getObjectByIdHash: async (idHash: any) => {
            const result = await getObjectByIdHash(idHash);
            return { obj: result.obj as any };
        },

        // Calculate ID hash for reference lookup
        calculateIdHashOfObj: async (obj: any) => {
            return await calculateIdHashOfObj(obj);
        }
    };
}
