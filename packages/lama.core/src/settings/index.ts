/**
 * lama.core settings registration
 *
 * Registers AI, UI, and other lama.core settings sections
 * with the dynamic SettingsRegistry.
 */

import {
  SettingsRegistry,
  defineSection,
  defineField,
} from '@refinio/settings.core';
import { registerRssSettings } from '@refinio/rss.core/settings/rss-settings.js';

/**
 * Register lama.core settings sections
 *
 * Call this during initialization, before creating SettingsPlan.
 */
export function registerLamaCoreSettings(): void {
  // AI Settings Section
  SettingsRegistry.registerSection(
    defineSection({
      id: 'ai',
      name: 'AI & Models',
      module: 'lama.core',
      order: 10,
      fields: [
        defineField({
          key: 'defaultModelId',
          type: 'string',
          label: 'Default Model',
          description: 'The default AI model to use for responses',
          default: '',
        }),
        defineField({
          key: 'temperature',
          type: 'range',
          label: 'Temperature',
          description: 'Controls randomness in responses (0 = deterministic, 2 = creative)',
          default: 0.7,
          min: 0,
          max: 2,
          step: 0.1,
        }),
        defineField({
          key: 'maxTokens',
          type: 'number',
          label: 'Max Tokens',
          description: 'Maximum number of tokens in AI responses',
          default: 2048,
          min: 128,
          max: 32768,
        }),
        defineField({
          key: 'streamResponses',
          type: 'boolean',
          label: 'Stream Responses',
          description: 'Stream AI responses as they are generated',
          default: true,
        }),
        defineField({
          key: 'allowAiPlanCreation',
          type: 'boolean',
          label: 'Allow AI Plan Creation',
          description: 'Allow AI to create and register executable plans at runtime. Plans are stored as ONE objects owned by the AI identity.',
          default: false,
        }),
      ],
    })
  );

  // UI Settings Section
  SettingsRegistry.registerSection(
    defineSection({
      id: 'ui',
      name: 'Appearance',
      module: 'lama.core',
      order: 20,
      fields: [
        defineField({
          key: 'theme',
          type: 'select',
          label: 'Theme',
          description: 'Application color theme',
          default: 'dark',
          options: [
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
            { value: 'system', label: 'System' },
          ],
        }),
        defineField({
          key: 'fontSize',
          type: 'number',
          label: 'Font Size',
          description: 'Base font size in pixels',
          default: 14,
          min: 10,
          max: 24,
        }),
        defineField({
          key: 'compactMode',
          type: 'boolean',
          label: 'Compact Mode',
          description: 'Use compact layout for message display',
          default: false,
        }),
      ],
    })
  );

  // Network Settings Section
  SettingsRegistry.registerSection(
    defineSection({
      id: 'network',
      name: 'Network',
      module: 'lama.core',
      order: 30,
      fields: [
        defineField({
          key: 'autoConnect',
          type: 'boolean',
          label: 'Auto Connect',
          description: 'Automatically connect to peers on startup',
          default: true,
        }),
        defineField({
          key: 'maxConnections',
          type: 'number',
          label: 'Max Connections',
          description: 'Maximum number of peer connections',
          default: 10,
          min: 1,
          max: 50,
        }),
        defineField({
          key: 'discoveryEnabled',
          type: 'boolean',
          label: 'Discovery Enabled',
          description: 'Enable local network device discovery',
          default: false,
        }),
      ],
    })
  );

  // Privacy Settings Section
  SettingsRegistry.registerSection(
    defineSection({
      id: 'privacy',
      name: 'Privacy',
      module: 'lama.core',
      order: 40,
      fields: [
        defineField({
          key: 'sharePresence',
          type: 'boolean',
          label: 'Share Presence',
          description: 'Share online status with contacts',
          default: true,
        }),
        defineField({
          key: 'shareTypingIndicator',
          type: 'boolean',
          label: 'Typing Indicator',
          description: 'Show when you are typing to others',
          default: true,
        }),
        defineField({
          key: 'allowAnalytics',
          type: 'boolean',
          label: 'Allow Analytics',
          description: 'Send anonymous usage data to improve the app',
          default: false,
        }),
      ],
    })
  );

  // Memory Settings Section
  SettingsRegistry.registerSection(
    defineSection({
      id: 'memory',
      name: 'Memory',
      module: 'lama.core',
      order: 35,  // Between Network (30) and Privacy (40)
      fields: [
        defineField({
          key: 'autoExportEnabled',
          type: 'boolean',
          label: 'Auto-Export Memories',
          description: 'Automatically export memories as HTML files when created or updated',
          default: true,
        }),
        defineField({
          key: 'exportDirectory',
          type: 'string',
          label: 'Export Directory',
          description: 'Primary directory for memory exports (survives app data deletion)',
          default: '',  // Empty = use platform default (~/Documents/LAMA/memories)
        }),
        defineField({
          key: 'exportToCloud',
          type: 'boolean',
          label: 'Export to Cloud Storage',
          description: 'Also export to iCloud (macOS) or cloud storage folder',
          default: true,
        }),
        defineField({
          key: 'includeVerifiableCredential',
          type: 'boolean',
          label: 'Include Verifiable Credential',
          description: 'Embed W3C Verifiable Credential in exported HTML for verification',
          default: true,
        }),
      ],
    })
  );

  // Device Settings Section
  SettingsRegistry.registerSection(
    defineSection({
      id: 'device',
      name: 'Device',
      module: 'lama.core',
      order: 25,  // Between UI (20) and Network (30)
      fields: [
        defineField({
          key: 'discoveryEnabled',
          type: 'boolean',
          label: 'Discovery Enabled',
          description: 'Enable local network device discovery',
          default: true,
        }),
        defineField({
          key: 'discoveryPort',
          type: 'number',
          label: 'Discovery Port',
          description: 'UDP port for local network discovery',
          default: 49497,
          min: 1024,
          max: 65535,
        }),
        defineField({
          key: 'autoTrustKnownPersonDevices',
          type: 'boolean',
          label: 'Auto-Trust Known Devices',
          description: 'Automatically trust new devices from known contacts',
          default: false,
        }),
        defineField({
          key: 'profileVisibility',
          type: 'select',
          label: 'Profile Visibility',
          description: 'What to show during discovery',
          default: 'minimal',
          options: [
            { value: 'minimal', label: 'Name Only' },
            { value: 'full', label: 'Full Profile' },
          ],
        }),
        defineField({
          key: 'discoveryIdentity',
          type: 'custom',
          label: 'Discovery Identity',
          description: 'Custom identity for network discovery',
          default: {},
        }),
      ],
    })
  );

  // RSS settings (from rss.core)
  registerRssSettings();

  console.log('[lama.core] ✅ Settings sections registered');
}
