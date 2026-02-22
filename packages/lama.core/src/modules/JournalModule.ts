// packages/lama.core/modules/JournalModule.ts
/**
 * JournalModule - Persisted index for Assembly queries
 *
 * Persists AssemblyDimension index via cube.core DimensionStateManager.
 *
 * Responsibilities:
 * - Listen to Story creation events and index new Assemblies
 * - Provide query interface via JournalPlan
 * - Persist/load AssemblyDimension state via DimensionStateManager
 */
import type { Module } from '@refinio/api';
import { planRegistry } from '@refinio/api/registry';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Instance, Person } from '@refinio/one.core/lib/recipes.js';

// Plan system imports
import { StoryFactory } from '@refinio/api/plan-system';
import { AssemblyPlan, AssemblyListener, JournalPlan, AssemblyDimension } from '@refinio/assembly.core';

// cube.core imports for dimension persistence
import { DimensionStateManager } from '@refinio/cube.core';
import { createOneCoreStorageAdapter } from '../utils/dimensionStorage.js';

// ONE.core storage imports (for AssemblyPlan adapters)
import { storeVersionedObject, getObjectByIdHash, getCurrentVersionHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { getInstanceOwnerIdHash, getInstanceIdHash } from '@refinio/one.core/lib/instance.js';

// Event recording
import { EventRecordingPlan } from '../plans/EventRecordingPlan.js';

/**
 * JournalModule - Persisted index for Assembly queries
 *
 * Supplies: AssemblyPlan, AssemblyListener, AssemblyDimension, JournalPlan, EventRecordingPlan
 * Demands: OneCore, LeuteModel, StoryFactory
 */
export class JournalModule implements Module {
  readonly name = 'JournalModule';

  static demands = [
    { targetType: 'OneCore', required: true },
    { targetType: 'LeuteModel', required: true },
    { targetType: 'StoryFactory', required: true }
  ];

  static supplies = [
    { targetType: 'AssemblyPlan' },
    { targetType: 'AssemblyListener' },
    { targetType: 'AssemblyDimension' },
    { targetType: 'JournalPlan' },
    { targetType: 'EventRecordingPlan' }
  ];

  private deps: {
    oneCore?: any;
    leuteModel?: LeuteModel;
    storyFactory?: StoryFactory;
  } = {};

  // Journal components
  public storyFactory!: StoryFactory;
  public assemblyPlan!: AssemblyPlan;
  public assemblyListener!: AssemblyListener;
  public journalPlan!: JournalPlan;
  public assemblyDimension!: AssemblyDimension;
  public eventRecordingPlan!: EventRecordingPlan;

  // Dimension persistence
  private dimensionStateManager!: DimensionStateManager;
  private lastSavedHash: SHA256Hash<any> | null = null;  // DimensionState not in HashTypes

  async init(): Promise<void> {
    if (!this.hasRequiredDeps()) {
      throw new Error('JournalModule missing required dependencies');
    }

    console.log('[JournalModule] Initializing journal module...');

    const { oneCore, leuteModel, storyFactory } = this.deps;

    // Use the demanded StoryFactory from ModuleRegistry
    if (!storyFactory) {
      throw new Error('JournalModule requires StoryFactory');
    }
    this.storyFactory = storyFactory;
    console.log('[JournalModule] Using StoryFactory from ModuleRegistry');

    // Create adapters for ONE.core storage functions
    const storeVersionedObjectAdapter = async (obj: any) => {
      const result = await storeVersionedObject(obj);
      return {
        hash: result.hash,
        idHash: result.idHash,
        versionHash: result.hash // versionHash is the same as hash for versioned objects
      };
    };

    const getObjectByIdHashAdapter = async (idHash: any) => {
      const result = await getObjectByIdHash(idHash);
      return result.obj;
    };

    const getObjectAdapter = async (hash: any) => {
      const result = await getObject(hash);
      return result;
    };

    // Initialize AssemblyPlan for audit trail
    this.assemblyPlan = new AssemblyPlan({
      oneCore: oneCore!,
      storeVersionedObject: storeVersionedObjectAdapter,
      getObjectByIdHash: getObjectByIdHashAdapter,
      getObject: getObjectAdapter
    });

    console.log('[JournalModule] AssemblyPlan initialized');

    // Create and initialize AssemblyDimension for indexed queries
    this.assemblyDimension = new AssemblyDimension();
    await this.assemblyDimension.init();

    // Initialize DimensionStateManager for persistence
    this.dimensionStateManager = new DimensionStateManager();
    await this.dimensionStateManager.init(createOneCoreStorageAdapter());
    this.dimensionStateManager.registerDimension(this.assemblyDimension);

    // Load saved state from previous session (if any)
    const loaded = await this.dimensionStateManager.loadLatest('assembly');
    if (loaded) {
      const stats = this.assemblyDimension.getStats?.();
      console.log(`[JournalModule] Restored AssemblyDimension state: ${stats?.totalAssemblies || 0} assemblies`);
    } else {
      console.log('[JournalModule] No previous AssemblyDimension state found (first run or no data)');
    }

    console.log('[JournalModule] AssemblyDimension and DimensionStateManager initialized');

    // Create AssemblyListener to connect StoryFactory to Assembly creation
    // Include assemblyDimension and getPlan so new Assemblies are indexed
    // onIndexed triggers persistence immediately when assemblies are indexed
    this.assemblyListener = new AssemblyListener({
      storyFactory: this.storyFactory,
      assemblyPlan: this.assemblyPlan,
      assemblyDimension: this.assemblyDimension,
      getPlan: getObjectByIdHashAdapter as any,  // Cast to bypass type constraint
      onIndexed: async () => {
        await this.dimensionStateManager.saveAndPersistRef('assembly');
      }
    });

    // Initialize the listener to start listening to Story creation events
    this.assemblyListener.init();
    console.log('[JournalModule] AssemblyListener initialized and listening');

    // Create JournalPlan for journal queries using AssemblyDimension
    this.journalPlan = new JournalPlan({
      assemblyDimension: this.assemblyDimension
    });
    console.log('[JournalModule] JournalPlan created for journal queries');

    // Create EventRecordingPlan for all platforms
    const ownerId = getInstanceOwnerIdHash();
    if (!ownerId) {
      throw new Error('[JournalModule] getInstanceOwnerIdHash() returned undefined - ONE.core instance not initialized');
    }
    const instanceIdHash = getInstanceIdHash();

    this.eventRecordingPlan = new EventRecordingPlan({
      assemblyPlan: this.assemblyPlan,
      assemblyDimension: this.assemblyDimension,
      ownerId: ownerId as SHA256IdHash<Person>,
      instanceIdHash: instanceIdHash as SHA256IdHash<any>,
      getInstanceVersionHash: async () => {
        if (!instanceIdHash) {
          throw new Error('Instance ID not available');
        }
        const versionHash = await getCurrentVersionHash(instanceIdHash as SHA256IdHash<Instance>);
        if (!versionHash) {
          throw new Error('Failed to get Instance version hash');
        }
        return versionHash;
      },
      onIndexed: async () => {
        await this.dimensionStateManager.saveAndPersistRef('assembly');
      }
    });
    console.log('[JournalModule] EventRecordingPlan created');

    console.log('[JournalModule] Initialized');
  }

  /**
   * Save the current AssemblyDimension state
   * Call this periodically or after indexing new assemblies
   */
  async saveState(): Promise<SHA256Hash<any> | null> {
    const hash = await this.dimensionStateManager.save('assembly');
    if (hash) {
      this.lastSavedHash = hash;
      console.log(`[JournalModule] Saved dimension state: ${hash}`);
    }
    return hash;
  }

  /**
   * Load AssemblyDimension state from a previous hash
   */
  async loadState(hash: SHA256Hash<any>): Promise<boolean> {
    const success = await this.dimensionStateManager.load('assembly', hash as any);
    if (success) {
      this.lastSavedHash = hash;
      console.log(`[JournalModule] Loaded dimension state: ${hash}`);
    }
    return success;
  }

  /**
   * Get the last saved state hash
   */
  getLastSavedHash(): SHA256Hash<any> | null {
    return this.lastSavedHash;
  }

  async shutdown(): Promise<void> {
    console.log('[JournalModule] Shutting down...');

    // Save state and persist reference before shutdown
    const stats = this.assemblyDimension?.getStats?.();
    console.log(`[JournalModule] Saving state with ${stats?.totalAssemblies || 0} assemblies...`);
    await this.dimensionStateManager?.saveAndPersistRef?.('assembly');

    // Cleanup AssemblyListener
    if (this.assemblyListener) {
      this.assemblyListener.destroy();
      console.log('[JournalModule] AssemblyListener destroyed');
    }

    // Do NOT clear assemblyDimension - it's backed by ONE.core storage.
    // The in-memory index stays valid across restarts within the same process.

    console.log('[JournalModule] Shutdown complete');
  }

  setDependency(targetType: string, instance: any): void {
    const key = targetType.charAt(0).toLowerCase() + targetType.slice(1);
    this.deps[key as keyof typeof this.deps] = instance;
  }

  emitSupplies(registry: any): void {
    // StoryFactory is demanded from ModuleRegistry, not supplied here
    registry.supply('AssemblyPlan', this.assemblyPlan);
    registry.supply('AssemblyListener', this.assemblyListener);
    registry.supply('AssemblyDimension', this.assemblyDimension);
    registry.supply('JournalPlan', this.journalPlan);
    registry.supply('EventRecordingPlan', this.eventRecordingPlan);

    // Self-register plans with PlanRegistry
    planRegistry.register('journal', this.journalPlan, { description: 'Journal and audit trail operations', version: '1.0.0' });
    planRegistry.register('assembly', this.assemblyPlan, { description: 'Assembly operations', version: '1.0.0' });
    planRegistry.register('eventRecording', this.eventRecordingPlan, { description: 'Event recording for journal', version: '1.0.0' });
  }

  private hasRequiredDeps(): boolean {
    return !!(
      this.deps.oneCore &&
      this.deps.leuteModel &&
      this.deps.storyFactory
    );
  }
}
