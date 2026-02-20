/**
 * Type Registration Objects
 * CallerType and EntryPoint are ONE.core objects referenced by SHA256IdHash
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';

/**
 * Branded hash type for CallerType references
 */
export type CallerTypeHash = SHA256IdHash<'CallerType'>;

/**
 * Branded hash type for EntryPoint references
 */
export type EntryPointHash = SHA256IdHash<'EntryPoint'>;

/**
 * CallerType object - defines a type of caller (user, llm, system, etc.)
 * Stored in ONE.core, referenced by hash
 */
export interface CallerTypeObject {
  $type$: 'CallerType';
  name: string;
  description?: string;
}

/**
 * EntryPoint object - defines how a request enters the system
 * Stored in ONE.core, referenced by hash
 */
export interface EntryPointObject {
  $type$: 'EntryPoint';
  name: string;
  description?: string;
}
