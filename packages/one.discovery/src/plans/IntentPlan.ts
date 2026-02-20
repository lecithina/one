import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { Supply, Demand } from './RegistryPlan.js';

export type IntentState = 'pending' | 'running' | 'completed' | 'failed';

/**
 * Intent - Auditable match decision between supply and demand
 *
 * Captures the full context of why a match was made:
 * - Links to supply and demand
 * - Match score and reason
 * - Authority chain
 * - Execution state and result
 */
export interface Intent {
  // Identity
  id: string;

  // Match context
  supplyId: string;
  demandId: string;
  supply: Supply;
  demand: Demand;

  // Decision
  score: number;
  reason: string;
  alternatives?: string[];

  // Authority verification
  authorityChain?: SHA256IdHash<Person>[];
  verifiedAt?: Date;

  // Execution state
  state: IntentState;
  result?: unknown;
  error?: string;

  // Timing
  createdAt: Date;
  startedAt?: Date;
  completedAt?: Date;
}

/**
 * IntentPlan - Creates and manages match intents
 *
 * Provides:
 * - Intent creation from supply/demand match
 * - State machine for intent lifecycle
 * - Audit trail for match decisions
 */
export class IntentPlan {
  static get planName(): string { return 'Discovery.Intent'; }
  static get description(): string { return 'Match intent creation and lifecycle management'; }

  /**
   * Create an intent from a matched supply and demand
   */
  static createIntent(
    supply: Supply,
    demand: Demand,
    options: { score: number; reason?: string; alternatives?: string[] }
  ): Intent {
    return {
      id: `intent-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      supplyId: supply.id,
      demandId: demand.id,
      supply,
      demand,
      score: options.score,
      reason: options.reason || 'Match found',
      alternatives: options.alternatives,
      state: 'pending',
      createdAt: new Date()
    };
  }

  /**
   * Start intent execution
   */
  static start(intent: Intent): Intent {
    if (intent.state !== 'pending') {
      throw new Error(`Cannot start intent in state: ${intent.state}`);
    }
    return {
      ...intent,
      state: 'running',
      startedAt: new Date()
    };
  }

  /**
   * Mark intent as completed with result
   */
  static complete(intent: Intent, result: unknown): Intent {
    if (intent.state !== 'running') {
      throw new Error(`Cannot complete intent in state: ${intent.state}`);
    }
    return {
      ...intent,
      state: 'completed',
      result,
      completedAt: new Date()
    };
  }

  /**
   * Mark intent as failed with error
   */
  static fail(intent: Intent, error: string): Intent {
    if (intent.state !== 'running' && intent.state !== 'pending') {
      throw new Error(`Cannot fail intent in state: ${intent.state}`);
    }
    return {
      ...intent,
      state: 'failed',
      error,
      completedAt: new Date()
    };
  }
}
