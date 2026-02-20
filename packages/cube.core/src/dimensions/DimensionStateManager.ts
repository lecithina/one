/**
 * DimensionStateManager - Centralized persistence for dimension indices
 *
 * Manages bulk save/load of dimension index state as unversioned ONE.core objects.
 * Each dimension's entire index is serialized to a single DimensionState object.
 *
 * Usage:
 * 1. Register dimensions with registerDimension()
 * 2. Call loadLatest() on startup to restore state (automatically finds saved state)
 * 3. Call saveAndPersistRef() after index updates (saves state + reference)
 *
 * Storage is injected at runtime - cube.core has no runtime dependencies.
 */

import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import type {DimensionState, DimensionStateReference, SerializableDimension} from '../types/CubeTypes.js';

/**
 * Storage functions injected at runtime
 */
export interface DimensionStateStorage {
    /** Store unversioned object, returns hash */
    storeUnversionedObject: (obj: DimensionState) => Promise<{hash: SHA256Hash<DimensionState>}>;
    /** Get object by hash */
    getObject: (hash: SHA256Hash<DimensionState>) => Promise<DimensionState>;
    /** Store versioned reference object (optional - needed for automatic state loading) */
    storeVersionedObject?: (obj: DimensionStateReference) => Promise<{idHash: SHA256IdHash<DimensionStateReference>; hash: SHA256Hash<DimensionStateReference>}>;
    /** Get versioned object by ID hash (optional - needed for automatic state loading) */
    getObjectByIdHash?: (idHash: SHA256IdHash<DimensionStateReference>) => Promise<{obj: DimensionStateReference}>;
    /** Calculate ID hash for object (optional - needed for automatic state loading) */
    calculateIdHashOfObj?: (obj: DimensionStateReference) => Promise<SHA256IdHash<DimensionStateReference>>;
}

/**
 * Tracking info for a managed dimension
 */
interface ManagedDimension {
    dimension: SerializableDimension;
    currentHash: SHA256Hash<DimensionState> | null;
}

/**
 * DimensionStateManager - Centralized dimension persistence
 */
export class DimensionStateManager {
    private dimensions = new Map<string, ManagedDimension>();
    private storage: DimensionStateStorage | null = null;
    private initialized = false;

    /**
     * Initialize with storage functions
     */
    async init(storage: DimensionStateStorage): Promise<void> {
        if (this.initialized) return;
        this.storage = storage;
        this.initialized = true;
        console.log('[DimensionStateManager] Initialized');
    }

    /**
     * Register a dimension for persistence management
     */
    registerDimension(dimension: SerializableDimension): void {
        if (this.dimensions.has(dimension.dimensionName)) {
            console.warn(`[DimensionStateManager] Dimension ${dimension.dimensionName} already registered`);
            return;
        }

        this.dimensions.set(dimension.dimensionName, {
            dimension,
            currentHash: null
        });

        console.log(`[DimensionStateManager] Registered dimension: ${dimension.dimensionName}`);
    }

    /**
     * Save a dimension's current state
     *
     * @returns Hash of stored state, or null if storage not initialized
     */
    async save(dimensionName: string): Promise<SHA256Hash<DimensionState> | null> {
        if (!this.storage) {
            console.warn('[DimensionStateManager] Storage not initialized, skipping save');
            return null;
        }

        const managed = this.dimensions.get(dimensionName);
        if (!managed) {
            throw new Error(`[DimensionStateManager] Unknown dimension: ${dimensionName}`);
        }

        const {dimension} = managed;
        const state = dimension.serialize();
        const entryCount = dimension.getEntryCount();

        const stateObj: DimensionState = {
            $type$: 'DimensionState',
            dimensionName,
            state,
            entryCount,
            updated: Date.now()
        };

        const result = await this.storage.storeUnversionedObject(stateObj);
        managed.currentHash = result.hash;

        console.log(`[DimensionStateManager] Saved ${dimensionName}: ${entryCount} entries`);
        return result.hash;
    }

    /**
     * Load a dimension's state from a hash
     *
     * @returns true if loaded, false if hash was null or load failed
     */
    async load(dimensionName: string, hash: SHA256Hash<DimensionState>): Promise<boolean> {
        if (!this.storage) {
            console.warn('[DimensionStateManager] Storage not initialized, skipping load');
            return false;
        }

        const managed = this.dimensions.get(dimensionName);
        if (!managed) {
            throw new Error(`[DimensionStateManager] Unknown dimension: ${dimensionName}`);
        }

        try {
            const stateObj = await this.storage.getObject(hash);

            if (stateObj.dimensionName !== dimensionName) {
                console.error(`[DimensionStateManager] Hash mismatch: expected ${dimensionName}, got ${stateObj.dimensionName}`);
                return false;
            }

            managed.dimension.deserialize(stateObj.state);
            managed.currentHash = hash;

            console.log(`[DimensionStateManager] Loaded ${dimensionName}: ${stateObj.entryCount} entries`);
            return true;
        } catch (error) {
            console.error(`[DimensionStateManager] Failed to load ${dimensionName}:`, error);
            return false;
        }
    }

    /**
     * Get the current state hash for a dimension
     */
    getCurrentHash(dimensionName: string): SHA256Hash<DimensionState> | null {
        return this.dimensions.get(dimensionName)?.currentHash ?? null;
    }

    /**
     * Save all registered dimensions
     *
     * @returns Map of dimension name to hash
     */
    async saveAll(): Promise<Map<string, SHA256Hash<DimensionState> | null>> {
        const results = new Map<string, SHA256Hash<DimensionState> | null>();

        for (const name of this.dimensions.keys()) {
            const hash = await this.save(name);
            results.set(name, hash);
        }

        return results;
    }

    /**
     * Get all current state hashes
     */
    getAllHashes(): Map<string, SHA256Hash<DimensionState> | null> {
        const hashes = new Map<string, SHA256Hash<DimensionState> | null>();
        for (const [name, managed] of this.dimensions) {
            hashes.set(name, managed.currentHash);
        }
        return hashes;
    }

    /**
     * List registered dimensions
     */
    listDimensions(): string[] {
        return Array.from(this.dimensions.keys());
    }

    /**
     * Check if a dimension is registered
     */
    hasDimension(name: string): boolean {
        return this.dimensions.has(name);
    }

    /**
     * Save dimension state AND persist the reference for automatic loading.
     *
     * This saves the state as an unversioned object, then stores a versioned
     * reference object that points to it. On restart, loadLatest() can find
     * and restore this state.
     *
     * Requires optional storage functions to be provided at init.
     *
     * @returns Hash of stored state, or null if storage not initialized
     */
    async saveAndPersistRef(dimensionName: string): Promise<SHA256Hash<DimensionState> | null> {
        console.log(`[DimensionStateManager] saveAndPersistRef called for ${dimensionName}`);

        // First save the state
        const stateHash = await this.save(dimensionName);
        if (!stateHash) {
            console.log('[DimensionStateManager] saveAndPersistRef: save returned null, returning early');
            return null;
        }

        // Check if reference storage is available
        console.log(`[DimensionStateManager] saveAndPersistRef: checking storage.storeVersionedObject = ${!!this.storage?.storeVersionedObject}`);
        if (!this.storage?.storeVersionedObject) {
            console.warn('[DimensionStateManager] Reference storage not available, state saved but not reference');
            return stateHash;
        }

        // Create and store the reference object
        const ref: DimensionStateReference = {
            $type$: 'DimensionStateReference',
            dimensionName,
            stateHash: stateHash as string,
            updated: Date.now()
        };

        try {
            await this.storage.storeVersionedObject(ref);
            console.log(`[DimensionStateManager] Persisted state reference for ${dimensionName}`);
        } catch (error) {
            console.error(`[DimensionStateManager] Failed to persist reference for ${dimensionName}:`, error);
        }

        return stateHash;
    }

    /**
     * Load the latest saved state for a dimension.
     *
     * Looks up the persisted reference to find the latest state hash,
     * then loads that state. This allows automatic state restoration on startup.
     *
     * Requires optional storage functions to be provided at init.
     *
     * @returns true if loaded, false if no saved state found or load failed
     */
    async loadLatest(dimensionName: string): Promise<boolean> {
        if (!this.storage) {
            console.warn('[DimensionStateManager] Storage not initialized, skipping loadLatest');
            return false;
        }

        // Check if reference loading is available
        if (!this.storage.getObjectByIdHash || !this.storage.calculateIdHashOfObj) {
            console.warn('[DimensionStateManager] Reference loading not available, cannot loadLatest');
            return false;
        }

        const managed = this.dimensions.get(dimensionName);
        if (!managed) {
            throw new Error(`[DimensionStateManager] Unknown dimension: ${dimensionName}`);
        }

        try {
            // Create a reference object to calculate its ID hash
            const refTemplate: DimensionStateReference = {
                $type$: 'DimensionStateReference',
                dimensionName,
                stateHash: '', // Not used for ID calculation
                updated: 0    // Not used for ID calculation
            };

            // Calculate the ID hash for this dimension's reference
            const refIdHash = await this.storage.calculateIdHashOfObj(refTemplate);

            // Try to load the reference
            const {obj: ref} = await this.storage.getObjectByIdHash(refIdHash);

            if (!ref || !ref.stateHash) {
                console.log(`[DimensionStateManager] No saved state reference found for ${dimensionName}`);
                return false;
            }

            // Load the state using the hash from the reference
            const stateHash = ref.stateHash as SHA256Hash<DimensionState>;
            const success = await this.load(dimensionName, stateHash);

            if (success) {
                console.log(`[DimensionStateManager] Loaded latest state for ${dimensionName} from reference`);
            }

            return success;
        } catch (error: any) {
            // Not found is expected on first run
            if (error.message?.includes('not found') || error.message?.includes('No object found')) {
                console.log(`[DimensionStateManager] No previous state for ${dimensionName} (first run)`);
                return false;
            }
            console.error(`[DimensionStateManager] Error loading latest state for ${dimensionName}:`, error);
            return false;
        }
    }

    /**
     * Load latest state for all registered dimensions
     *
     * @returns Map of dimension name to success status
     */
    async loadAllLatest(): Promise<Map<string, boolean>> {
        const results = new Map<string, boolean>();

        for (const name of this.dimensions.keys()) {
            const success = await this.loadLatest(name);
            results.set(name, success);
        }

        return results;
    }

    /**
     * Save state AND persist reference for all registered dimensions
     *
     * @returns Map of dimension name to hash
     */
    async saveAllAndPersistRefs(): Promise<Map<string, SHA256Hash<DimensionState> | null>> {
        const results = new Map<string, SHA256Hash<DimensionState> | null>();

        for (const name of this.dimensions.keys()) {
            const hash = await this.saveAndPersistRef(name);
            results.set(name, hash);
        }

        return results;
    }
}
