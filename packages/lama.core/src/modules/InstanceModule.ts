// packages/lama.core/modules/InstanceModule.ts
import type { Module } from '@refinio/api';
import { planRegistry } from '@refinio/api/registry';
import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';
import type ConnectionsModel from '@refinio/one.models-exp/lib/models/ConnectionsModel.js';
import type { ConnectionPlan } from '@refinio/connection.core/plans/ConnectionPlan.js';
import type { TrustPlan } from '@refinio/trust.core/plans/TrustPlan.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Instance } from '@refinio/one.core-exp/lib/recipes.js';
import { InstanceRegistryPlan, type InstanceEntry } from '../plans/InstanceRegistryPlan.js';

/**
 * InstanceModule - Instance Management (IoM/IoP)
 *
 * Provides unified view of all instances:
 * - IoM (Internet of Me): User's own devices
 * - IoP (Internet of People): Contact devices
 *
 * Orchestrates:
 * - ConnectionPlan for instance discovery
 * - ConnectionsModel for connection status
 * - TrustPlan for trust levels
 * - LeuteModel for person information
 */
export class InstanceModule implements Module {
  readonly name = 'InstanceModule';

  static demands = [
    { targetType: 'ConnectionPlan', required: true },
    { targetType: 'ConnectionsModel', required: true },
    { targetType: 'TrustPlan', required: true },
    { targetType: 'LeuteModel', required: true }
  ];

  static supplies = [
    { targetType: 'InstanceRegistryPlan' }
  ];

  private deps: {
    connectionPlan?: ConnectionPlan;
    connectionsModel?: ConnectionsModel;
    trustPlan?: TrustPlan;
    leuteModel?: LeuteModel;
  } = {};

  // Local instance configuration (set by platform before init)
  private localInstanceId?: SHA256IdHash<Instance>;
  private localPlatform?: InstanceEntry['platform'];
  private suppliedPlanTypes?: string[];
  private localName?: string;

  // Instance registry plan
  public instanceRegistryPlan!: InstanceRegistryPlan;

  /**
   * Configure local instance information
   * Must be called BEFORE init() by the platform
   */
  setLocalInstance(
    instanceId: SHA256IdHash<Instance>,
    platform: InstanceEntry['platform'],
    suppliedPlanTypes?: string[],
    displayName?: string
  ): void {
    this.localInstanceId = instanceId;
    this.localPlatform = platform;
    this.suppliedPlanTypes = suppliedPlanTypes;
    this.localName = displayName;
  }

  /**
   * Update the local instance display name at runtime
   */
  updateLocalName(name: string): void {
    this.localName = name;
    if (this.instanceRegistryPlan) {
      this.instanceRegistryPlan.setLocalName(name);
    }
  }

  async init(): Promise<void> {
    if (!this.hasRequiredDeps()) {
      throw new Error('InstanceModule missing required dependencies');
    }

    // Create InstanceRegistryPlan with injected dependencies
    this.instanceRegistryPlan = new InstanceRegistryPlan(
      this.deps.connectionPlan!,
      this.deps.connectionsModel!,
      this.deps.trustPlan!,
      this.deps.leuteModel!,
      this.localInstanceId,
      this.localPlatform,
      this.suppliedPlanTypes,
      this.localName
    );

    console.log('[InstanceModule] Initialized');
  }

  async shutdown(): Promise<void> {
    // InstanceRegistryPlan doesn't have resources to clean up
    console.log('[InstanceModule] Shutdown complete');
  }

  setDependency(targetType: string, instance: any): void {
    const key = targetType.charAt(0).toLowerCase() + targetType.slice(1);
    this.deps[key as keyof typeof this.deps] = instance;
  }

  emitSupplies(registry: any): void {
    registry.supply('InstanceRegistryPlan', this.instanceRegistryPlan);

    // Self-register plans with PlanRegistry
    planRegistry.register('instance', this.instanceRegistryPlan, { description: 'Instance management (IoM/IoP)', version: '1.0.0' });
  }

  private hasRequiredDeps(): boolean {
    return !!(
      this.deps.connectionPlan &&
      this.deps.connectionsModel &&
      this.deps.trustPlan &&
      this.deps.leuteModel
    );
  }
}
