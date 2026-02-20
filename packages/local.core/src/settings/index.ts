/**
 * local.core Settings Registration
 *
 * Registers all local.core settings sections with settings.core.
 * Call registerLocalCoreSettings() during app initialization.
 */

import { registerTTSSettings, TTSSettingsSection, DEFAULT_TTS_SETTINGS } from './tts-settings.js';
import type { TTSSettings } from './tts-settings.js';

import { registerSTTSettings, STTSettingsSection, DEFAULT_STT_SETTINGS } from './stt-settings.js';
import type { STTSettings } from './stt-settings.js';

// Re-export
export { registerTTSSettings, TTSSettingsSection, DEFAULT_TTS_SETTINGS };
export type { TTSSettings };
export { registerSTTSettings, STTSettingsSection, DEFAULT_STT_SETTINGS };
export type { STTSettings };

/**
 * Register all local.core settings sections
 */
export function registerLocalCoreSettings(): void {
  registerTTSSettings();
  registerSTTSettings();
  console.log('[local.core] Settings sections registered');
}
