/**
 * OneCoreSettingsStorage - ONE.core versioned object storage adapter
 *
 * Stores UserSettings as a ONE.core versioned object for CHUM sync.
 * API keys are stored separately via SettingsStore (platform-abstracted key-value store).
 *
 * Storage strategy:
 * - UserSettings object has userEmail as ID (versioned per user)
 * - Nested settings (ai, ui, proposals, etc.) stored as JSON blob
 * - API keys extracted and stored in SettingsStore (encrypted, local-only)
 */

import { storeVersionedObject } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { getObjectByIdHash } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import { SettingsStore } from '@refinio/one.core-exp/lib/system/settings-store.js';

import type {
  UserSettings,
  AISettings,
  UISettings,
  ProposalSettings,
  DeviceSettings,
  NetworkSettings,
  PrivacySettings,
  ChatSettings,
  SettingsStorage,
} from '../types/settings.js';
import {
  createDefaultUserSettings,
  mergeWithDefaults,
  DEFAULT_DEVICE_SETTINGS,
  DEFAULT_NETWORK_SETTINGS,
  DEFAULT_PRIVACY_SETTINGS,
  DEFAULT_CHAT_SETTINGS,
} from '../utils/defaults.js';

// Helper functions to get fresh defaults (avoid mutation of shared constants)
const getDefaultDeviceSettings = () => ({ ...DEFAULT_DEVICE_SETTINGS });
const getDefaultNetworkSettings = () => ({ ...DEFAULT_NETWORK_SETTINGS });
const getDefaultPrivacySettings = () => ({ ...DEFAULT_PRIVACY_SETTINGS });
const getDefaultChatSettings = () => ({ ...DEFAULT_CHAT_SETTINGS });

/**
 * Dependencies - only user email needed, ONE.core functions are imported directly
 */
export interface OneCoreSettingsDeps {
  /** User email for settings ID */
  userEmail: string;
}

type SettingsListener = (settings: UserSettings) => void;

/**
 * ONE.core-based settings storage implementing SettingsStorage interface
 */
export class OneCoreSettingsStorage implements SettingsStorage {
  private listeners: Set<SettingsListener> = new Set();
  private cachedSettings: UserSettings | null = null;
  private cachedIdHash: string | null = null;

  constructor(private deps: OneCoreSettingsDeps) {}

  /**
   * Get current settings from ONE.core storage
   */
  async get(): Promise<UserSettings> {
    // Return cached if available
    if (this.cachedSettings) {
      return this.cachedSettings;
    }

    try {
      // Calculate ID hash for this user's settings
      const idObj = {
        $type$: 'UserSettings',
        userEmail: this.deps.userEmail,
      };
      const idHash = await calculateIdHashOfObj(idObj) as string;
      this.cachedIdHash = idHash;

      // Try to load existing settings
      const result = await getObjectByIdHash(idHash as any);

      if (result) {
        // Parse stored settings
        const stored = result as unknown as StoredUserSettings;
        const settings = this.deserializeSettings(stored);

        // Load API keys from SettingsStore
        await this.loadApiKeys(settings);

        this.cachedSettings = settings;
        return settings;
      }
    } catch (error) {
      // Settings don't exist yet, create defaults
      console.log('[OneCoreSettingsStorage] No existing settings, creating defaults');
    }

    // Create default settings
    const defaults = createDefaultUserSettings(this.deps.userEmail);
    this.cachedSettings = defaults;

    // Store defaults
    await this.storeSettings(defaults);

    return defaults;
  }

  /**
   * Update settings with partial merge
   */
  async update(partial: Partial<UserSettings>): Promise<UserSettings> {
    const current = await this.get();
    const merged = mergeWithDefaults(
      { ...current, ...partial },
      this.deps.userEmail
    );
    merged.updatedAt = Date.now();

    await this.storeSettings(merged);
    this.cachedSettings = merged;
    this.notifyListeners(merged);

    return merged;
  }

  /**
   * Update AI settings
   */
  async updateAI(ai: Partial<AISettings>): Promise<UserSettings> {
    const current = await this.get();
    const updated: UserSettings = {
      ...current,
      ai: { ...current.ai, ...ai },
      updatedAt: Date.now(),
    };

    // Extract and store API keys separately via SettingsStore
    if (ai.apiKeys) {
      await this.storeApiKeys(ai.apiKeys);
    }

    await this.storeSettings(updated);
    this.cachedSettings = updated;
    this.notifyListeners(updated);

    return updated;
  }

  /**
   * Update UI settings
   */
  async updateUI(ui: Partial<UISettings>): Promise<UserSettings> {
    const current = await this.get();
    const updated: UserSettings = {
      ...current,
      ui: {
        ...current.ui,
        ...ui,
        wordCloud: { ...current.ui.wordCloud, ...ui.wordCloud },
      },
      updatedAt: Date.now(),
    };

    await this.storeSettings(updated);
    this.cachedSettings = updated;
    this.notifyListeners(updated);

    return updated;
  }

  /**
   * Update proposal settings
   */
  async updateProposals(proposals: Partial<ProposalSettings>): Promise<UserSettings> {
    const current = await this.get();
    const updated: UserSettings = {
      ...current,
      proposals: { ...current.proposals, ...proposals },
      updatedAt: Date.now(),
    };

    await this.storeSettings(updated);
    this.cachedSettings = updated;
    this.notifyListeners(updated);

    return updated;
  }

  /**
   * Update device settings
   */
  async updateDevice(device: Partial<DeviceSettings>): Promise<UserSettings> {
    const current = await this.get();
    const currentDevice = current.device ?? getDefaultDeviceSettings();
    const updated: UserSettings = {
      ...current,
      device: { ...currentDevice, ...device },
      updatedAt: Date.now(),
    };

    await this.storeSettings(updated);
    this.cachedSettings = updated;
    this.notifyListeners(updated);

    return updated;
  }

  /**
   * Update network settings
   */
  async updateNetwork(network: Partial<NetworkSettings>): Promise<UserSettings> {
    const current = await this.get();
    const currentNetwork = current.network ?? getDefaultNetworkSettings();
    const updated: UserSettings = {
      ...current,
      network: { ...currentNetwork, ...network },
      updatedAt: Date.now(),
    };

    await this.storeSettings(updated);
    this.cachedSettings = updated;
    this.notifyListeners(updated);

    return updated;
  }

  /**
   * Update privacy settings
   */
  async updatePrivacy(privacy: Partial<PrivacySettings>): Promise<UserSettings> {
    const current = await this.get();
    const currentPrivacy = current.privacy ?? getDefaultPrivacySettings();
    const updated: UserSettings = {
      ...current,
      privacy: { ...currentPrivacy, ...privacy },
      updatedAt: Date.now(),
    };

    await this.storeSettings(updated);
    this.cachedSettings = updated;
    this.notifyListeners(updated);

    return updated;
  }

  /**
   * Update chat settings
   */
  async updateChat(chat: Partial<ChatSettings>): Promise<UserSettings> {
    const current = await this.get();
    const currentChat = current.chat ?? getDefaultChatSettings();
    const updated: UserSettings = {
      ...current,
      chat: { ...currentChat, ...chat },
      updatedAt: Date.now(),
    };

    await this.storeSettings(updated);
    this.cachedSettings = updated;
    this.notifyListeners(updated);

    return updated;
  }

  /**
   * Subscribe to settings changes
   */
  subscribe(listener: SettingsListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Invalidate cache (call when settings may have changed externally, e.g., CHUM sync)
   */
  invalidateCache(): void {
    this.cachedSettings = null;
  }

  // ============================================================================
  // Private Methods
  // ============================================================================

  private async storeSettings(settings: UserSettings): Promise<void> {
    // Serialize for ONE.core storage (excluding API keys)
    const stored = this.serializeSettings(settings);

    await storeVersionedObject(stored as any);
  }

  private serializeSettings(settings: UserSettings): StoredUserSettings {
    // Create a copy without API keys (they're stored separately)
    const aiWithoutKeys = { ...settings.ai };
    delete (aiWithoutKeys as any).apiKeys;

    return {
      $type$: 'UserSettings',
      userEmail: settings.userEmail,
      instanceId: settings.instanceId,
      updatedAt: settings.updatedAt,
      // Store nested objects as JSON strings for ONE.core compatibility
      aiJson: JSON.stringify(aiWithoutKeys),
      uiJson: JSON.stringify(settings.ui),
      proposalsJson: JSON.stringify(settings.proposals),
      deviceJson: settings.device ? JSON.stringify(settings.device) : undefined,
      networkJson: settings.network ? JSON.stringify(settings.network) : undefined,
      privacyJson: settings.privacy ? JSON.stringify(settings.privacy) : undefined,
      chatJson: settings.chat ? JSON.stringify(settings.chat) : undefined,
      electronJson: settings.electron ? JSON.stringify(settings.electron) : undefined,
      iosJson: settings.ios ? JSON.stringify(settings.ios) : undefined,
      browserJson: settings.browser ? JSON.stringify(settings.browser) : undefined,
    };
  }

  private deserializeSettings(stored: StoredUserSettings): UserSettings {
    const settings: UserSettings = {
      $type$: 'UserSettings',
      userEmail: stored.userEmail,
      instanceId: stored.instanceId,
      updatedAt: stored.updatedAt,
      ai: JSON.parse(stored.aiJson),
      ui: JSON.parse(stored.uiJson),
      proposals: JSON.parse(stored.proposalsJson),
    };

    // Parse optional categories
    if (stored.deviceJson) {
      settings.device = JSON.parse(stored.deviceJson);
    }
    if (stored.networkJson) {
      settings.network = JSON.parse(stored.networkJson);
    }
    if (stored.privacyJson) {
      settings.privacy = JSON.parse(stored.privacyJson);
    }
    if (stored.chatJson) {
      settings.chat = JSON.parse(stored.chatJson);
    }
    if (stored.electronJson) {
      settings.electron = JSON.parse(stored.electronJson);
    }
    if (stored.iosJson) {
      settings.ios = JSON.parse(stored.iosJson);
    }
    if (stored.browserJson) {
      settings.browser = JSON.parse(stored.browserJson);
    }

    // Initialize apiKeys Map (will be populated from PropertyTreeStore)
    settings.ai.apiKeys = new Map();

    return settings;
  }

  private async storeApiKeys(apiKeys: Map<string, string>): Promise<void> {
    for (const [provider, key] of apiKeys) {
      await SettingsStore.setItem(`apiKeys.${provider}`, key);
    }
  }

  private async loadApiKeys(settings: UserSettings): Promise<void> {
    // Load known API key providers
    const providers = ['anthropic', 'openai', 'ollama', 'lmstudio'];
    settings.ai.apiKeys = new Map();

    for (const provider of providers) {
      const key = await SettingsStore.getItem(`apiKeys.${provider}`);
      if (typeof key === 'string') {
        settings.ai.apiKeys.set(provider, key);
      }
    }
  }

  private notifyListeners(settings: UserSettings): void {
    for (const listener of this.listeners) {
      try {
        listener(settings);
      } catch (error) {
        console.error('[OneCoreSettingsStorage] Listener error:', error);
      }
    }
  }
}

/**
 * Internal storage format for ONE.core
 * Uses JSON strings for nested objects to avoid complex recipe definitions
 */
interface StoredUserSettings {
  $type$: 'UserSettings';
  userEmail: string;
  instanceId?: string;
  updatedAt: number;
  aiJson: string;
  uiJson: string;
  proposalsJson: string;
  deviceJson?: string;
  networkJson?: string;
  privacyJson?: string;
  chatJson?: string;
  electronJson?: string;
  iosJson?: string;
  browserJson?: string;
}
