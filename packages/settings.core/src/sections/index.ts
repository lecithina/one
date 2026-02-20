/**
 * Built-in Settings Sections
 *
 * These sections are provided by settings.core itself.
 * Other modules (local.core, chat.core, etc.) register their own sections.
 */

import { registerGlueSettings } from './glue-settings.js';
import { registerMemoryExportSettings } from './memory-export-settings.js';
import { registerSubscriptionSettings } from './subscription-settings.js';

// Re-export everything from memory-export-settings
export {
  // Types
  type MemoryExportSettings,

  // Constants
  EXPORT_TEMPLATES,
  DEFAULT_MEMORY_EXPORT_SETTINGS,

  // Section definition
  MemoryExportSettingsSection,

  // Registration
  registerMemoryExportSettings,

  // Helpers
  getTemplateLabel,
  isValidTemplateId,
} from './memory-export-settings.js';

// Re-export everything from glue-settings
export {
  // Types
  type GlueSettings,

  // Constants
  DEFAULT_GLUE_SETTINGS,

  // Section definition
  GlueSettingsSection,

  // Registration
  registerGlueSettings,
} from './glue-settings.js';

// Re-export everything from subscription-settings
export {
  // Types
  type SubscriptionSettings,
  type SubscriptionTier,

  // Constants
  SUBSCRIPTION_TIERS,
  DEFAULT_SUBSCRIPTION_SETTINGS,

  // Section definition
  SubscriptionSettingsSection,

  // Registration
  registerSubscriptionSettings,

  // Helpers
  isHoldExpired,
  isSubscriptionActive,
  isNameHeld,
  getDaysRemaining,
  generateTransferReference,
} from './subscription-settings.js';

/**
 * Register all built-in settings sections
 * Call this during app initialization
 */
export function registerBuiltInSettings(): void {
  registerGlueSettings();
  registerMemoryExportSettings();
  registerSubscriptionSettings();
}
