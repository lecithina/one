/**
 * settings.core - Unified settings management for LAMA
 *
 * Provides a dynamic registry where modules register their settings sections.
 * The UI and storage are generated from registered sections.
 */

// ============================================================================
// Dynamic Registry (modules extend settings via this)
// ============================================================================

export {
  SettingsRegistry,
  defineSection,
  defineField,
} from './registry/SettingsRegistry.js';

export type {
  SettingsSection,
  SettingsField,
  SettingsSectionProps,
  SectionValues,
  AllSettings,
} from './registry/SettingsRegistry.js';

// ============================================================================
// Built-in Settings Sections
// ============================================================================

export {
  // Glue Settings
  type GlueSettings,
  DEFAULT_GLUE_SETTINGS,
  GlueSettingsSection,
  registerGlueSettings,

  // Memory Export Settings
  type MemoryExportSettings,
  EXPORT_TEMPLATES,
  DEFAULT_MEMORY_EXPORT_SETTINGS,
  MemoryExportSettingsSection,
  registerMemoryExportSettings,
  getTemplateLabel,
  isValidTemplateId,

  // Subscription Settings
  type SubscriptionSettings,
  type SubscriptionTier,
  SUBSCRIPTION_TIERS,
  DEFAULT_SUBSCRIPTION_SETTINGS,
  SubscriptionSettingsSection,
  registerSubscriptionSettings,
  isHoldExpired,
  isSubscriptionActive,
  isNameHeld,
  getDaysRemaining,
  generateTransferReference,

  // Register all built-in sections
  registerBuiltInSettings,
} from './sections/index.js';

// ============================================================================
// ONE.core Native Storage (for IoM remote management)
// ============================================================================

export { InstanceSettingsStorage } from './storage/InstanceSettingsStorage.js';
export type {
  InstanceSettingsStorageDeps,
  InstanceSettings,
  ModuleSettings,
} from './storage/InstanceSettingsStorage.js';

// Adapter for legacy SettingsStorage interface
export { InstanceSettingsStorageAdapter } from './storage/InstanceSettingsStorageAdapter.js';

// ============================================================================
// ONE.core Recipes
// ============================================================================

export {
  InstanceSettingsRecipe,
  ModuleSettingsRecipe,
  SettingsRecipes,
} from './recipes/InstanceSettingsRecipe.js';

// ============================================================================
// Legacy Dynamic Storage (deprecated - use InstanceSettingsStorage)
// ============================================================================

export { DynamicSettingsStorage } from './storage/DynamicSettingsStorage.js';
export type { DynamicSettingsStorageDeps } from './storage/DynamicSettingsStorage.js';

// ============================================================================
// Legacy Types (for migration compatibility)
// ============================================================================

export type {
  // Main settings interface
  UserSettings,

  // Core categories
  AISettings,
  UISettings,
  WordCloudSettings,
  ProposalSettings,

  // Additional categories
  DeviceSettings,
  NetworkSettings,
  PrivacySettings,
  ChatSettings,

  // Platform-specific
  ElectronSettings,
  IOSSettings,
  BrowserSettings,

  // Storage interface
  SettingsStorage,

  // Login prefill
  LoginPrefillMode,

  // Helpers
  SettingsCategoryKey,
  PlatformKey,
  SettingsEventType,
  SettingsEvent,
  SettingsEventListener,
} from './types/settings.js';

// ============================================================================
// Defaults & Validation
// ============================================================================

export {
  // Category defaults
  DEFAULT_AI_SETTINGS,
  DEFAULT_UI_SETTINGS,
  DEFAULT_WORD_CLOUD_SETTINGS,
  DEFAULT_PROPOSAL_SETTINGS,
  DEFAULT_DEVICE_SETTINGS,
  DEFAULT_NETWORK_SETTINGS,
  DEFAULT_PRIVACY_SETTINGS,
  DEFAULT_CHAT_SETTINGS,

  // Platform defaults
  DEFAULT_ELECTRON_SETTINGS,
  DEFAULT_IOS_SETTINGS,
  DEFAULT_BROWSER_SETTINGS,

  // Login prefill default
  DEFAULT_LOGIN_PREFILL_MODE,

  // Factory functions
  createDefaultUserSettings,
  mergeWithDefaults,

  // Validation
  validateAISettings,
  validateUISettings,
  validateProposalSettings,
  validateDeviceSettings,
  validateNetworkSettings,
  validatePrivacySettings,
  validateChatSettings,
  validateUserSettings,

  // Type guards
  isUserSettings,
} from './utils/defaults.js';

// ============================================================================
// React Hooks
// ============================================================================

export { SettingsProvider, useSettingsContext } from './hooks/SettingsProvider.js';
export { useSettings } from './hooks/useSettings.js';

// ============================================================================
// Storage Adapters
// ============================================================================

export { OneCoreSettingsStorage } from './storage/OneCoreSettingsStorage.js';
export type { OneCoreSettingsDeps } from './storage/OneCoreSettingsStorage.js';

// ============================================================================
// ONE.core Recipe
// ============================================================================

export { UserSettingsRecipe } from './recipes/UserSettingsRecipe.js';

// ============================================================================
// refinio.api Plans (for remote orchestration)
// ============================================================================

export {
  // Plan
  SettingsPlan,
  SettingsPlanMetadata,

  // Module for dependency injection
  SettingsModule,
  createSettingsModule,
  registerSettingsPlan,
  type Module,

  // Request types
  type GetSectionRequest,
  type UpdateSectionRequest,
  type UpdateFieldRequest,
  type ResetSectionRequest,

  // Response types
  type GetAllResponse,
  type GetSectionResponse,
  type UpdateResponse,
  type ListModulesResponse,
  type ModuleSchemaResponse,
} from './plans/index.js';
