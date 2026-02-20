// packages/lama.core/modules/TrustModule.ts
import type { Module } from '@refinio/api';
import { planRegistry } from '@refinio/api/registry';
import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';
import type { Instance } from '@refinio/one.core-exp/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { StoryFactory } from '@refinio/api/plan-system';
import { getInstanceIdHash } from '@refinio/one.core-exp/lib/instance.js';
import { getCurrentVersionHash } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { TrustModel } from '@refinio/trust.core/models/TrustModel.js';
import { TrustPlan } from '@refinio/trust.core/plans/TrustPlan.js';

/**
 * TrustModule - Trust and identity management
 *
 * Provides:
 * - TrustModel (identity subscriptions)
 * - TrustPlan (trust management operations)
 *
 * When StoryFactory is available, trust changes create Story/Assembly records
 * for audit trail via the Assembly architecture.
 *
 * Implementation extracted from Model.ts (lines 432-435):
 * - TrustModel expects: (leuteModel, trustedKeysManager?)
 * - TrustPlan wraps TrustModel for RPC-style operations
 */
export class TrustModule implements Module {
  readonly name = 'TrustModule';

  static demands = [
    { targetType: 'LeuteModel', required: true },
    { targetType: 'StoryFactory', required: false }  // Optional: enables Assembly tracking
  ];

  static supplies = [
    { targetType: 'TrustModel' },
    { targetType: 'TrustPlan' }
  ];

  private deps: {
    leuteModel?: LeuteModel;
    storyFactory?: StoryFactory;
  } = {};

  // Trust components
  public trustModel!: TrustModel;
  public trustPlan!: TrustPlan;

  async init(): Promise<void> {
    if (!this.hasRequiredDeps()) {
      throw new Error('TrustModule missing required dependencies');
    }

    // Initialize TrustModel and TrustPlan for trust level tracking and chain of trust
    // TrustModel expects: (leuteModel, trustedKeysManager?)
    this.trustModel = new TrustModel(this.deps.leuteModel!, undefined);
    this.trustPlan = new TrustPlan(this.trustModel);

    // Wire StoryFactory for Assembly tracking (if available)
    if (this.deps.storyFactory) {
      try {
        const instanceIdHash = getInstanceIdHash();
        if (instanceIdHash) {
          const instanceVersion = await getCurrentVersionHash(instanceIdHash as SHA256IdHash<Instance>);
          if (instanceVersion) {
            await this.trustModel.setStoryFactory(this.deps.storyFactory, instanceVersion);
            console.log('[TrustModule] StoryFactory wired for Assembly tracking');
          } else {
            console.warn('[TrustModule] No instance version - StoryFactory not wired');
          }
        } else {
          console.warn('[TrustModule] No instance ID - StoryFactory not wired');
        }
      } catch (error) {
        console.error('[TrustModule] Failed to wire StoryFactory:', error);
        // Don't throw - trust operations still work without Assembly tracking
      }
    }

    console.log('[TrustModule] Initialized');
  }

  async shutdown(): Promise<void> {
    // TrustPlan doesn't have shutdown, TrustModel may
    await this.trustModel?.shutdown?.();

    console.log('[TrustModule] Shutdown complete');
  }

  setDependency(targetType: string, instance: any): void {
    const key = targetType.charAt(0).toLowerCase() + targetType.slice(1);
    this.deps[key as keyof typeof this.deps] = instance;
  }

  emitSupplies(registry: any): void {
    registry.supply('TrustModel', this.trustModel);
    registry.supply('TrustPlan', this.trustPlan);

    // Self-register plans with PlanRegistry
    planRegistry.register('trust', this.trustPlan, { description: 'Trust management and verification', version: '1.0.0' });
  }

  private hasRequiredDeps(): boolean {
    return !!this.deps.leuteModel;
  }
}
