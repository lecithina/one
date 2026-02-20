/**
 * InstanceSettingsStorage - ONE.core native settings storage
 *
 * Stores settings as proper versioned ONE.core objects:
 * - InstanceSettings: compound object with references to module settings
 * - ModuleSettings: per-module versioned objects
 *
 * Enables:
 * - Remote management via IoM
 * - Fine-grained CHUM sync
 * - Access control per module
 * - Orchestration across instances
 */

import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import { SettingsStore } from '@refinio/one.core-exp/lib/system/settings-store.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Instance } from '@refinio/one.core-exp/lib/recipes.js';

import { SettingsRegistry, type SectionValues, type AllSettings } from '../registry/SettingsRegistry.js';

/**
 * InstanceSettings ONE.core object
 */
export interface InstanceSettings {
  $type$: 'InstanceSettings';
  instance: SHA256IdHash<Instance>;
  modules: Map<string, SHA256IdHash<ModuleSettings>>;
  updatedAt: number;
}

/**
 * ModuleSettings ONE.core object
 */
export interface ModuleSettings {
  $type$: 'ModuleSettings';
  moduleId: string;
  instance: SHA256IdHash<Instance>;
  data: Record<string, any>;
  schemaVersion: number;
  updatedAt: number;
}

export interface InstanceSettingsStorageDeps {
  instanceIdHash: SHA256IdHash<Instance>;
}

type SettingsListener = (settings: AllSettings) => void;

/**
 * Settings storage using proper ONE.core versioned objects
 */
export class InstanceSettingsStorage {
  private listeners: Set<SettingsListener> = new Set();
  private cachedSettings: AllSettings | null = null;
  private instanceSettingsIdHash: SHA256IdHash<InstanceSettings> | null = null;

  constructor(private deps: InstanceSettingsStorageDeps) {}

  /**
   * Get all settings for this instance
   */
  async get(): Promise<AllSettings> {
    if (this.cachedSettings) {
      return this.cachedSettings;
    }

    const settings: AllSettings = {};

    // Load InstanceSettings compound object
    const instanceSettings = await this.loadInstanceSettings();

    if (instanceSettings) {
      // Load each module's settings
      for (const [moduleId, moduleSettingsIdHash] of instanceSettings.modules) {
        const moduleSettings = await this.loadModuleSettings(moduleSettingsIdHash);
        if (moduleSettings) {
          settings[moduleId] = moduleSettings.data;
        }
      }
    }

    // Merge with defaults for any registered sections not yet stored
    const defaults = SettingsRegistry.getDefaults();
    for (const [sectionId, defaultValues] of Object.entries(defaults)) {
      if (!settings[sectionId]) {
        settings[sectionId] = defaultValues;
      } else {
        // Merge in any new fields from schema
        settings[sectionId] = { ...defaultValues, ...settings[sectionId] };
      }
    }

    // Load sensitive fields from SettingsStore
    await this.loadSensitiveFields(settings);

    this.cachedSettings = settings;
    return settings;
  }

  /**
   * Get settings for a specific module
   */
  async getSection(moduleId: string): Promise<SectionValues> {
    const all = await this.get();
    return all[moduleId] ?? SettingsRegistry.getSectionDefaults(
      SettingsRegistry.getSection(moduleId)!
    );
  }

  /**
   * Update settings for a specific module
   * Creates/updates the ModuleSettings versioned object
   */
  async updateSection(moduleId: string, values: Partial<SectionValues>): Promise<AllSettings> {
    const current = await this.get();
    const currentSection = current[moduleId] ?? {};
    const updated = { ...currentSection, ...values };

    // Store sensitive fields separately
    await this.storeSensitiveFields(moduleId, values);

    // Remove sensitive fields before storing in ONE.core
    const sanitized = this.removeSensitiveFieldsFromSection(moduleId, updated);

    // Create/update ModuleSettings object
    const moduleSettings: ModuleSettings = {
      $type$: 'ModuleSettings',
      moduleId,
      instance: this.deps.instanceIdHash,
      data: sanitized,
      schemaVersion: 1,
      updatedAt: Date.now(),
    };

    console.log('[InstanceSettingsStorage] updateSection - storing ModuleSettings:', moduleId, 'data:', JSON.stringify(sanitized));
    const result = await storeVersionedObject(moduleSettings as any);
    const moduleIdHash = result.idHash as SHA256IdHash<ModuleSettings>;
    console.log('[InstanceSettingsStorage] updateSection - stored ModuleSettings idHash:', moduleIdHash);

    // Update InstanceSettings to reference this module
    await this.updateInstanceSettingsReference(moduleId, moduleIdHash);
    console.log('[InstanceSettingsStorage] updateSection - updated InstanceSettings reference');

    // Update cache
    current[moduleId] = updated;
    this.cachedSettings = current;
    this.notifyListeners(current);

    return current;
  }

  /**
   * Update a single field
   */
  async updateField(moduleId: string, key: string, value: any): Promise<AllSettings> {
    return this.updateSection(moduleId, { [key]: value });
  }

  /**
   * Reset a module to defaults
   */
  async resetSection(moduleId: string): Promise<AllSettings> {
    const section = SettingsRegistry.getSection(moduleId);
    if (!section) {
      throw new Error(`Unknown section: ${moduleId}`);
    }
    const defaults = SettingsRegistry.getSectionDefaults(section);
    return this.updateSection(moduleId, defaults);
  }

  /**
   * Subscribe to settings changes
   */
  subscribe(listener: SettingsListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Invalidate cache (call after external changes like CHUM sync)
   */
  invalidateCache(): void {
    this.cachedSettings = null;
  }

  /**
   * Get the InstanceSettings idHash for remote access
   */
  getInstanceSettingsIdHash(): SHA256IdHash<InstanceSettings> | null {
    return this.instanceSettingsIdHash;
  }

  // ============================================================================
  // Private
  // ============================================================================

  private async loadInstanceSettings(): Promise<InstanceSettings | null> {
    try {
      const idObj = {
        $type$: 'InstanceSettings',
        instance: this.deps.instanceIdHash,
      };
      console.log('[InstanceSettingsStorage] loadInstanceSettings - instanceIdHash:', this.deps.instanceIdHash);
      const idHash = await calculateIdHashOfObj(idObj) as SHA256IdHash<InstanceSettings>;
      this.instanceSettingsIdHash = idHash;
      console.log('[InstanceSettingsStorage] loadInstanceSettings - computed idHash:', idHash);

      const result = await getObjectByIdHash(idHash as any);
      console.log('[InstanceSettingsStorage] loadInstanceSettings - getObjectByIdHash result:', result ? 'FOUND' : 'NOT FOUND');
      if (result) {
        console.log('[InstanceSettingsStorage] loadInstanceSettings - modules:', Array.from((result.obj as any).modules?.keys?.() || []));
        return result.obj as unknown as InstanceSettings;
      }
    } catch (error) {
      console.log('[InstanceSettingsStorage] No existing InstanceSettings, error:', error);
    }
    return null;
  }

  private async loadModuleSettings(idHash: SHA256IdHash<ModuleSettings>): Promise<ModuleSettings | null> {
    try {
      const result = await getObjectByIdHash(idHash as any);
      if (result) {
        return result.obj as unknown as ModuleSettings;
      }
    } catch (error) {
      console.warn('[InstanceSettingsStorage] Failed to load ModuleSettings:', idHash);
    }
    return null;
  }

  private async updateInstanceSettingsReference(
    moduleId: string,
    moduleIdHash: SHA256IdHash<ModuleSettings>
  ): Promise<void> {
    // Load or create InstanceSettings
    let instanceSettings = await this.loadInstanceSettings();

    const modules = instanceSettings?.modules
      ? new Map(instanceSettings.modules)
      : new Map<string, SHA256IdHash<ModuleSettings>>();

    modules.set(moduleId, moduleIdHash);

    const updated: InstanceSettings = {
      $type$: 'InstanceSettings',
      instance: this.deps.instanceIdHash,
      modules,
      updatedAt: Date.now(),
    };

    await storeVersionedObject(updated as any);
  }

  private removeSensitiveFieldsFromSection(moduleId: string, values: SectionValues): SectionValues {
    const section = SettingsRegistry.getSection(moduleId);
    if (!section) return values;

    const result = { ...values };
    for (const field of section.fields) {
      if (field.sensitive) {
        delete result[field.key];
      }
    }
    return result;
  }

  private async storeSensitiveFields(moduleId: string, values: Partial<SectionValues>): Promise<void> {
    const section = SettingsRegistry.getSection(moduleId);
    if (!section) return;

    for (const field of section.fields) {
      if (field.sensitive && field.key in values) {
        const storageKey = `settings.${moduleId}.${field.key}`;
        const value = values[field.key];
        if (value !== undefined && value !== null) {
          await SettingsStore.setItem(storageKey, String(value));
        }
      }
    }
  }

  private async loadSensitiveFields(settings: AllSettings): Promise<void> {
    const sensitiveFields = SettingsRegistry.getSensitiveFields();

    for (const { sectionId, key } of sensitiveFields) {
      const storageKey = `settings.${sectionId}.${key}`;
      const value = await SettingsStore.getItem(storageKey);

      if (value !== null) {
        if (!settings[sectionId]) {
          settings[sectionId] = {};
        }
        settings[sectionId][key] = value;
      }
    }
  }

  private notifyListeners(settings: AllSettings): void {
    for (const listener of this.listeners) {
      try {
        listener(settings);
      } catch (error) {
        console.error('[InstanceSettingsStorage] Listener error:', error);
      }
    }
  }
}
