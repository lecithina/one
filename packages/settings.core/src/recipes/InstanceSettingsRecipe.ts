/**
 * InstanceSettings Recipe
 *
 * Compound settings object referenced by Instance.
 * Contains references to individual module settings objects.
 *
 * This enables:
 * - Remote management via IoM (Internet of Machines)
 * - Fine-grained CHUM sync per module
 * - Orchestration of multiple instances
 * - Access control per settings category
 */

import type { Recipe } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * InstanceSettings - compound object referenced by Instance
 *
 * ID: instanceId (links to owning Instance)
 * References module settings objects by their idHash
 */
export const InstanceSettingsRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'InstanceSettings',
  rule: [
    {
      // Links to the Instance this settings belongs to
      itemprop: 'instance',
      isId: true,
      itemtype: {
        type: 'referenceToId',
        allowedTypes: new Set(['Instance']),
      },
    },
    {
      // Map of module ID -> settings object reference
      // e.g., { "tts": <SHA256IdHash>, "stt": <SHA256IdHash>, "chat": <SHA256IdHash> }
      itemprop: 'modules',
      itemtype: {
        type: 'map',
        key: { type: 'string' }, // module ID
        value: {
          type: 'referenceToId',
          allowedTypes: new Set(['ModuleSettings']),
        },
      },
    },
    {
      itemprop: 'updatedAt',
      itemtype: { type: 'integer' },
    },
  ],
};

/**
 * ModuleSettings - base type for all module settings
 *
 * Each module (tts, stt, chat, ai) creates versioned objects of this type.
 * The actual settings data is stored as a JSON string (stringifiable).
 *
 * ID: moduleId + instanceId (unique per module per instance)
 */
export const ModuleSettingsRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'ModuleSettings',
  rule: [
    {
      // Module identifier (e.g., "tts", "stt", "chat", "ai")
      itemprop: 'moduleId',
      isId: true,
      itemtype: { type: 'string' },
    },
    {
      // Instance this settings belongs to
      itemprop: 'instance',
      isId: true,
      itemtype: {
        type: 'referenceToId',
        allowedTypes: new Set(['Instance']),
      },
    },
    {
      // Settings data as JSON (schema defined by module's SettingsSection)
      itemprop: 'data',
      itemtype: { type: 'stringifiable' },
    },
    {
      // Schema version for migrations
      itemprop: 'schemaVersion',
      itemtype: { type: 'integer' },
    },
    {
      itemprop: 'updatedAt',
      itemtype: { type: 'integer' },
    },
  ],
};

/**
 * All settings recipes for registration
 */
export const SettingsRecipes = [
  InstanceSettingsRecipe,
  ModuleSettingsRecipe,
];
