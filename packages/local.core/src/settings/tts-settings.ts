/**
 * TTS Settings Registration for local.core
 *
 * Registers TTS settings section with settings.core registry.
 * This makes TTS settings appear in the unified settings UI.
 */

import { SettingsRegistry, defineSection, defineField } from '@refinio/settings.core';

/**
 * TTS Settings interface
 */
export interface TTSSettings {
  defaultModel: string;
  speed: number;
  pitch: number;
  autoPlay: boolean;
  cacheVoices: boolean;
}

/**
 * Default TTS settings
 */
export const DEFAULT_TTS_SETTINGS: TTSSettings = {
  defaultModel: 'kokoro',
  speed: 1.0,
  pitch: 1.0,
  autoPlay: false,
  cacheVoices: true,
};

/**
 * TTS Settings section definition
 */
export const TTSSettingsSection = defineSection({
  id: 'tts',
  name: 'Text to Speech',
  module: 'local.core',
  order: 50, // After AI settings
  fields: [
    defineField({
      key: 'defaultModel',
      type: 'select',
      label: 'Default TTS Model',
      description: 'Model used for text-to-speech synthesis',
      default: 'kokoro',
      options: [
        { value: 'kokoro', label: 'Kokoro (WebGPU, Fast)' },
      ],
    }),
    defineField({
      key: 'speed',
      type: 'range',
      label: 'Speech Speed',
      description: 'Playback speed multiplier',
      default: 1.0,
      min: 0.5,
      max: 2.0,
      step: 0.1,
    }),
    defineField({
      key: 'pitch',
      type: 'range',
      label: 'Voice Pitch',
      description: 'Pitch adjustment',
      default: 1.0,
      min: 0.5,
      max: 2.0,
      step: 0.1,
    }),
    defineField({
      key: 'autoPlay',
      type: 'boolean',
      label: 'Auto-play Responses',
      description: 'Automatically speak AI responses',
      default: false,
    }),
    defineField({
      key: 'cacheVoices',
      type: 'boolean',
      label: 'Cache Voice Data',
      description: 'Cache processed voice embeddings for faster synthesis',
      default: true,
    }),
  ],
});

/**
 * Register TTS settings with the global registry
 * Call this during module initialization
 */
export function registerTTSSettings(): void {
  SettingsRegistry.registerSection(TTSSettingsSection);
}
