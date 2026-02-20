/**
 * SettingsModule - ModuleRegistry integration for settings
 *
 * Integrates with refinio.api's ModuleRegistry for:
 * - Dependency injection (demands OneCore/Instance)
 * - Supplies SettingsPlan to other modules
 * - Proper initialization order
 * - Cleanup on shutdown
 *
 * @example
 * ```typescript
 * // In refinio.api initialization
 * const moduleRegistry = new ModuleRegistry();
 *
 * // Supply core dependencies
 * moduleRegistry.supply('OneCore', oneCoreInstance);
 * moduleRegistry.supply('InstanceIdHash', instanceIdHash);
 *
 * // Register settings module
 * moduleRegistry.register(new SettingsModule());
 *
 * // Initialize all modules (handles dependency order)
 * await moduleRegistry.initAll();
 *
 * // SettingsPlan is now available to other modules
 * ```
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Instance } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * Module interface (compatible with refinio.api ModuleRegistry)
 *
 * Defined locally to avoid cross-package dependency.
 */
export interface Module {
  readonly name: string;
  init(): Promise<void>;
  shutdown(): Promise<void>;
  setDependency(targetType: string, instance: any): void;
  emitSupplies(registry: { supply: (targetType: string, instance: any) => void }): void;
}

import { InstanceSettingsStorage } from '../storage/InstanceSettingsStorage.js';
import { SettingsPlan, SettingsPlanMetadata } from './SettingsPlan.js';

/**
 * Static metadata for dependency injection
 */
const SettingsModuleMetadata = {
  demands: [
    { targetType: 'InstanceIdHash', required: true },
  ],
  supplies: [
    { targetType: 'SettingsPlan' },
    { targetType: 'InstanceSettingsStorage' },
  ],
};

/**
 * Settings module for ModuleRegistry
 */
export class SettingsModule implements Module {
  static demands = SettingsModuleMetadata.demands;
  static supplies = SettingsModuleMetadata.supplies;

  readonly name = 'SettingsModule';

  private instanceIdHash: SHA256IdHash<Instance> | null = null;
  private storage: InstanceSettingsStorage | null = null;
  private plan: SettingsPlan | null = null;

  /**
   * Inject a dependency (called by ModuleRegistry before init)
   */
  setDependency(targetType: string, instance: any): void {
    switch (targetType) {
      case 'InstanceIdHash':
        this.instanceIdHash = instance;
        break;
    }
  }

  /**
   * Initialize the module
   */
  async init(): Promise<void> {
    if (!this.instanceIdHash) {
      throw new Error('SettingsModule requires InstanceIdHash dependency');
    }

    // Create storage
    this.storage = new InstanceSettingsStorage({
      instanceIdHash: this.instanceIdHash,
    });

    // Create plan wrapping storage
    this.plan = new SettingsPlan(this.storage);

    console.log('[SettingsModule] Initialized');
  }

  /**
   * Shutdown the module
   */
  async shutdown(): Promise<void> {
    // Clear references
    this.storage = null;
    this.plan = null;
    console.log('[SettingsModule] Shut down');
  }

  /**
   * Emit supplies after initialization (called by ModuleRegistry)
   */
  emitSupplies(registry: { supply: (targetType: string, instance: any) => void }): void {
    if (this.plan) {
      registry.supply('SettingsPlan', this.plan);
    }
    if (this.storage) {
      registry.supply('InstanceSettingsStorage', this.storage);
    }
  }

  /**
   * Get the SettingsPlan instance (for direct access)
   */
  getPlan(): SettingsPlan | null {
    return this.plan;
  }

  /**
   * Get the storage instance (for direct access)
   */
  getStorage(): InstanceSettingsStorage | null {
    return this.storage;
  }

  /**
   * Get plan metadata for PlanRegistry registration
   */
  getPlanMetadata() {
    return SettingsPlanMetadata;
  }
}

/**
 * Factory function for creating SettingsModule
 */
export function createSettingsModule(): SettingsModule {
  return new SettingsModule();
}

/**
 * Helper to register SettingsPlan with PlanRegistry
 *
 * @example
 * ```typescript
 * const planRegistry = new PlanRegistry();
 * const settingsModule = moduleRegistry.getModule<SettingsModule>('SettingsModule');
 *
 * registerSettingsPlan(planRegistry, settingsModule!.getPlan()!);
 *
 * // Now invoke via:
 * await planRegistry.execute('settings', 'getAll');
 * ```
 */
export function registerSettingsPlan(
  registry: { register: (name: string, plan: any, metadata?: any) => void },
  plan: SettingsPlan
): void {
  registry.register('settings', plan, SettingsPlanMetadata);
}
