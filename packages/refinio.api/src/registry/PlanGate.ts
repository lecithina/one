/**
 * PlanGate - Decorator-based access control for plan methods
 *
 * Provides @gated decorator to declaratively mark plan methods
 * as requiring certificate-based access control.
 *
 * @example
 * ```typescript
 * class ChatPlan {
 *   @gated({ context: 'chat', requiredTrustLevel: 'trusted' })
 *   async sendMessage(params: SendMessageParams): Promise<void> {
 *     // Only executes if peer has valid cert with write permission in chat context
 *   }
 *
 *   @gated({
 *     context: 'chat',
 *     requiredTrustLevel: 'me',
 *     resolveSubject: (params) => params.targetUserId
 *   })
 *   async banUser(params: BanUserParams): Promise<void> {
 *     // Subject resolved from params, not the calling peer
 *   }
 * }
 *
 * // Register with automatic gate detection
 * gatedRegistry.registerGated('chat', new ChatPlan());
 * ```
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { TrustLevel, MethodGate } from './GatedRegistry.js';

/**
 * Gate configuration for @gated decorator
 */
export interface GateConfig {
  /** Context required (e.g., 'chat', 'health', '*') */
  context: string;

  /** Minimum trust level required (e.g., 'trusted', 'low') */
  requiredTrustLevel: TrustLevel;

  /**
   * Optional function to resolve the subject from method params.
   * If not provided, the peer passed to execute() is used as subject.
   */
  resolveSubject?: (params: any) => SHA256IdHash<Person>;

  /**
   * Optional custom validation function.
   * Called after certificate check, can add additional constraints.
   */
  customCheck?: (params: any, peer: SHA256IdHash<Person>) => Promise<boolean>;

  /**
   * Optional description for documentation/debugging
   */
  description?: string;
}

/**
 * Storage for gate metadata on class prototypes
 */
interface GateMetadataMap {
  [methodName: string]: GateConfig;
}

/**
 * WeakMap to store gate metadata per prototype
 * This avoids polluting the prototype chain and doesn't require reflect-metadata
 */
const gateMetadataStore = new WeakMap<object, GateMetadataMap>();

/**
 * @gated decorator - marks a method as requiring access control
 *
 * @param config Gate configuration specifying required context and permission
 * @returns Method decorator
 *
 * @example
 * ```typescript
 * class MyPlan {
 *   @gated({ context: 'data', requiredTrustLevel: 'low' })
 *   async getData(): Promise<Data> { ... }
 *
 *   @gated({ context: 'data', requiredTrustLevel: 'trusted' })
 *   async setData(data: Data): Promise<void> { ... }
 * }
 * ```
 */
export function gated(config: GateConfig): MethodDecorator {
  return function (
    target: object,
    propertyKey: string | symbol,
    _descriptor: PropertyDescriptor
  ): void {
    const methodName = String(propertyKey);

    // Get or create metadata map for this prototype
    let metadata = gateMetadataStore.get(target);
    if (!metadata) {
      metadata = {};
      gateMetadataStore.set(target, metadata);
    }

    // Store gate config for this method
    metadata[methodName] = config;
  };
}

/**
 * Get all gated methods from a plan instance
 *
 * @param plan Plan instance to inspect
 * @returns Map of method name to gate configuration
 */
export function getGatedMethods(plan: object): Map<string, GateConfig> {
  const result = new Map<string, GateConfig>();
  const proto = Object.getPrototypeOf(plan);

  // Check for decorator metadata
  const metadata = gateMetadataStore.get(proto);
  if (metadata) {
    for (const [methodName, config] of Object.entries(metadata)) {
      result.set(methodName, config);
    }
  }

  return result;
}

/**
 * Check if a method is gated
 *
 * @param plan Plan instance
 * @param methodName Method name to check
 * @returns true if method has @gated decorator
 */
export function isMethodGated(plan: object, methodName: string): boolean {
  const proto = Object.getPrototypeOf(plan);
  const metadata = gateMetadataStore.get(proto);
  return metadata !== undefined && methodName in metadata;
}

/**
 * Get gate configuration for a specific method
 *
 * @param plan Plan instance
 * @param methodName Method name
 * @returns Gate configuration or undefined if not gated
 */
export function getMethodGate(plan: object, methodName: string): GateConfig | undefined {
  const proto = Object.getPrototypeOf(plan);
  const metadata = gateMetadataStore.get(proto);
  return metadata?.[methodName];
}

/**
 * Convert GateConfig to MethodGate for GatedRegistry
 *
 * @param config Decorator gate config
 * @returns MethodGate for GatedRegistry.addGate()
 */
export function toMethodGate(config: GateConfig): MethodGate {
  return {
    context: config.context,
    requiredTrustLevel: config.requiredTrustLevel,
    customCheck: config.customCheck
  };
}
