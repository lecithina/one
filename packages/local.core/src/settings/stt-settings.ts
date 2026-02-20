/**
 * STT (Speech-to-Text) Settings Registration for local.core
 */

import { SettingsRegistry, defineSection, defineField } from '@refinio/settings.core';

export interface STTSettings {
  defaultModel: string;
  language: string;
  autoDetectLanguage: boolean;
  enableTimestamps: boolean;
  vadSensitivity: number;
}

export const DEFAULT_STT_SETTINGS: STTSettings = {
  defaultModel: 'whisper-tiny',
  language: 'en',
  autoDetectLanguage: true,
  enableTimestamps: false,
  vadSensitivity: 0.5,
};

export const STTSettingsSection = defineSection({
  id: 'stt',
  name: 'Speech to Text',
  module: 'local.core',
  order: 51,
  fields: [
    defineField({
      key: 'defaultModel',
      type: 'select',
      label: 'Default STT Model',
      description: 'Whisper model for speech recognition',
      default: 'whisper-tiny',
      options: [
        { value: 'whisper-tiny', label: 'Whisper Tiny (Fast)' },
        { value: 'whisper-base', label: 'Whisper Base (Balanced)' },
        { value: 'whisper-small', label: 'Whisper Small (Accurate)' },
      ],
    }),
    defineField({
      key: 'language',
      type: 'select',
      label: 'Language',
      description: 'Primary language for transcription',
      default: 'en',
      options: [
        { value: 'en', label: 'English' },
        { value: 'de', label: 'German' },
        { value: 'es', label: 'Spanish' },
        { value: 'fr', label: 'French' },
      ],
    }),
    defineField({
      key: 'autoDetectLanguage',
      type: 'boolean',
      label: 'Auto-detect Language',
      description: 'Automatically detect spoken language',
      default: true,
    }),
    defineField({
      key: 'enableTimestamps',
      type: 'boolean',
      label: 'Word Timestamps',
      description: 'Include word-level timestamps in transcription',
      default: false,
    }),
    defineField({
      key: 'vadSensitivity',
      type: 'range',
      label: 'Voice Detection Sensitivity',
      description: 'How sensitive to detect speech vs silence',
      default: 0.5,
      min: 0,
      max: 1,
      step: 0.1,
    }),
  ],
});

export function registerSTTSettings(): void {
  SettingsRegistry.registerSection(STTSettingsSection);
}
