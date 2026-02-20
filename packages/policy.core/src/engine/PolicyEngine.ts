/**
 * PolicyEngine - Central policy enforcement
 *
 * Evaluates requests against Supply objects with policy: prefix
 */

import type { Supply } from '@refinio/one.models-exp/lib/recipes/MatchingRecipes.js';
import type { RequestContext } from '../types/context.js';
import type { PolicyDecision, RateLimitInfo } from '../types/decision.js';
import {
  decodePolicyMatch,
  isPolicyMatch,
  matchesPattern,
  type ParsedPolicySupply
} from './matching.js';

/**
 * Dependencies for PolicyEngine
 */
export interface PolicyEngineDependencies {
  /** Query supplies from ONE.core */
  querySupplies: (filter: { matchPrefix: string }) => Promise<Supply[]>;

  /** Store demand for audit trail */
  storeDemand?: (demand: PolicyDemandData) => Promise<void>;

  /** Callback when supplies change (for hot reload) */
  onSuppliesChanged?: (callback: () => void) => () => void;
}

/**
 * Data for logging a policy demand
 */
export interface PolicyDemandData {
  requestId: string;
  callerId: string;
  callerType: string;
  entryPoint: string;
  plan: string;
  method: string;
  topicId?: string;
  timestamp: number;
  matchedSupplyId?: string;
  decision: 'allowed' | 'denied';
  reason?: string;
}

/**
 * Rate limit counter
 */
interface RateLimitCounter {
  count: number;
  resetAt: number;
}

/**
 * PolicyEngine - evaluates policy supplies against requests
 */
export class PolicyEngine {
  private supplies: ParsedPolicySupply[] = [];
  private rateLimitCounters: Map<string, RateLimitCounter> = new Map();
  private unsubscribe?: () => void;

  constructor(private deps: PolicyEngineDependencies) {}

  /**
   * Initialize - load supplies from storage
   */
  async init(): Promise<void> {
    await this.loadSupplies();

    if (this.deps.onSuppliesChanged) {
      this.unsubscribe = this.deps.onSuppliesChanged(() => {
        this.loadSupplies().catch(err => {
          console.error('[PolicyEngine] Failed to reload supplies:', err);
        });
      });
    }

    console.log(`[PolicyEngine] Initialized with ${this.supplies.length} supplies`);
  }

  /**
   * Shutdown - cleanup subscriptions
   */
  shutdown(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = undefined;
    }
  }

  /**
   * Load policy supplies from storage
   */
  private async loadSupplies(): Promise<void> {
    const allSupplies = await this.deps.querySupplies({ matchPrefix: 'policy:' });

    this.supplies = allSupplies
      .filter(s => isPolicyMatch(s.match))
      .map(s => decodePolicyMatch(s.identity, s.match))
      .filter((s): s is ParsedPolicySupply => s !== null)
      .sort((a, b) => b.priority - a.priority);

    console.log(`[PolicyEngine] Loaded ${this.supplies.length} policy supplies`);
  }

  /**
   * Get all loaded supplies
   */
  getSupplies(): ParsedPolicySupply[] {
    return this.supplies;
  }

  /**
   * Evaluate a request against policy supplies
   */
  async evaluate(
    context: RequestContext,
    plan: string,
    method: string
  ): Promise<PolicyDecision> {
    const matchedRules: string[] = [];

    for (const supply of this.supplies) {
      if (this.matchesSupply(context, plan, method, supply)) {
        matchedRules.push(supply.id);

        switch (supply.action) {
          case 'allow':
            return this.createDecision(true, false, matchedRules, context, plan, method, supply.id);

          case 'allow-with-audit':
            return this.createDecision(true, true, matchedRules, context, plan, method, supply.id);

          case 'deny':
            return this.createDecision(false, false, matchedRules, context, plan, method, supply.id, `Denied by: ${supply.id}`);

          case 'rate-limit':
            const rateLimitResult = this.checkRateLimit(context, plan, method, supply);
            if (rateLimitResult.limited) {
              return {
                allowed: false,
                reason: `Rate limited: retry after ${rateLimitResult.retryAfter}ms`,
                rateLimit: rateLimitResult,
                matchedRules
              };
            }
            // Rate limit passed, continue checking
            continue;
        }
      }
    }

    // No supply matched - denied
    return this.createDecision(false, false, matchedRules, context, plan, method, undefined, 'No matching supply');
  }

  /**
   * Create and log a policy decision
   */
  private async createDecision(
    allowed: boolean,
    audit: boolean,
    matchedRules: string[],
    context: RequestContext,
    plan: string,
    method: string,
    matchedSupplyId?: string,
    reason?: string
  ): Promise<PolicyDecision> {
    // Log demand if store function provided
    if (this.deps.storeDemand) {
      try {
        await this.deps.storeDemand({
          requestId: context.requestId,
          callerId: context.callerId,
          callerType: context.callerType,
          entryPoint: context.entryPoint,
          plan,
          method,
          topicId: context.topicId,
          timestamp: context.timestamp,
          matchedSupplyId,
          decision: allowed ? 'allowed' : 'denied',
          reason
        });
      } catch (err) {
        console.error('[PolicyEngine] Failed to log demand:', err);
      }
    }

    return { allowed, audit, reason, matchedRules };
  }

  /**
   * Check if context matches a supply
   */
  private matchesSupply(
    context: RequestContext,
    plan: string,
    method: string,
    supply: ParsedPolicySupply
  ): boolean {
    // Check caller type (hash comparison)
    if (supply.callerTypes !== null) {
      if (!supply.callerTypes.includes(context.callerType)) {
        return false;
      }
    }

    // Check entry point (hash comparison)
    if (supply.entryPoints !== null) {
      if (!supply.entryPoints.includes(context.entryPoint)) {
        return false;
      }
    }

    // Check plan pattern
    if (!matchesPattern(plan, supply.plans)) {
      return false;
    }

    // Check method pattern
    if (!matchesPattern(method, supply.methods)) {
      return false;
    }

    return true;
  }

  /**
   * Check rate limiting
   */
  private checkRateLimit(
    context: RequestContext,
    plan: string,
    method: string,
    supply: ParsedPolicySupply
  ): RateLimitInfo {
    if (!supply.rateLimit) {
      return { limited: false, remaining: Infinity, resetAt: 0 };
    }

    const { maxRequests, windowMs, keyBy } = supply.rateLimit;

    // Build rate limit key
    let key: string;
    switch (keyBy) {
      case 'caller':
        key = `${supply.id}:${context.callerId}`;
        break;
      case 'topic':
        key = `${supply.id}:${context.topicId || 'global'}`;
        break;
      case 'method':
        key = `${supply.id}:${plan}.${method}`;
        break;
      case 'plan':
        key = `${supply.id}:${plan}`;
        break;
      default:
        key = supply.id;
    }

    const now = Date.now();
    let counter = this.rateLimitCounters.get(key);

    // Reset if window expired
    if (!counter || counter.resetAt <= now) {
      counter = { count: 0, resetAt: now + windowMs };
      this.rateLimitCounters.set(key, counter);
    }

    // Check BEFORE incrementing
    if (counter.count >= maxRequests) {
      return {
        limited: true,
        remaining: 0,
        resetAt: counter.resetAt,
        retryAfter: counter.resetAt - now
      };
    }

    // Only increment if not limited
    counter.count++;

    return {
      limited: false,
      remaining: maxRequests - counter.count,
      resetAt: counter.resetAt
    };
  }
}
