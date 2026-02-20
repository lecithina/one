/**
 * AuditLogger - logs policy decisions and execution results
 */

import type { RequestContext } from '../types/context.js';
import type { AuditEntry, AuditEntryObject } from './types.js';

/**
 * Dependencies for AuditLogger
 */
export interface AuditLoggerDependencies {
  /** Store audit entry to ONE.core */
  storeEntry: (entry: AuditEntryObject) => Promise<void>;

  /** Query audit entries */
  queryEntries?: (filter: {
    startTime?: number;
    endTime?: number;
    callerId?: string;
    plan?: string;
    decision?: 'allowed' | 'denied';
  }) => Promise<AuditEntryObject[]>;
}

/**
 * In-flight request tracking
 */
interface PendingEntry {
  entry: AuditEntry;
  startTime: number;
}

/**
 * AuditLogger - tracks policy decisions
 */
export class AuditLogger {
  private pending: Map<string, PendingEntry> = new Map();

  constructor(private deps: AuditLoggerDependencies) {}

  /**
   * Log a request (before execution)
   */
  logRequest(
    context: RequestContext,
    plan: string,
    method: string,
    params: unknown,
    decision: 'allowed' | 'denied',
    matchedRules: string[],
    reason?: string
  ): void {
    const entry: AuditEntry = {
      id: crypto.randomUUID(),
      timestamp: context.timestamp,
      requestId: context.requestId,
      callerId: context.callerId,
      callerType: context.callerType,
      entryPoint: context.entryPoint,
      plan,
      method,
      params,
      topicId: context.topicId,
      credentialId: context.credentialId,
      decision,
      denyReason: reason,
      matchedRules
    };

    if (decision === 'denied') {
      // Denied requests are logged immediately
      this.storeEntry(entry);
    } else {
      // Allowed requests wait for result
      this.pending.set(context.requestId, {
        entry,
        startTime: Date.now()
      });
    }
  }

  /**
   * Log execution result (after execution)
   */
  async logResult(
    requestId: string,
    success: boolean,
    executionTimeMs: number,
    error?: string
  ): Promise<void> {
    const pending = this.pending.get(requestId);
    if (!pending) {
      console.warn(`[AuditLogger] No pending entry for request: ${requestId}`);
      return;
    }

    this.pending.delete(requestId);

    const entry: AuditEntry = {
      ...pending.entry,
      executionTimeMs,
      success,
      error
    };

    await this.storeEntry(entry);
  }

  /**
   * Store an audit entry
   */
  private async storeEntry(entry: AuditEntry): Promise<void> {
    const obj: AuditEntryObject = {
      $type$: 'AuditEntry',
      id: entry.id,
      timestamp: entry.timestamp,
      requestId: entry.requestId,
      callerId: entry.callerId,
      callerType: entry.callerType,
      entryPoint: entry.entryPoint,
      plan: entry.plan,
      method: entry.method,
      params: entry.params !== undefined ? JSON.stringify(entry.params) : undefined,
      topicId: entry.topicId,
      credentialId: entry.credentialId,
      decision: entry.decision,
      denyReason: entry.denyReason,
      executionTimeMs: entry.executionTimeMs,
      success: entry.success,
      error: entry.error,
      matchedRules: JSON.stringify(entry.matchedRules)
    };

    try {
      await this.deps.storeEntry(obj);
    } catch (err) {
      console.error('[AuditLogger] Failed to store entry:', err);
    }
  }

  /**
   * Query audit entries
   */
  async query(filter: {
    startTime?: number;
    endTime?: number;
    callerId?: string;
    plan?: string;
    decision?: 'allowed' | 'denied';
  }): Promise<AuditEntry[]> {
    if (!this.deps.queryEntries) {
      throw new Error('Query not supported - no queryEntries dependency provided');
    }

    const objects = await this.deps.queryEntries(filter);

    return objects.map(obj => ({
      id: obj.id,
      timestamp: obj.timestamp,
      requestId: obj.requestId,
      callerId: obj.callerId,
      callerType: obj.callerType as any,
      entryPoint: obj.entryPoint as any,
      plan: obj.plan,
      method: obj.method,
      params: obj.params ? JSON.parse(obj.params) : undefined,
      topicId: obj.topicId,
      credentialId: obj.credentialId,
      decision: obj.decision,
      denyReason: obj.denyReason,
      executionTimeMs: obj.executionTimeMs,
      success: obj.success,
      error: obj.error,
      matchedRules: JSON.parse(obj.matchedRules)
    }));
  }
}
