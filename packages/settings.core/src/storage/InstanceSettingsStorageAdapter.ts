/**
 * InstanceSettingsStorageAdapter
 *
 * Adapts InstanceSettingsStorage (modular API) to SettingsStorage (legacy API).
 * Maps hardcoded update methods to updateSection calls with moduleId.
 */

import type {
  SettingsStorage,
  UserSettings,
  AISettings,
  UISettings,
  ProposalSettings,
  DeviceSettings,
  NetworkSettings,
  PrivacySettings,
  ChatSettings,
} from '../types/settings.js';
import type { InstanceSettingsStorage, InstanceSettingsStorageDeps } from './InstanceSettingsStorage.js';

// Module IDs matching settings categories
const MODULE_IDS = {
  ai: 'ai',
  ui: 'ui',
  proposals: 'proposals',
  device: 'device',
  network: 'network',
  privacy: 'privacy',
  chat: 'chat',
} as const;

/**
 * Adapter that wraps InstanceSettingsStorage to provide SettingsStorage interface.
 *
 * Maps legacy hardcoded update methods to the modular updateSection API:
 * - updateAI(ai) → updateSection('ai', ai)
 * - updateUI(ui) → updateSection('ui', ui)
 * - etc.
 */
export class InstanceSettingsStorageAdapter implements SettingsStorage {
  constructor(private storage: InstanceSettingsStorage) {}

  async get(): Promise<UserSettings> {
    const allSettings = await this.storage.get();
    return this.convertToUserSettings(allSettings);
  }

  async update(settings: Partial<UserSettings>): Promise<UserSettings> {
    // Update each category if provided
    if (settings.ai) {
      await this.storage.updateSection(MODULE_IDS.ai, settings.ai);
    }
    if (settings.ui) {
      await this.storage.updateSection(MODULE_IDS.ui, settings.ui);
    }
    if (settings.proposals) {
      await this.storage.updateSection(MODULE_IDS.proposals, settings.proposals);
    }
    if (settings.device) {
      await this.storage.updateSection(MODULE_IDS.device, settings.device);
    }
    if (settings.network) {
      await this.storage.updateSection(MODULE_IDS.network, settings.network);
    }
    if (settings.privacy) {
      await this.storage.updateSection(MODULE_IDS.privacy, settings.privacy);
    }
    if (settings.chat) {
      await this.storage.updateSection(MODULE_IDS.chat, settings.chat);
    }

    return this.get();
  }

  async updateAI(ai: Partial<AISettings>): Promise<UserSettings> {
    await this.storage.updateSection(MODULE_IDS.ai, ai);
    return this.get();
  }

  async updateUI(ui: Partial<UISettings>): Promise<UserSettings> {
    await this.storage.updateSection(MODULE_IDS.ui, ui);
    return this.get();
  }

  async updateProposals(proposals: Partial<ProposalSettings>): Promise<UserSettings> {
    await this.storage.updateSection(MODULE_IDS.proposals, proposals);
    return this.get();
  }

  async updateDevice(device: Partial<DeviceSettings>): Promise<UserSettings> {
    await this.storage.updateSection(MODULE_IDS.device, device);
    return this.get();
  }

  async updateNetwork(network: Partial<NetworkSettings>): Promise<UserSettings> {
    await this.storage.updateSection(MODULE_IDS.network, network);
    return this.get();
  }

  async updatePrivacy(privacy: Partial<PrivacySettings>): Promise<UserSettings> {
    await this.storage.updateSection(MODULE_IDS.privacy, privacy);
    return this.get();
  }

  async updateChat(chat: Partial<ChatSettings>): Promise<UserSettings> {
    await this.storage.updateSection(MODULE_IDS.chat, chat);
    return this.get();
  }

  subscribe(listener: (settings: UserSettings) => void): () => void {
    return this.storage.subscribe((allSettings) => {
      listener(this.convertToUserSettings(allSettings));
    });
  }

  /**
   * Convert modular AllSettings to legacy UserSettings format.
   */
  private convertToUserSettings(allSettings: Record<string, any>): UserSettings {
    return {
      ai: allSettings[MODULE_IDS.ai] || {},
      ui: allSettings[MODULE_IDS.ui] || {},
      proposals: allSettings[MODULE_IDS.proposals] || {},
      device: allSettings[MODULE_IDS.device] || {},
      network: allSettings[MODULE_IDS.network] || {},
      privacy: allSettings[MODULE_IDS.privacy] || {},
      chat: allSettings[MODULE_IDS.chat] || {},
    } as UserSettings;
  }
}
