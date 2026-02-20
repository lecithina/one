/**
 * SettingsPlan - refinio.api Plan for settings operations
 *
 * Exposes settings CRUD operations via PlanRegistry for remote orchestration.
 * Enables IoM to manage instance settings over QUIC/REST/MCP transports.
 *
 * Operations:
 * - settings:getAll - Get all settings for the instance
 * - settings:getSection - Get settings for a specific module
 * - settings:updateSection - Update settings for a module
 * - settings:updateField - Update a single field
 * - settings:resetSection - Reset a module to defaults
 * - settings:listModules - List all registered settings modules
 *
 * @example
 * ```typescript
 * // Register with PlanRegistry
 * const settingsPlan = new SettingsPlan(instanceSettingsStorage);
 * registry.register('settings', settingsPlan);
 *
 * // Remote invocation
 * const result = await registry.execute('settings', 'getSection', { moduleId: 'tts' });
 * console.log(result.product); // { defaultModel: 'chatterbox', speed: 1.0 }
 * ```
 */

import { SettingsStore } from '@refinio/one.core-exp/lib/system/settings-store.js';
import type { InstanceSettingsStorage } from '../storage/InstanceSettingsStorage.js';
import { SettingsRegistry, type AllSettings, type SectionValues, type SettingsSection } from '../registry/SettingsRegistry.js';

// Known API key providers
const API_KEY_PROVIDERS = ['anthropic', 'openai', 'google', 'mistral', 'cohere', 'deepseek'] as const;

// ============================================================================
// Request/Response Types
// ============================================================================

export interface GetSectionRequest {
  moduleId: string;
}

export interface UpdateSectionRequest {
  moduleId: string;
  values: Partial<SectionValues>;
}

export interface UpdateFieldRequest {
  moduleId: string;
  key: string;
  value: any;
}

export interface ResetSectionRequest {
  moduleId: string;
}

export interface GetAllResponse {
  settings: AllSettings;
  instanceSettingsIdHash: string | null;
}

export interface GetSectionResponse {
  moduleId: string;
  values: SectionValues;
}

export interface UpdateResponse {
  settings: AllSettings;
  updatedModule: string;
}

export interface ListModulesResponse {
  modules: Array<{
    id: string;
    name: string;
    module: string;
    fieldCount: number;
  }>;
}

export interface ModuleSchemaResponse {
  moduleId: string;
  section: SettingsSection | null;
}

// ============================================================================
// SettingsPlan
// ============================================================================

/**
 * Plan for settings operations
 *
 * All methods are async and follow the Plan convention.
 * Methods can be invoked via PlanRegistry.execute('settings', 'methodName', params)
 */
export class SettingsPlan {
  private storage: InstanceSettingsStorage;

  constructor(storage: InstanceSettingsStorage) {
    this.storage = storage;
  }

  /**
   * Get all settings for this instance
   *
   * @returns All settings merged with defaults, plus instanceSettingsIdHash for remote reference
   */
  async getAll(): Promise<GetAllResponse> {
    const settings = await this.storage.get();
    return {
      settings,
      instanceSettingsIdHash: this.storage.getInstanceSettingsIdHash(),
    };
  }

  /**
   * Get settings for a specific module
   *
   * @param request.moduleId - Module identifier (e.g., 'tts', 'stt', 'chat')
   * @returns Module settings values merged with defaults
   */
  async getSection(request: GetSectionRequest): Promise<GetSectionResponse> {
    const { moduleId } = request;
    const values = await this.storage.getSection(moduleId);
    return {
      moduleId,
      values,
    };
  }

  /**
   * Update settings for a module
   *
   * Creates/updates the ModuleSettings versioned object in ONE.core.
   * Sensitive fields are stored separately in SettingsStore.
   *
   * @param request.moduleId - Module identifier
   * @param request.values - Partial settings to merge with existing
   * @returns Updated settings and the module that was changed
   */
  async updateSection(request: UpdateSectionRequest): Promise<UpdateResponse> {
    const { moduleId, values } = request;
    const settings = await this.storage.updateSection(moduleId, values);
    return {
      settings,
      updatedModule: moduleId,
    };
  }

  /**
   * Update a single field
   *
   * Convenience method for updating just one setting.
   *
   * @param request.moduleId - Module identifier
   * @param request.key - Field key to update
   * @param request.value - New value
   * @returns Updated settings
   */
  async updateField(request: UpdateFieldRequest): Promise<UpdateResponse> {
    const { moduleId, key, value } = request;
    const settings = await this.storage.updateField(moduleId, key, value);
    return {
      settings,
      updatedModule: moduleId,
    };
  }

  /**
   * Reset a module to its default values
   *
   * @param request.moduleId - Module identifier
   * @returns Updated settings with module reset to defaults
   */
  async resetSection(request: ResetSectionRequest): Promise<UpdateResponse> {
    const { moduleId } = request;
    const settings = await this.storage.resetSection(moduleId);
    return {
      settings,
      updatedModule: moduleId,
    };
  }

  /**
   * List all registered settings modules
   *
   * Returns metadata about each registered section.
   * Useful for UI generation and discovery.
   */
  async listModules(): Promise<ListModulesResponse> {
    const sections = SettingsRegistry.getSections();
    return {
      modules: sections.map(section => ({
        id: section.id,
        name: section.name,
        module: section.module,
        fieldCount: section.fields.length,
      })),
    };
  }

  /**
   * Get schema for a specific module
   *
   * Returns the full SettingsSection definition including field types,
   * validation rules, and defaults. Useful for dynamic UI generation.
   *
   * @param request.moduleId - Module identifier
   * @returns Full section schema or null if not found
   */
  async getModuleSchema(request: GetSectionRequest): Promise<ModuleSchemaResponse> {
    const { moduleId } = request;
    const section = SettingsRegistry.getSection(moduleId);
    return {
      moduleId,
      section: section ?? null,
    };
  }

  /**
   * Invalidate the settings cache
   *
   * Call this after external changes (e.g., CHUM sync from remote instance)
   * to force a reload from ONE.core storage.
   */
  async invalidateCache(): Promise<void> {
    this.storage.invalidateCache();
  }

  /**
   * Subscribe to settings changes (internal use)
   *
   * Note: For remote subscriptions, use CHUM channel watching instead.
   * This method is primarily for local event propagation.
   */
  subscribe(listener: (settings: AllSettings) => void): () => void {
    return this.storage.subscribe(listener);
  }

  // ============================================================================
  // API Key Management (stored in SettingsStore - local only, not synced)
  // ============================================================================

  /**
   * Get API key for a provider
   *
   * API keys are stored locally in SettingsStore and NOT synced via CHUM.
   *
   * @param provider - Provider name (e.g., 'anthropic', 'openai')
   * @returns API key or undefined if not set
   */
  async getApiKey(provider: string): Promise<string | undefined> {
    const key = `apiKey.${provider}`;
    const value = await SettingsStore.getItem(key);
    return typeof value === 'string' ? value : undefined;
  }

  /**
   * Set API key for a provider
   *
   * API keys are stored locally in SettingsStore and NOT synced via CHUM.
   *
   * @param provider - Provider name (e.g., 'anthropic', 'openai')
   * @param apiKey - The API key to store
   */
  async setApiKey(provider: string, apiKey: string): Promise<void> {
    // Validate API key - reject empty or whitespace-only values
    if (!apiKey || typeof apiKey !== 'string' || apiKey.trim().length === 0) {
      throw new Error(`Invalid API key for provider ${provider}: key cannot be empty`);
    }
    const key = `apiKey.${provider}`;
    await SettingsStore.setItem(key, apiKey.trim());
  }

  /**
   * Remove API key for a provider
   *
   * @param provider - Provider name (e.g., 'anthropic', 'openai')
   */
  async removeApiKey(provider: string): Promise<void> {
    const key = `apiKey.${provider}`;
    await SettingsStore.removeItem(key);
  }

  /**
   * Get all stored API keys
   *
   * @returns Object mapping provider names to API keys
   */
  async getAllApiKeys(): Promise<Record<string, string>> {
    const result: Record<string, string> = {};
    for (const provider of API_KEY_PROVIDERS) {
      const key = `apiKey.${provider}`;
      const value = await SettingsStore.getItem(key);
      if (typeof value === 'string' && value) {
        result[provider] = value;
      }
    }
    return result;
  }

  // ============================================================================
  // Convenience Methods (wrap getSection/updateSection)
  // ============================================================================

  /**
   * Get network settings
   */
  async getNetworkSettings(): Promise<SectionValues> {
    const response = await this.getSection({ moduleId: 'network' });
    return response.values;
  }

  /**
   * Update network settings
   */
  async updateNetworkSettings(values: Partial<SectionValues>): Promise<void> {
    await this.updateSection({ moduleId: 'network', values });
  }

  /**
   * Get privacy settings
   */
  async getPrivacySettings(): Promise<SectionValues> {
    const response = await this.getSection({ moduleId: 'privacy' });
    return response.values;
  }

  /**
   * Update privacy settings
   */
  async updatePrivacySettings(values: Partial<SectionValues>): Promise<void> {
    await this.updateSection({ moduleId: 'privacy', values });
  }

  /**
   * Get AI settings
   */
  async getAISettings(): Promise<SectionValues> {
    const response = await this.getSection({ moduleId: 'ai' });
    return response.values;
  }

  /**
   * Update AI settings
   */
  async updateAISettings(values: Partial<SectionValues>): Promise<void> {
    await this.updateSection({ moduleId: 'ai', values });
  }

  /**
   * Get UI settings
   */
  async getUISettings(): Promise<SectionValues> {
    const response = await this.getSection({ moduleId: 'ui' });
    return response.values;
  }

  /**
   * Update UI settings
   */
  async updateUISettings(values: Partial<SectionValues>): Promise<void> {
    await this.updateSection({ moduleId: 'ui', values });
  }
}

/**
 * Plan metadata for registration
 */
export const SettingsPlanMetadata = {
  name: 'settings',
  description: 'Settings management for LAMA instances',
  version: '1.0.0',
  methods: [
    {
      name: 'getAll',
      description: 'Get all settings for this instance',
    },
    {
      name: 'getSection',
      description: 'Get settings for a specific module',
      params: [{ name: 'moduleId', type: 'string', required: true }],
    },
    {
      name: 'updateSection',
      description: 'Update settings for a module',
      params: [
        { name: 'moduleId', type: 'string', required: true },
        { name: 'values', type: 'object', required: true },
      ],
    },
    {
      name: 'updateField',
      description: 'Update a single field',
      params: [
        { name: 'moduleId', type: 'string', required: true },
        { name: 'key', type: 'string', required: true },
        { name: 'value', type: 'any', required: true },
      ],
    },
    {
      name: 'resetSection',
      description: 'Reset a module to defaults',
      params: [{ name: 'moduleId', type: 'string', required: true }],
    },
    {
      name: 'listModules',
      description: 'List all registered settings modules',
    },
    {
      name: 'getModuleSchema',
      description: 'Get schema for a specific module',
      params: [{ name: 'moduleId', type: 'string', required: true }],
    },
    {
      name: 'invalidateCache',
      description: 'Invalidate the settings cache',
    },
    // API Key methods
    {
      name: 'getApiKey',
      description: 'Get API key for a provider (local only, not synced)',
      params: [{ name: 'provider', type: 'string', required: true }],
    },
    {
      name: 'setApiKey',
      description: 'Set API key for a provider (local only, not synced)',
      params: [
        { name: 'provider', type: 'string', required: true },
        { name: 'apiKey', type: 'string', required: true },
      ],
    },
    {
      name: 'removeApiKey',
      description: 'Remove API key for a provider',
      params: [{ name: 'provider', type: 'string', required: true }],
    },
    {
      name: 'getAllApiKeys',
      description: 'Get all stored API keys',
    },
    // Convenience methods
    {
      name: 'getNetworkSettings',
      description: 'Get network settings',
    },
    {
      name: 'updateNetworkSettings',
      description: 'Update network settings',
      params: [{ name: 'values', type: 'object', required: true }],
    },
    {
      name: 'getPrivacySettings',
      description: 'Get privacy settings',
    },
    {
      name: 'updatePrivacySettings',
      description: 'Update privacy settings',
      params: [{ name: 'values', type: 'object', required: true }],
    },
    {
      name: 'getAISettings',
      description: 'Get AI settings',
    },
    {
      name: 'updateAISettings',
      description: 'Update AI settings',
      params: [{ name: 'values', type: 'object', required: true }],
    },
    {
      name: 'getUISettings',
      description: 'Get UI settings',
    },
    {
      name: 'updateUISettings',
      description: 'Update UI settings',
      params: [{ name: 'values', type: 'object', required: true }],
    },
  ],
};
