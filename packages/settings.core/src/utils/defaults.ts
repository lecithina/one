/**
 * Default settings values and validation
 */

import type {
  UserSettings,
  AISettings,
  UISettings,
  WordCloudSettings,
  ProposalSettings,
  DeviceSettings,
  NetworkSettings,
  PrivacySettings,
  ChatSettings,
  ElectronSettings,
  IOSSettings,
  BrowserSettings,
  LoginPrefillMode,
} from '../types/settings.js';

// ============================================================================
// Default Values - Core Categories
// ============================================================================

export const DEFAULT_AI_SETTINGS: AISettings = {
  temperature: 0.7,
  maxTokens: 2048,
  defaultProvider: 'ollama',
  autoSelectBestModel: false,
  preferredModelIds: [],
  streamResponses: true,
  autoSummarize: false,
  enableMCP: false,
  apiKeys: new Map<string, string>(),
};

export const DEFAULT_WORD_CLOUD_SETTINGS: WordCloudSettings = {
  maxWordsPerSubject: 100,
  relatedWordThreshold: 0.5,
  minWordFrequency: 2,
  showSummaryKeywords: true,
  fontScaleMin: 12,
  fontScaleMax: 64,
  colorScheme: 'viridis',
  layoutDensity: 'normal',
};

export const DEFAULT_UI_SETTINGS: UISettings = {
  theme: 'dark',
  notifications: true,
  wordCloud: DEFAULT_WORD_CLOUD_SETTINGS,
};

export const DEFAULT_PROPOSAL_SETTINGS: ProposalSettings = {
  matchWeight: 0.7,
  recencyWeight: 0.3,
  recencyWindow: 7 * 24 * 60 * 60 * 1000, // 7 days
  minJaccard: 0.1,
  maxProposals: 10,
};

// ============================================================================
// Default Values - Additional Categories
// ============================================================================

export const DEFAULT_DEVICE_SETTINGS: DeviceSettings = {
  discoveryEnabled: false, // Disabled by default for privacy
  discoveryPort: 49497,
  autoConnect: false,
  addOnlyConnectedDevices: true,
  showOfflineDevices: true,
  discoveryTimeout: 30000,
  autoTrustKnownPersonDevices: false, // Require manual confirmation by default
  profileVisibility: 'minimal', // Privacy-first default
};

export const DEFAULT_NETWORK_SETTINGS: NetworkSettings = {
  commServerUrl: 'wss://comm10.dev.refinio.one',
  autoReconnect: true,
  connectionTimeout: 30000,
  enableWebSocket: true,
  enableQUIC: false,
  enableBluetooth: false,
};

export const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  encryptStorage: false,
  requirePINOnStartup: false,
  autoLockTimeout: 0,
  sendAnalytics: false,
  sendCrashReports: false,
};

export const DEFAULT_CHAT_SETTINGS: ChatSettings = {
  enterToSend: true,
  showReadReceipts: true,
  groupMessagesBy: 'hour',
  maxHistoryDays: 0,
  autoDownloadMedia: true,
  maxMediaSize: 10,
};

// ============================================================================
// Default Values - Platform Specific
// ============================================================================

export const DEFAULT_ELECTRON_SETTINGS: ElectronSettings = {
  trayEnabled: true,
  autoLaunch: false,
  hardwareAcceleration: true,
};

export const DEFAULT_IOS_SETTINGS: IOSSettings = {
  haptics: true,
  backgroundRefresh: true,
  vibrationEnabled: true,
};

export const DEFAULT_BROWSER_SETTINGS: BrowserSettings = {
  offlineMode: false,
};

export const DEFAULT_LOGIN_PREFILL_MODE: LoginPrefillMode = 'demo';

// ============================================================================
// Complete Default Settings
// ============================================================================

/**
 * Create default UserSettings for a user
 */
export function createDefaultUserSettings(userEmail: string): UserSettings {
  return {
    $type$: 'UserSettings',
    userEmail,
    updatedAt: Date.now(),
    ai: { ...DEFAULT_AI_SETTINGS },
    ui: { ...DEFAULT_UI_SETTINGS, wordCloud: { ...DEFAULT_WORD_CLOUD_SETTINGS } },
    proposals: { ...DEFAULT_PROPOSAL_SETTINGS },
    device: { ...DEFAULT_DEVICE_SETTINGS },
    network: { ...DEFAULT_NETWORK_SETTINGS },
    privacy: { ...DEFAULT_PRIVACY_SETTINGS },
    chat: { ...DEFAULT_CHAT_SETTINGS },
    loginPrefillMode: DEFAULT_LOGIN_PREFILL_MODE,
  };
}

/**
 * Merge partial settings with defaults
 */
export function mergeWithDefaults(
  partial: Partial<Omit<UserSettings, '$type$'>>,
  userEmail: string
): UserSettings {
  const defaults = createDefaultUserSettings(userEmail);
  const result: UserSettings = {
    ...defaults,
    ...partial,
    ai: { ...defaults.ai, ...partial.ai },
    ui: {
      ...defaults.ui,
      ...partial.ui,
      wordCloud: { ...defaults.ui.wordCloud, ...partial.ui?.wordCloud },
    },
    proposals: { ...defaults.proposals, ...partial.proposals },
    updatedAt: Date.now(),
  };

  // Only include optional categories if provided in partial or defaults
  if (partial.device || defaults.device) {
    result.device = { ...defaults.device!, ...partial.device };
  }
  if (partial.network || defaults.network) {
    result.network = { ...defaults.network!, ...partial.network };
  }
  if (partial.privacy || defaults.privacy) {
    result.privacy = { ...defaults.privacy!, ...partial.privacy };
  }
  if (partial.chat || defaults.chat) {
    result.chat = { ...defaults.chat!, ...partial.chat };
  }

  if (partial.loginPrefillMode !== undefined) {
    result.loginPrefillMode = partial.loginPrefillMode;
  }

  return result;
}

// ============================================================================
// Validation
// ============================================================================

/**
 * Validate AI settings
 */
export function validateAISettings(settings: Partial<AISettings>): string[] {
  const errors: string[] = [];

  if (settings.temperature !== undefined) {
    if (settings.temperature < 0 || settings.temperature > 2) {
      errors.push('temperature must be between 0 and 2');
    }
  }

  if (settings.maxTokens !== undefined) {
    if (settings.maxTokens < 1 || settings.maxTokens > 100000) {
      errors.push('maxTokens must be between 1 and 100000');
    }
  }

  return errors;
}

/**
 * Validate UI settings
 */
export function validateUISettings(settings: Partial<UISettings>): string[] {
  const errors: string[] = [];

  if (settings.theme !== undefined) {
    if (settings.theme !== 'dark' && settings.theme !== 'light') {
      errors.push('theme must be "dark" or "light"');
    }
  }

  if (settings.wordCloud) {
    const wc = settings.wordCloud;
    if (wc.maxWordsPerSubject !== undefined) {
      if (wc.maxWordsPerSubject < 1 || wc.maxWordsPerSubject > 1000) {
        errors.push('maxWordsPerSubject must be between 1 and 1000');
      }
    }
    if (wc.relatedWordThreshold !== undefined) {
      if (wc.relatedWordThreshold < 0 || wc.relatedWordThreshold > 1) {
        errors.push('relatedWordThreshold must be between 0 and 1');
      }
    }
    if (wc.fontScaleMin !== undefined && wc.fontScaleMax !== undefined) {
      if (wc.fontScaleMin >= wc.fontScaleMax) {
        errors.push('fontScaleMin must be less than fontScaleMax');
      }
    }
  }

  return errors;
}

/**
 * Validate proposal settings
 */
export function validateProposalSettings(settings: Partial<ProposalSettings>): string[] {
  const errors: string[] = [];

  if (settings.matchWeight !== undefined) {
    if (settings.matchWeight < 0 || settings.matchWeight > 1) {
      errors.push('matchWeight must be between 0 and 1');
    }
  }

  if (settings.recencyWeight !== undefined) {
    if (settings.recencyWeight < 0 || settings.recencyWeight > 1) {
      errors.push('recencyWeight must be between 0 and 1');
    }
  }

  if (settings.minJaccard !== undefined) {
    if (settings.minJaccard < 0 || settings.minJaccard > 1) {
      errors.push('minJaccard must be between 0 and 1');
    }
  }

  if (settings.maxProposals !== undefined) {
    if (settings.maxProposals < 1 || settings.maxProposals > 50) {
      errors.push('maxProposals must be between 1 and 50');
    }
  }

  return errors;
}

/**
 * Validate device settings
 */
export function validateDeviceSettings(settings: Partial<DeviceSettings>): string[] {
  const errors: string[] = [];

  if (settings.discoveryPort !== undefined) {
    if (settings.discoveryPort < 1024 || settings.discoveryPort > 65535) {
      errors.push('discoveryPort must be between 1024 and 65535');
    }
  }

  if (settings.discoveryTimeout !== undefined) {
    if (settings.discoveryTimeout < 1000) {
      errors.push('discoveryTimeout must be at least 1000ms');
    }
  }

  return errors;
}

/**
 * Validate network settings
 */
export function validateNetworkSettings(settings: Partial<NetworkSettings>): string[] {
  const errors: string[] = [];

  if (settings.commServerUrl !== undefined) {
    if (!settings.commServerUrl.match(/^wss?:\/\/.+/)) {
      errors.push('commServerUrl must start with ws:// or wss://');
    }
  }

  if (settings.connectionTimeout !== undefined) {
    if (settings.connectionTimeout < 1000) {
      errors.push('connectionTimeout must be at least 1000ms');
    }
  }

  return errors;
}

/**
 * Validate privacy settings
 */
export function validatePrivacySettings(settings: Partial<PrivacySettings>): string[] {
  const errors: string[] = [];

  if (settings.autoLockTimeout !== undefined) {
    if (settings.autoLockTimeout < 0) {
      errors.push('autoLockTimeout must be 0 or greater');
    }
  }

  return errors;
}

/**
 * Validate chat settings
 */
export function validateChatSettings(settings: Partial<ChatSettings>): string[] {
  const errors: string[] = [];

  if (settings.groupMessagesBy !== undefined) {
    if (!['none', 'hour', 'day'].includes(settings.groupMessagesBy)) {
      errors.push('groupMessagesBy must be "none", "hour", or "day"');
    }
  }

  if (settings.maxHistoryDays !== undefined) {
    if (settings.maxHistoryDays < 0) {
      errors.push('maxHistoryDays must be 0 or greater');
    }
  }

  if (settings.maxMediaSize !== undefined) {
    if (settings.maxMediaSize < 1) {
      errors.push('maxMediaSize must be at least 1 MB');
    }
  }

  return errors;
}

/**
 * Validate complete UserSettings
 */
export function validateUserSettings(settings: Partial<UserSettings>): string[] {
  const errors: string[] = [];

  if (settings.ai) errors.push(...validateAISettings(settings.ai));
  if (settings.ui) errors.push(...validateUISettings(settings.ui));
  if (settings.proposals) errors.push(...validateProposalSettings(settings.proposals));
  if (settings.device) errors.push(...validateDeviceSettings(settings.device));
  if (settings.network) errors.push(...validateNetworkSettings(settings.network));
  if (settings.privacy) errors.push(...validatePrivacySettings(settings.privacy));
  if (settings.chat) errors.push(...validateChatSettings(settings.chat));

  return errors;
}

// ============================================================================
// Type Guards
// ============================================================================

/**
 * Type guard for UserSettings
 */
export function isUserSettings(obj: unknown): obj is UserSettings {
  return (
    typeof obj === 'object' &&
    obj !== null &&
    '$type$' in obj &&
    (obj as UserSettings).$type$ === 'UserSettings' &&
    'userEmail' in obj &&
    'ai' in obj &&
    'ui' in obj &&
    'proposals' in obj
  );
}
