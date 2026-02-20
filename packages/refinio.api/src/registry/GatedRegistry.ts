/**
 * GatedRegistry - Access-controlled Plan execution
 *
 * Wraps PlanRegistry to add certificate-based access control.
 * Methods can be marked as "gated" requiring valid certificates.
 *
 * Design:
 * - Plans are registered normally
 * - Methods are marked as gated via addGate()
 * - execute() checks CertificateIndex before running gated methods
 * - Ungated methods execute without access checks
 *
 * @example
 * ```typescript
 * const gatedRegistry = new GatedRegistry(planRegistry, certIndex, myPersonId);
 *
 * // Mark methods as requiring access control
 * gatedRegistry.addGate('chat', 'sendMessage', {
 *   context: 'chat',
 *   requiredTrustLevel: 'trusted'
 * });
 *
 * // Execute with access check
 * await gatedRegistry.execute('chat', 'sendMessage', [message], peerId);
 * // Throws AccessDeniedError if peer lacks valid certificate
 * ```
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { PlanRegistry, ExecutionResult } from './PlanRegistry.js';
import type { TrustLevel } from '@refinio/trust.core/types/trust-types.js';
import { TRUST_LEVEL_ORDER } from '@refinio/trust.core/types/trust-types.js';

/**
 * Required trust level for access control.
 * Re-exported from trust.core for convenience.
 */
export type { TrustLevel };
export { TRUST_LEVEL_ORDER };
import { getGatedMethods, toMethodGate } from './PlanGate.js';
import type { GateConfig } from './PlanGate.js';

/**
 * Shadow mode event for monitoring
 */
export interface ShadowModeEvent {
  type: 'access_denied' | 'access_granted';
  timestamp: number;
  planName: string;
  methodName: string;
  peer: SHA256IdHash<Person>;
  requiredContext: string;
  requiredTrustLevel: TrustLevel;
  /** Only present for denials */
  wouldHaveBlocked?: boolean;
}

/**
 * Shadow mode statistics
 */
export interface ShadowModeStats {
  /** Total events since startup or last reset */
  totalEvents: number;
  /** Total denials (would have been blocked) */
  totalDenials: number;
  /** Total grants */
  totalGrants: number;
  /** Denials by plan.method */
  denialsByMethod: Map<string, number>;
  /** Denials by peer */
  denialsByPeer: Map<string, number>;
  /** Recent events (last N) */
  recentEvents: ShadowModeEvent[];
  /** When stats were last reset */
  startedAt: number;
}

/**
 * Callback for shadow mode events
 */
export type ShadowModeListener = (event: ShadowModeEvent) => void;

/**
 * Gate configuration for a method
 */
export interface MethodGate {
  /** Context required (e.g., 'chat', 'health', '*') */
  context: string;

  /** Minimum trust level required (e.g., 'trusted', 'low') */
  requiredTrustLevel: TrustLevel;

  /** Optional custom check function */
  customCheck?: (params: any, peer: SHA256IdHash<Person>) => Promise<boolean>;
}

/**
 * Access check interface - injected to decouple from trust.abac
 */
export interface AccessChecker {
  /**
   * Check if a peer's trust level meets the required level in a context.
   * Returns true if access is allowed, false otherwise.
   */
  hasTrustLevel(
    peer: SHA256IdHash<Person>,
    context: string,
    requiredLevel: TrustLevel
  ): Promise<boolean>;
}

/**
 * Error thrown when access is denied
 */
export class AccessDeniedError extends Error {
  readonly planName: string;
  readonly methodName: string;
  readonly peer: SHA256IdHash<Person>;
  readonly requiredContext: string;
  readonly requiredTrustLevel: TrustLevel;

  constructor(
    planName: string,
    methodName: string,
    peer: SHA256IdHash<Person>,
    requiredContext: string,
    requiredTrustLevel: TrustLevel
  ) {
    super(
      `Access denied: ${planName}.${methodName} requires '${requiredTrustLevel}' ` +
      `trust level in context '${requiredContext}' for peer ${peer.substring(0, 8)}...`
    );
    this.name = 'AccessDeniedError';
    this.planName = planName;
    this.methodName = methodName;
    this.peer = peer;
    this.requiredContext = requiredContext;
    this.requiredTrustLevel = requiredTrustLevel;
  }
}

/**
 * GatedRegistry configuration options
 */
export interface GatedRegistryOptions {
  /** Shadow mode: log denials but don't enforce */
  shadowMode?: boolean;
  /** Enable debug logging */
  debug?: boolean;
  /** Maximum recent events to keep in stats */
  maxRecentEvents?: number;
}

/**
 * GatedRegistry - Access-controlled Plan execution
 */
export class GatedRegistry {
  private registry: PlanRegistry;
  private accessChecker: AccessChecker;
  private myPersonId: SHA256IdHash<Person>;

  /** Gates by plan -> method */
  private gates: Map<string, Map<string, MethodGate>> = new Map();

  /** Shadow mode: log denials but don't enforce */
  private shadowMode: boolean = false;

  /** Debug logging */
  private debug: boolean = false;

  /** Shadow mode event listeners */
  private shadowListeners: Set<ShadowModeListener> = new Set();

  /** Shadow mode statistics */
  private shadowStats: ShadowModeStats = {
    totalEvents: 0,
    totalDenials: 0,
    totalGrants: 0,
    denialsByMethod: new Map(),
    denialsByPeer: new Map(),
    recentEvents: [],
    startedAt: Date.now()
  };

  /** Max recent events to keep */
  private maxRecentEvents: number = 100;

  constructor(
    registry: PlanRegistry,
    accessChecker: AccessChecker,
    myPersonId: SHA256IdHash<Person>,
    options?: GatedRegistryOptions
  ) {
    this.registry = registry;
    this.accessChecker = accessChecker;
    this.myPersonId = myPersonId;
    this.shadowMode = options?.shadowMode ?? false;
    this.debug = options?.debug ?? false;
    this.maxRecentEvents = options?.maxRecentEvents ?? 100;
  }

  /**
   * Add a gate to a plan method.
   * Gated methods require valid certificates to execute.
   */
  addGate(planName: string, methodName: string, gate: MethodGate): void {
    let planGates = this.gates.get(planName);
    if (!planGates) {
      planGates = new Map();
      this.gates.set(planName, planGates);
    }
    planGates.set(methodName, gate);
    this.log(`Added gate: ${planName}.${methodName} requires ${gate.requiredTrustLevel} in ${gate.context}`);
  }

  /**
   * Remove a gate from a plan method.
   */
  removeGate(planName: string, methodName: string): boolean {
    const planGates = this.gates.get(planName);
    if (!planGates) return false;
    return planGates.delete(methodName);
  }

  /**
   * Check if a method is gated.
   */
  isGated(planName: string, methodName: string): boolean {
    const planGates = this.gates.get(planName);
    return planGates?.has(methodName) ?? false;
  }

  /**
   * Get the gate for a method.
   */
  getGate(planName: string, methodName: string): MethodGate | undefined {
    return this.gates.get(planName)?.get(methodName);
  }

  /**
   * Execute a plan method with access control.
   *
   * @param planName - Plan name
   * @param methodName - Method to execute
   * @param params - Method parameters
   * @param peer - Peer requesting execution (for gated methods)
   * @returns Execution result
   * @throws AccessDeniedError if peer lacks required certificate
   */
  async execute<T = any>(
    planName: string,
    methodName: string,
    params?: any,
    peer?: SHA256IdHash<Person>
  ): Promise<ExecutionResult<T>> {
    // Check if method is gated
    const gate = this.getGate(planName, methodName);

    if (gate) {
      // Gated method - require peer and check access
      if (!peer) {
        throw new AccessDeniedError(
          planName,
          methodName,
          '' as SHA256IdHash<Person>,
          gate.context,
          gate.requiredTrustLevel
        );
      }

      // Skip check for self
      if (peer !== this.myPersonId) {
        const hasAccess = await this.checkAccess(peer, gate, params);

        if (!hasAccess) {
          const event: ShadowModeEvent = {
            type: 'access_denied',
            timestamp: Date.now(),
            planName,
            methodName,
            peer,
            requiredContext: gate.context,
            requiredTrustLevel: gate.requiredTrustLevel,
            wouldHaveBlocked: true
          };

          this.emitShadowEvent(event);

          this.log(
            `🚫 ACCESS DENIED: ${planName}.${methodName} for peer ${peer.substring(0, 8)}... ` +
            `(requires ${gate.requiredTrustLevel} in ${gate.context})`
          );

          if (!this.shadowMode) {
            throw new AccessDeniedError(
              planName,
              methodName,
              peer,
              gate.context,
              gate.requiredTrustLevel
            );
          } else {
            this.log('⚠️  SHADOW MODE - allowing despite denial');
          }
        } else {
          const event: ShadowModeEvent = {
            type: 'access_granted',
            timestamp: Date.now(),
            planName,
            methodName,
            peer,
            requiredContext: gate.context,
            requiredTrustLevel: gate.requiredTrustLevel
          };

          this.emitShadowEvent(event);

          this.log(
            `✅ ACCESS GRANTED: ${planName}.${methodName} for peer ${peer.substring(0, 8)}...`
          );
        }
      }
    }

    // Execute via underlying registry
    return this.registry.execute<T>(planName, methodName, params);
  }

  /**
   * Check if a peer has access for a gate.
   */
  private async checkAccess(
    peer: SHA256IdHash<Person>,
    gate: MethodGate,
    params: any
  ): Promise<boolean> {
    // Check custom validator first
    if (gate.customCheck) {
      const customResult = await gate.customCheck(params, peer);
      if (!customResult) return false;
    }

    // Check certificate-based access
    return this.accessChecker.hasTrustLevel(peer, gate.context, gate.requiredTrustLevel);
  }

  /**
   * Enable or disable shadow mode.
   * In shadow mode, denials are logged but not enforced.
   */
  setShadowMode(enabled: boolean): void {
    this.shadowMode = enabled;
    if (enabled) {
      this.resetShadowStats();
    }
    this.log(`Shadow mode ${enabled ? 'enabled' : 'disabled'}`);
  }

  /**
   * Check if shadow mode is enabled.
   */
  isShadowMode(): boolean {
    return this.shadowMode;
  }

  /**
   * Add a listener for shadow mode events.
   * Returns a function to remove the listener.
   */
  onShadowEvent(listener: ShadowModeListener): () => void {
    this.shadowListeners.add(listener);
    return () => this.shadowListeners.delete(listener);
  }

  /**
   * Get shadow mode statistics.
   */
  getShadowStats(): ShadowModeStats {
    return {
      ...this.shadowStats,
      denialsByMethod: new Map(this.shadowStats.denialsByMethod),
      denialsByPeer: new Map(this.shadowStats.denialsByPeer),
      recentEvents: [...this.shadowStats.recentEvents]
    };
  }

  /**
   * Reset shadow mode statistics.
   */
  resetShadowStats(): void {
    this.shadowStats = {
      totalEvents: 0,
      totalDenials: 0,
      totalGrants: 0,
      denialsByMethod: new Map(),
      denialsByPeer: new Map(),
      recentEvents: [],
      startedAt: Date.now()
    };
    this.log('Shadow mode stats reset');
  }

  /**
   * Get a formatted summary of shadow mode activity.
   */
  getShadowSummary(): string {
    const stats = this.shadowStats;
    const duration = Date.now() - stats.startedAt;
    const durationMinutes = Math.round(duration / 60000);

    const lines = [
      `=== Shadow Mode Summary (${durationMinutes} min) ===`,
      `Total events: ${stats.totalEvents}`,
      `Grants: ${stats.totalGrants} | Denials: ${stats.totalDenials}`,
    ];

    if (stats.denialsByMethod.size > 0) {
      lines.push('', 'Denials by method:');
      stats.denialsByMethod.forEach((count, method) => {
        lines.push(`  ${method}: ${count}`);
      });
    }

    if (stats.denialsByPeer.size > 0) {
      lines.push('', 'Denials by peer:');
      stats.denialsByPeer.forEach((count, peer) => {
        lines.push(`  ${peer.substring(0, 8)}...: ${count}`);
      });
    }

    return lines.join('\n');
  }

  /**
   * Emit a shadow mode event and update stats.
   */
  private emitShadowEvent(event: ShadowModeEvent): void {
    // Update stats
    this.shadowStats.totalEvents++;

    if (event.type === 'access_denied') {
      this.shadowStats.totalDenials++;

      const methodKey = `${event.planName}.${event.methodName}`;
      this.shadowStats.denialsByMethod.set(
        methodKey,
        (this.shadowStats.denialsByMethod.get(methodKey) ?? 0) + 1
      );

      this.shadowStats.denialsByPeer.set(
        event.peer,
        (this.shadowStats.denialsByPeer.get(event.peer) ?? 0) + 1
      );
    } else {
      this.shadowStats.totalGrants++;
    }

    // Add to recent events (keep bounded)
    this.shadowStats.recentEvents.push(event);
    if (this.shadowStats.recentEvents.length > this.maxRecentEvents) {
      this.shadowStats.recentEvents.shift();
    }

    // Notify listeners
    this.shadowListeners.forEach(listener => {
      try {
        listener(event);
      } catch (err) {
        console.error('[GatedRegistry] Shadow listener error:', err);
      }
    });
  }

  /**
   * Get statistics about gates.
   */
  getStats(): {
    totalGates: number;
    gatesByPlan: Map<string, number>;
  } {
    const gatesByPlan = new Map<string, number>();
    let totalGates = 0;

    this.gates.forEach((methods, planName) => {
      gatesByPlan.set(planName, methods.size);
      totalGates += methods.size;
    });

    return { totalGates, gatesByPlan };
  }

  /**
   * List all gated methods for a plan.
   */
  listGatedMethods(planName: string): string[] {
    const planGates = this.gates.get(planName);
    return planGates ? Array.from(planGates.keys()) : [];
  }

  /**
   * Create a gated proxy for type-safe invocation.
   * The proxy requires a peer for gated methods.
   */
  gatedProxy<T extends object>(planName: string, peer: SHA256IdHash<Person>): T {
    const gatedRegistry = this;

    return new Proxy({} as T, {
      get(_target, methodName: string) {
        return async (...args: any[]) => {
          const result = await gatedRegistry.execute(planName, methodName, args, peer);
          return result.product;
        };
      }
    }) as T;
  }

  // === Pass-through methods to underlying registry ===

  /**
   * Register a Plan (delegates to underlying registry).
   */
  register(name: string, plan: any, metadata?: any): void {
    this.registry.register(name, plan, metadata);
  }

  /**
   * Register a Plan and automatically detect @gated decorated methods.
   *
   * This scans the plan for methods decorated with @gated and automatically
   * adds gates for them. Use this instead of register() + addGate() when
   * using decorator-based gate configuration.
   *
   * @param name Plan name
   * @param plan Plan instance with @gated decorated methods
   * @param metadata Optional metadata
   * @returns Number of gates automatically added
   *
   * @example
   * ```typescript
   * class ChatPlan {
   *   @gated({ context: 'chat', requiredTrustLevel: 'trusted' })
   *   async sendMessage(msg: Message): Promise<void> { ... }
   * }
   *
   * const gatesAdded = gatedRegistry.registerGated('chat', new ChatPlan());
   * // gatesAdded = 1
   * ```
   */
  registerGated(name: string, plan: any, metadata?: any): number {
    // Register with underlying registry
    this.registry.register(name, plan, metadata);

    // Detect and add gates for decorated methods
    const gatedMethods = getGatedMethods(plan);
    let gatesAdded = 0;

    gatedMethods.forEach((config: GateConfig, methodName: string) => {
      this.addGate(name, methodName, toMethodGate(config));
      gatesAdded++;
    });

    if (gatesAdded > 0) {
      this.log(`Registered plan '${name}' with ${gatesAdded} gated method(s)`);
    }

    return gatesAdded;
  }

  /**
   * Unregister a Plan (delegates to underlying registry).
   * Also removes all gates for the plan.
   */
  unregister(name: string): boolean {
    this.gates.delete(name);
    return this.registry.unregister(name);
  }

  /**
   * Get Plan (delegates to underlying registry).
   */
  getPlan<T extends object = object>(name: string): T | undefined {
    return this.registry.getPlan(name) as T | undefined;
  }

  /**
   * Check if Plan exists (delegates to underlying registry).
   */
  hasPlan(name: string): boolean {
    return this.registry.hasPlan(name);
  }

  /**
   * List plans (delegates to underlying registry).
   */
  listPlans(): string[] {
    return this.registry.listPlans();
  }

  private log(message: string): void {
    if (this.debug) {
      console.log(`[GatedRegistry] ${message}`);
    }
  }
}

/**
 * Create an AccessChecker from CertificateIndex.
 * This adapts CertificateIndex to the AccessChecker interface.
 */
export function createAccessCheckerFromIndex(
  getCertIndex: () => { hasTrustLevel: AccessChecker['hasTrustLevel'] }
): AccessChecker {
  return {
    async hasTrustLevel(peer, context, requiredLevel) {
      const index = getCertIndex();
      return index.hasTrustLevel(peer, context, requiredLevel);
    }
  };
}
