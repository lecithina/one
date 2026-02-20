/**
 * Audit types
 */

import type { CallerTypeHash, EntryPointHash } from '../types/registration.js';

/**
 * Audit entry stored in ONE.core
 */
export interface AuditEntryObject {
  $type$: 'AuditEntry';
  id: string;
  timestamp: number;
  requestId: string;
  callerId: string;
  callerType: string;
  entryPoint: string;
  plan: string;
  method: string;
  params?: string;  // JSON stringified
  topicId?: string;
  credentialId?: string;
  decision: 'allowed' | 'denied';
  denyReason?: string;
  executionTimeMs?: number;
  success?: boolean;
  error?: string;
  matchedRules: string;  // JSON stringified array
}

/**
 * In-memory audit entry
 */
export interface AuditEntry {
  id: string;
  timestamp: number;
  requestId: string;
  callerId: string;
  callerType: CallerTypeHash;
  entryPoint: EntryPointHash;
  plan: string;
  method: string;
  params?: unknown;
  topicId?: string;
  credentialId?: string;
  decision: 'allowed' | 'denied';
  denyReason?: string;
  executionTimeMs?: number;
  success?: boolean;
  error?: string;
  matchedRules: string[];
}
