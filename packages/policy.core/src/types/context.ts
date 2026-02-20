/**
 * RequestContext - carries information about a request's origin
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { CallerTypeHash, EntryPointHash } from './registration.js';

/**
 * Context for a policy evaluation request
 */
export interface RequestContext {
  /** Identity hash of the caller */
  callerId: SHA256IdHash;

  /** Type of caller (hash reference to CallerType object) */
  callerType: CallerTypeHash;

  /** How the request entered the system (hash reference to EntryPoint object) */
  entryPoint: EntryPointHash;

  /** Optional topic scope */
  topicId?: SHA256IdHash;

  /** Optional conversation scope */
  conversationId?: SHA256IdHash;

  /** Request timestamp */
  timestamp: number;

  /** Unique request identifier */
  requestId: string;

  /** Optional credential for remote requests */
  credentialId?: string;
}
