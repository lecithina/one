/**
 * Unified Settings Types for LAMA
 *
 * Merged schema combining:
 * - Cube's production-tested structure (ai, ui, proposals)
 * - settings.core categories (device, network, privacy, chat)
 * - Platform-specific optional fields
 */

// ============================================================================
// Login Prefill
// ============================================================================

/**
 * Login prefill behavior for the login screen
 * - 'demo': Prefill demo/demo credentials (default, for development)
 * - 'none': Empty fields (secure, for production)
 * - 'lastUsed': Prefill last used username, password via browser/keymanager
 */
export type LoginPrefillMode = 'demo' | 'none' | 'lastUsed';

// ============================================================================
// Main UserSettings Interface
// ============================================================================

/**
 * Unified user settings synced via CHUM across instances
 * Stored as ONE.core versioned object with userEmail as ID field
 */
export interface UserSettings {
  $type$: 'UserSettings';

  // Metadata
  userEmail: string;
  instanceId?: string;
  updatedAt: number; // Unix timestamp

  // Core categories (from cube - production tested)
  ai: AISettings;
  ui: UISettings;
  proposals: ProposalSettings;

  // Additional categories (optional - not all platforms use these)
  device?: DeviceSettings;
  network?: NetworkSettings;
  privacy?: PrivacySettings;
  chat?: ChatSettings;

  /** Login prefill mode - controls what credentials are proposed at login */
  loginPrefillMode?: LoginPrefillMode;

  // Platform-specific (optional)
  electron?: ElectronSettings;
  ios?: IOSSettings;
  browser?: BrowserSettings;
}

// ============================================================================
// Core Categories (from cube)
// ============================================================================

/**
 * AI/LLM configuration settings
 */
export interface AISettings {
  defaultModelId?: string;
  temperature: number;
  maxTokens: number;
  defaultProvider: string;
  autoSelectBestModel: boolean;
  preferredModelIds: string[];
  systemPrompt?: string;
  streamResponses: boolean;
  autoSummarize: boolean;
  enableMCP: boolean;
  apiKeys?: Map<string, string>;
}

/**
 * UI preferences
 */
export interface UISettings {
  theme: 'dark' | 'light';
  notifications: boolean;
  wordCloud: WordCloudSettings;
}

/**
 * Word cloud visualization preferences
 */
export interface WordCloudSettings {
  maxWordsPerSubject: number;
  relatedWordThreshold: number;
  minWordFrequency: number;
  showSummaryKeywords: boolean;
  fontScaleMin: number;
  fontScaleMax: number;
  colorScheme: string;
  layoutDensity: string;
}

/**
 * Context-aware proposal settings
 */
export interface ProposalSettings {
  matchWeight: number;
  recencyWeight: number;
  recencyWindow: number;
  minJaccard: number;
  maxProposals: number;
}

// ============================================================================
// Additional Categories (from settings.core)
// ============================================================================

/**
 * Discovery identity configuration - what identity to present during discovery
 */
export interface DiscoveryIdentityConfig {
  /** Profile ID to use for discovery (refs Profile.profileId). If not set, uses owner identity */
  profileId?: string;
  /** Override display name (if not using profile's nickname) */
  displayName?: string;
  /** Override public key (advanced - normally derived from profile) */
  pubKeyOverride?: string;
}

/**
 * Device/Network discovery settings
 */
export interface DeviceSettings {
  discoveryEnabled: boolean;
  discoveryPort: number;
  autoConnect: boolean;
  addOnlyConnectedDevices: boolean;
  showOfflineDevices: boolean;
  discoveryTimeout: number;
  /** Auto-trust new devices from known contacts */
  autoTrustKnownPersonDevices: boolean;
  /** Profile visibility: 'minimal' = name only, 'full' = all public fields */
  profileVisibility: 'minimal' | 'full';
  /** Discovery identity - what we present to the outside world */
  discoveryIdentity?: DiscoveryIdentityConfig;
}

/**
 * Network/Connection settings
 */
export interface NetworkSettings {
  commServerUrl: string;
  autoReconnect: boolean;
  connectionTimeout: number;
  enableWebSocket: boolean;
  enableQUIC: boolean;
  enableBluetooth: boolean;
}

/**
 * Privacy/Security settings
 */
export interface PrivacySettings {
  encryptStorage: boolean;
  requirePINOnStartup: boolean;
  autoLockTimeout: number;
  sendAnalytics: boolean;
  sendCrashReports: boolean;
}

/**
 * Chat/Messaging settings
 */
export interface ChatSettings {
  enterToSend: boolean;
  showReadReceipts: boolean;
  groupMessagesBy: 'none' | 'hour' | 'day';
  maxHistoryDays: number;
  autoDownloadMedia: boolean;
  maxMediaSize: number;
}

// ============================================================================
// Platform-Specific Settings (optional)
// ============================================================================

/**
 * Electron-specific settings
 */
export interface ElectronSettings {
  trayEnabled: boolean;
  autoLaunch: boolean;
  hardwareAcceleration: boolean;
}

/**
 * iOS-specific settings
 */
export interface IOSSettings {
  haptics: boolean;
  backgroundRefresh: boolean;
  vibrationEnabled: boolean;
}

/**
 * Browser-specific settings
 */
export interface BrowserSettings {
  offlineMode: boolean;
}

// ============================================================================
// Type Helpers
// ============================================================================

/**
 * Settings category keys
 */
export type SettingsCategoryKey =
  | 'ai'
  | 'ui'
  | 'proposals'
  | 'device'
  | 'network'
  | 'privacy'
  | 'chat';

/**
 * Platform keys
 */
export type PlatformKey = 'electron' | 'ios' | 'browser';

/**
 * Settings storage interface for platform adapters
 */
export interface SettingsStorage {
  get(): Promise<UserSettings>;
  update(settings: Partial<UserSettings>): Promise<UserSettings>;
  updateAI(ai: Partial<AISettings>): Promise<UserSettings>;
  updateUI(ui: Partial<UISettings>): Promise<UserSettings>;
  updateProposals(proposals: Partial<ProposalSettings>): Promise<UserSettings>;
  updateDevice(device: Partial<DeviceSettings>): Promise<UserSettings>;
  updateNetwork(network: Partial<NetworkSettings>): Promise<UserSettings>;
  updatePrivacy(privacy: Partial<PrivacySettings>): Promise<UserSettings>;
  updateChat(chat: Partial<ChatSettings>): Promise<UserSettings>;
  subscribe(listener: (settings: UserSettings) => void): () => void;
}

/**
 * Settings event types
 */
export type SettingsEventType = 'changed' | 'reset' | 'loaded';

/**
 * Settings event payload
 */
export interface SettingsEvent {
  type: SettingsEventType;
  category?: SettingsCategoryKey;
  settings: UserSettings;
}

/**
 * Settings event listener
 */
export type SettingsEventListener = (event: SettingsEvent) => void;
