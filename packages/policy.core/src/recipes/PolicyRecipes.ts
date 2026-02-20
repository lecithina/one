/**
 * ONE.core Recipes for policy objects
 */

import type { Recipe } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * CallerType Recipe - defines a type of caller
 */
export const CallerTypeRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'CallerType',
  rule: [
    {
      itemprop: 'name',
      itemtype: { type: 'string' },
      isId: true
    },
    {
      itemprop: 'description',
      itemtype: { type: 'string' },
      optional: true
    }
  ]
};

/**
 * EntryPoint Recipe - defines how requests enter the system
 */
export const EntryPointRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'EntryPoint',
  rule: [
    {
      itemprop: 'name',
      itemtype: { type: 'string' },
      isId: true
    },
    {
      itemprop: 'description',
      itemtype: { type: 'string' },
      optional: true
    }
  ]
};

/**
 * AuditEntry Recipe - logs policy decisions
 */
export const AuditEntryRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'AuditEntry',
  rule: [
    {
      itemprop: 'id',
      itemtype: { type: 'string' },
      isId: true
    },
    {
      itemprop: 'timestamp',
      itemtype: { type: 'integer' }
    },
    {
      itemprop: 'requestId',
      itemtype: { type: 'string' }
    },
    {
      itemprop: 'callerId',
      itemtype: { type: 'string' }
    },
    {
      itemprop: 'callerType',
      itemtype: { type: 'string' }
    },
    {
      itemprop: 'entryPoint',
      itemtype: { type: 'string' }
    },
    {
      itemprop: 'plan',
      itemtype: { type: 'string' }
    },
    {
      itemprop: 'method',
      itemtype: { type: 'string' }
    },
    {
      itemprop: 'params',
      itemtype: { type: 'string' },
      optional: true
    },
    {
      itemprop: 'credentialId',
      itemtype: { type: 'string' },
      optional: true
    },
    {
      itemprop: 'topicId',
      itemtype: { type: 'string' },
      optional: true
    },
    {
      itemprop: 'decision',
      itemtype: { type: 'string' }
    },
    {
      itemprop: 'denyReason',
      itemtype: { type: 'string' },
      optional: true
    },
    {
      itemprop: 'matchedRules',
      itemtype: { type: 'string' }
    },
    {
      itemprop: 'executionTimeMs',
      itemtype: { type: 'integer' },
      optional: true
    },
    {
      itemprop: 'success',
      itemtype: { type: 'boolean' },
      optional: true
    },
    {
      itemprop: 'error',
      itemtype: { type: 'string' },
      optional: true
    }
  ]
};

/**
 * All policy recipes for registration
 */
export const PolicyRecipes = [
  CallerTypeRecipe,
  EntryPointRecipe,
  AuditEntryRecipe
];
