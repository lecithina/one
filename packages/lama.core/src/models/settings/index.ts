/**
 * Settings Managers Index
 * Unified export point for all settings managers in lama.core
 *
 * NOTE: AISettingsManager has been removed. Use settings.core's SettingsPlan
 * with the 'ai' module registered in lama.core/settings/index.ts instead.
 */

// Global LLM Settings Manager - Core LLM parameters (per user/Person)
export { GlobalLLMSettingsManager, DEFAULT_LLM_SETTINGS } from './GlobalLLMSettingsManager.js';
export type { GlobalLLMSettingsManagerDeps } from './GlobalLLMSettingsManager.js';

// Word Cloud Settings Manager - Word cloud visualization settings
export { WordCloudSettingsManager, wordCloudSettingsManager, createWordCloudSettings, DEFAULT_WORD_CLOUD_SETTINGS } from './WordCloudSettingsManager.js';
