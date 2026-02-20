/**
 * Memory Export Settings
 *
 * Configuration for automatic memory export:
 * - Auto-export enabled by default
 * - Storage location selection
 * - Template customization for HTML rendering
 */

import { SettingsRegistry, defineSection, defineField } from '../registry/SettingsRegistry.js';

/**
 * Memory Export Settings interface
 */
export interface MemoryExportSettings {
  /** Enable automatic export of memories */
  autoExport: boolean;

  /** Storage location for exported memories (platform-specific path) */
  exportLocation: string;

  /** Template ID for HTML rendering */
  templateId: string;

  /** Include signature in exports */
  includeSignature: boolean;

  /** Embed signer profile in exports */
  embedProfile: boolean;

  /** Embed certificate chain for offline verification */
  embedCertificateChain: boolean;

  /** Resolve external file URLs to embedded BLOBs */
  resolveExternalUrls: boolean;

  /** Restore memories from storage location on app startup */
  restoreOnInit: boolean;

  /** Show restore prompt on login screen */
  showRestorePrompt: boolean;

  /** Per-topic auto-export overrides. Key = topicId, value = true (export) or false (no export) */
  topicOverrides: Record<string, boolean>;
}

/**
 * Available export templates
 */
export const EXPORT_TEMPLATES = [
  { value: 'default', label: 'Default (Clean & Readable)' },
  { value: 'compact', label: 'Compact (Minimal Styling)' },
  { value: 'rich', label: 'Rich (Full Metadata Display)' },
  { value: 'print', label: 'Print-Friendly (Black & White)' },
  { value: 'archive', label: 'Archive (Maximum Compatibility)' },
] as const;

/**
 * Default memory export settings
 */
export const DEFAULT_MEMORY_EXPORT_SETTINGS: MemoryExportSettings = {
  autoExport: true,
  exportLocation: '', // Empty = system default (Downloads folder)
  templateId: 'default',
  includeSignature: true,
  embedProfile: true,
  embedCertificateChain: true,
  resolveExternalUrls: false,
  restoreOnInit: false,
  showRestorePrompt: true,
  topicOverrides: {},
};

/**
 * Memory Export Settings section definition
 */
export const MemoryExportSettingsSection = defineSection({
  id: 'memoryExport',
  name: 'Memory Export',
  module: 'settings.core',
  order: 60, // After TTS settings
  fields: [
    defineField({
      key: 'autoExport',
      type: 'boolean',
      label: 'Auto-Export Memories',
      description: 'Automatically export memories when created or updated',
      default: true,
    }),
    defineField({
      key: 'exportLocation',
      type: 'string',
      label: 'Export Location',
      description: 'Folder path for exported memories. Leave empty for system Downloads folder.',
      default: '',
      validate: (value: string) => {
        // Allow empty (uses default) or validate path format
        if (value === '') return null;
        // Basic path validation - platform-specific validation happens at runtime
        if (value.includes('\0')) return 'Invalid path characters';
        return null;
      },
    }),
    defineField({
      key: 'templateId',
      type: 'select',
      label: 'Export Template',
      description: 'HTML template used for rendering exported memories',
      default: 'default',
      options: [...EXPORT_TEMPLATES],
    }),
    defineField({
      key: 'includeSignature',
      type: 'boolean',
      label: 'Sign Exports',
      description: 'Cryptographically sign exported memories for authenticity verification',
      default: true,
    }),
    defineField({
      key: 'embedProfile',
      type: 'boolean',
      label: 'Embed Signer Profile',
      description: 'Include your profile in exports for recipient identification',
      default: true,
    }),
    defineField({
      key: 'embedCertificateChain',
      type: 'boolean',
      label: 'Embed Certificate Chain',
      description: 'Include trust certificates for offline signature verification',
      default: true,
    }),
    defineField({
      key: 'resolveExternalUrls',
      type: 'boolean',
      label: 'Embed External Files',
      description: 'Convert file:// references to embedded content (increases file size)',
      default: false,
    }),
    defineField({
      key: 'restoreOnInit',
      type: 'boolean',
      label: 'Restore Memories on Startup',
      description: 'Automatically import memories from storage location when app starts',
      default: false,
    }),
    defineField({
      key: 'showRestorePrompt',
      type: 'boolean',
      label: 'Show Restore Prompt',
      description: 'Show option to restore memories on the login screen',
      default: true,
    }),
    defineField({
      key: 'topicOverrides',
      type: 'custom',
      label: 'Topic Export Overrides',
      description: 'Per-topic export settings that override the global default',
      default: {},
    }),
  ],
});

/**
 * Register memory export settings with the global registry
 * Call this during module initialization
 */
export function registerMemoryExportSettings(): void {
  SettingsRegistry.registerSection(MemoryExportSettingsSection);
}

/**
 * Get template display name from ID
 */
export function getTemplateLabel(templateId: string): string {
  const template = EXPORT_TEMPLATES.find(t => t.value === templateId);
  return template?.label ?? templateId;
}

/**
 * Validate that a template ID is valid
 */
export function isValidTemplateId(templateId: string): boolean {
  return EXPORT_TEMPLATES.some(t => t.value === templateId);
}

/**
 * Determine effective auto-export state for a topic
 * @param globalAutoExport - Global auto-export setting
 * @param topicOverrides - Per-topic overrides map
 * @param topicId - Topic ID to check
 * @returns true if export is enabled for this topic
 */
export function isTopicExportEnabled(
  globalAutoExport: boolean,
  topicOverrides: Record<string, boolean>,
  topicId: string
): boolean {
  if (topicId in topicOverrides) {
    return topicOverrides[topicId];
  }
  return globalAutoExport;
}

/**
 * Check if a topic has an explicit override (different from global)
 */
export function hasTopicOverride(
  topicOverrides: Record<string, boolean>,
  topicId: string
): boolean {
  return topicId in topicOverrides;
}

/**
 * Set or clear a topic's export override
 * @returns Updated topicOverrides object
 */
export function setTopicExportOverride(
  topicOverrides: Record<string, boolean>,
  topicId: string,
  enabled: boolean | null  // null = clear override (inherit global)
): Record<string, boolean> {
  const updated = { ...topicOverrides };
  if (enabled === null) {
    delete updated[topicId];
  } else {
    updated[topicId] = enabled;
  }
  return updated;
}
