/**
 * DynamicSettingsStorage - ONE.core storage for dynamic settings sections
 *
 * Stores settings as JSON blob in ONE.core, with sensitive fields
 * stored separately in SettingsStore (encrypted, local-only).
 */

import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import { SettingsStore } from '@refinio/one.core-exp/lib/system/settings-store.js';

import { SettingsRegistry, type AllSettings, type SectionValues } from '../registry/SettingsRegistry.js';

export interface DynamicSettingsStorageDeps {
  userEmail: string;
}

type SettingsListener = (settings: AllSettings) => void;

/**
 * Dynamic settings storage that adapts to registered sections
 */
export class DynamicSettingsStorage {
  private listeners: Set<SettingsListener> = new Set();
  private cachedSettings: AllSettings | null = null;

  constructor(private deps: DynamicSettingsStorageDeps) {}

  /**
   * Get all settings (loads from storage + merges with defaults for new sections)
   */
  async get(): Promise<AllSettings> {
    if (this.cachedSettings) {
      return this.cachedSettings;
    }

    try {
      const idHash = await this.getIdHash();
      const result = await getObjectByIdHash(idHash as any);

      if (result) {
        const stored = result as unknown as StoredDynamicSettings;
        const settings = this.deserialize(stored);

        // Load sensitive fields from SettingsStore
        await this.loadSensitiveFields(settings);

        // Merge with defaults for any newly registered sections
        const defaults = SettingsRegistry.getDefaults();
        for (const [sectionId, defaultValues] of Object.entries(defaults)) {
          if (!settings[sectionId]) {
            settings[sectionId] = defaultValues;
          } else {
            // Merge in any new fields
            settings[sectionId] = { ...defaultValues, ...settings[sectionId] };
          }
        }

        this.cachedSettings = settings;
        return settings;
      }
    } catch (error) {
      console.log('[DynamicSettingsStorage] No existing settings, using defaults');
    }

    // No stored settings, use defaults
    const defaults = SettingsRegistry.getDefaults();
    this.cachedSettings = defaults;
    await this.store(defaults);

    return defaults;
  }

  /**
   * Get settings for a specific section
   */
  async getSection(sectionId: string): Promise<SectionValues> {
    const all = await this.get();
    const section = SettingsRegistry.getSection(sectionId);

    if (!all[sectionId] && section) {
      return SettingsRegistry.getSectionDefaults(section);
    }

    return all[sectionId] ?? {};
  }

  /**
   * Update settings for a specific section
   */
  async updateSection(sectionId: string, values: Partial<SectionValues>): Promise<AllSettings> {
    const current = await this.get();
    const currentSection = current[sectionId] ?? {};

    const updated: AllSettings = {
      ...current,
      [sectionId]: { ...currentSection, ...values },
    };

    // Extract and store sensitive fields separately
    await this.storeSensitiveFields(sectionId, values);

    await this.store(updated);
    this.cachedSettings = updated;
    this.notifyListeners(updated);

    return updated;
  }

  /**
   * Update a single field
   */
  async updateField(sectionId: string, key: string, value: any): Promise<AllSettings> {
    return this.updateSection(sectionId, { [key]: value });
  }

  /**
   * Reset a section to defaults
   */
  async resetSection(sectionId: string): Promise<AllSettings> {
    const section = SettingsRegistry.getSection(sectionId);
    if (!section) {
      throw new Error(`Unknown section: ${sectionId}`);
    }

    const defaults = SettingsRegistry.getSectionDefaults(section);
    return this.updateSection(sectionId, defaults);
  }

  /**
   * Reset all settings to defaults
   */
  async resetAll(): Promise<AllSettings> {
    const defaults = SettingsRegistry.getDefaults();
    await this.store(defaults);
    this.cachedSettings = defaults;
    this.notifyListeners(defaults);
    return defaults;
  }

  /**
   * Subscribe to settings changes
   */
  subscribe(listener: SettingsListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Invalidate cache
   */
  invalidateCache(): void {
    this.cachedSettings = null;
  }

  // ============================================================================
  // Private
  // ============================================================================

  private async getIdHash(): Promise<string> {
    const idObj = {
      $type$: 'DynamicSettings',
      userEmail: this.deps.userEmail,
    };
    return await calculateIdHashOfObj(idObj) as string;
  }

  private async store(settings: AllSettings): Promise<void> {
    // Remove sensitive fields before storing in ONE.core
    const sanitized = this.removeSensitiveFields(settings);

    const stored: StoredDynamicSettings = {
      $type$: 'DynamicSettings',
      userEmail: this.deps.userEmail,
      updatedAt: Date.now(),
      sectionsJson: JSON.stringify(sanitized),
    };

    await storeVersionedObject(stored as any);
  }

  private deserialize(stored: StoredDynamicSettings): AllSettings {
    try {
      return JSON.parse(stored.sectionsJson);
    } catch {
      return {};
    }
  }

  private removeSensitiveFields(settings: AllSettings): AllSettings {
    const result: AllSettings = {};
    const sensitiveFields = SettingsRegistry.getSensitiveFields();

    for (const [sectionId, values] of Object.entries(settings)) {
      result[sectionId] = { ...values };

      // Remove sensitive fields
      for (const { sectionId: sid, key } of sensitiveFields) {
        if (sid === sectionId) {
          delete result[sectionId][key];
        }
      }
    }

    return result;
  }

  private async storeSensitiveFields(sectionId: string, values: Partial<SectionValues>): Promise<void> {
    const section = SettingsRegistry.getSection(sectionId);
    if (!section) return;

    for (const field of section.fields) {
      if (field.sensitive && field.key in values) {
        const storageKey = `settings.${sectionId}.${field.key}`;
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
        console.error('[DynamicSettingsStorage] Listener error:', error);
      }
    }
  }
}

/**
 * ONE.core storage format
 */
interface StoredDynamicSettings {
  $type$: 'DynamicSettings';
  userEmail: string;
  updatedAt: number;
  sectionsJson: string; // JSON blob of all non-sensitive settings
}
