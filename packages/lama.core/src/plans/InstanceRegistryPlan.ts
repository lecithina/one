/**
 * InstanceRegistryPlan - Unified view of instances (IoM and IoP)
 *
 * Orchestrates existing plans to provide a unified InstanceEntry view:
 * - ConnectionPlan: Instance discovery and connection status
 * - ConnectionsModel: Real-time connection state
 * - TrustPlan: Trust levels for each instance
 * - LeuteModel: Person/identity information
 *
 * Provides:
 * - IoM (Internet of Me): User's own devices (trustLevel === 'me')
 * - IoP (Internet of People): Contact devices grouped by person
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person, Instance } from '@refinio/one.core-exp/lib/recipes.js';
import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';
import type ConnectionsModel from '@refinio/one.models-exp/lib/models/ConnectionsModel.js';
import type { ConnectionPlan } from '@refinio/connection.core/plans/ConnectionPlan.js';
import type { TrustPlan } from '@refinio/trust.core/plans/TrustPlan.js';
import type { TrustLevel } from '@refinio/trust.core/types/trust-types.js';

/**
 * Unified instance entry for UI display
 */
export interface InstanceEntry {
  instanceId: SHA256IdHash<Instance>;
  personId: SHA256IdHash<Person>;
  name: string;
  platform: 'ios' | 'cube' | 'browser' | 'headless' | 'html' | 'unknown';
  trustLevel: TrustLevel;
  status: 'online' | 'offline' | 'syncing';
  lastSeen: number;
  capabilities: string[];
  isLocal: boolean;
}

/**
 * Request/Response types for RPC-style communication
 */
export interface GetMyInstancesRequest {}

export interface GetMyInstancesResponse {
  instances: InstanceEntry[];
}

export interface GetContactInstancesRequest {}

export interface GetContactInstancesResponse {
  /** Map of personId -> instances for that person */
  instancesByPerson: Record<string, InstanceEntry[]>;
}

export interface GetLocalInstanceRequest {}

export interface GetLocalInstanceResponse {
  instance: InstanceEntry | null;
}

export interface GetAllInstancesRequest {}

export interface GetAllInstancesResponse {
  instances: InstanceEntry[];
}

/**
 * InstanceRegistryPlan - Orchestrates instance information from multiple sources
 */
export class InstanceRegistryPlan {
  private localDisplayName?: string;

  constructor(
    private connectionPlan: ConnectionPlan,
    private connectionsModel: ConnectionsModel,
    private trustPlan: TrustPlan,
    private leuteModel: LeuteModel,
    private localInstanceId?: SHA256IdHash<Instance>,
    private localPlatform?: InstanceEntry['platform'],
    private suppliedPlanTypes?: string[],
    localName?: string
  ) {
    this.localDisplayName = localName;
  }

  /**
   * Update the local instance display name at runtime
   */
  setLocalName(name: string): void {
    this.localDisplayName = name;
  }

  /**
   * Get user's own instances (IoM - Internet of Me)
   * These are instances where trustLevel === 'me'
   */
  async getMyInstances(_request: GetMyInstancesRequest = {}): Promise<GetMyInstancesResponse> {
    const allInstances = await this.getAllInstancesInternal();
    const myInstances = allInstances.filter(inst => inst.trustLevel === 'me');
    return { instances: myInstances };
  }

  /**
   * Get contact instances grouped by person (IoP - Internet of People)
   * These are instances where personId !== ownerId
   */
  async getContactInstances(_request: GetContactInstancesRequest = {}): Promise<GetContactInstancesResponse> {
    const allInstances = await this.getAllInstancesInternal();
    const ownerId = await this.getOwnerId();

    // Filter to contact instances (not self)
    const contactInstances = allInstances.filter(
      inst => inst.trustLevel !== 'me' && inst.personId !== ownerId
    );

    // Group by personId
    const instancesByPerson: Record<string, InstanceEntry[]> = {};
    for (const inst of contactInstances) {
      const personKey = inst.personId as string;
      if (!instancesByPerson[personKey]) {
        instancesByPerson[personKey] = [];
      }
      instancesByPerson[personKey].push(inst);
    }

    return { instancesByPerson };
  }

  /**
   * Get the local instance (this device)
   */
  async getLocalInstance(_request: GetLocalInstanceRequest = {}): Promise<GetLocalInstanceResponse> {
    const allInstances = await this.getAllInstancesInternal();
    const localInstance = allInstances.find(inst => inst.isLocal) || null;
    return { instance: localInstance };
  }

  /**
   * Get all instances (both IoM and IoP)
   */
  async getAllInstances(_request: GetAllInstancesRequest = {}): Promise<GetAllInstancesResponse> {
    const instances = await this.getAllInstancesInternal();
    return { instances };
  }

  /**
   * Internal method to build unified instance list
   */
  private async getAllInstancesInternal(): Promise<InstanceEntry[]> {
    const instances: InstanceEntry[] = [];
    const ownerId = await this.getOwnerId();

    // Get connection info from ConnectionsModel
    const connectionInfos = this.connectionsModel.connectionsInfo();

    // Get connection status from ConnectionPlan
    const statusResponse = await this.connectionPlan.getConnectionStatus({});

    // Build a map of connection status by ID for quick lookup
    const statusMap = new Map<string, { status: string; isInternetOfMe: boolean }>();
    for (const conn of statusResponse.connections) {
      statusMap.set(conn.id, { status: conn.status, isInternetOfMe: conn.isInternetOfMe });
    }

    // Process each connection into an InstanceEntry
    for (const connInfo of connectionInfos) {
      const personId = connInfo.remotePersonId as SHA256IdHash<Person>;
      const instanceId = connInfo.remoteInstanceId as SHA256IdHash<Instance>;

      // Get trust level for this person
      let trustLevel: TrustLevel = 'low';
      if (connInfo.isInternetOfMe) {
        trustLevel = 'me';
      } else {
        try {
          const trustResponse = await this.trustPlan.getTrustLevel({ personId });
          if (trustResponse.trustLevel) {
            trustLevel = trustResponse.trustLevel;
          }
        } catch (e) {
          console.warn('[InstanceRegistryPlan] Could not get trust level:', e);
        }
      }

      // Determine status from connection info
      const connStatus = statusMap.get(String(connInfo.id));
      let status: InstanceEntry['status'] = 'offline';
      if (connInfo.isConnected) {
        status = connStatus?.status === 'syncing' ? 'syncing' : 'online';
      }

      // Get person name
      let name = 'Unknown Instance';
      try {
        const someone = await this.leuteModel.getSomeone(personId);
        if (someone) {
          const profile = typeof someone.mainProfile === 'function'
            ? await someone.mainProfile()
            : someone.mainProfile;
          if (profile) {
            const personName = (profile as any).personDescriptions?.find(
              (d: any) => d.$type$ === 'PersonName'
            ) as any;
            if (personName?.name) {
              name = personName.name;
            }
          }
        }
      } catch (e) {
        // Ignore - use default name
      }

      // Detect platform from instance metadata (if available)
      // For now, default to 'unknown' - platform info could come from instance metadata
      const platform: InstanceEntry['platform'] = 'unknown';

      // Derive capabilities from supplied plans
      const capabilities = this.suppliedPlanTypes || [];

      instances.push({
        instanceId,
        personId,
        name,
        platform,
        trustLevel,
        status,
        lastSeen: Date.now(), // ConnectionsModel doesn't track lastSeen yet
        capabilities,
        isLocal: false
      });
    }

    // Add local instance if configured
    if (this.localInstanceId && ownerId) {
      // Use configured display name, or fallback to auto-generated name
      let localName = this.localDisplayName;
      if (!localName) {
        localName = 'This Device';
        try {
          const me = await this.leuteModel.me();
          const profile = await me.mainProfile();
          if (profile) {
            const personName = profile.personDescriptions?.find(
              (d: any) => d.$type$ === 'PersonName'
            ) as any;
            if (personName?.name) {
              localName = `${personName.name}'s Device`;
            }
          }
        } catch (e) {
          // Ignore - use default name
        }
      }

      instances.push({
        instanceId: this.localInstanceId,
        personId: ownerId,
        name: localName,
        platform: this.localPlatform || 'unknown',
        trustLevel: 'me',
        status: 'online', // Local instance is always online
        lastSeen: Date.now(),
        capabilities: this.suppliedPlanTypes || [],
        isLocal: true
      });
    }

    return instances;
  }

  /**
   * Get the owner's person ID
   */
  private async getOwnerId(): Promise<SHA256IdHash<Person> | undefined> {
    try {
      const identity = await this.leuteModel.myMainIdentity();
      return identity as SHA256IdHash<Person>;
    } catch (e) {
      console.warn('[InstanceRegistryPlan] Could not get owner ID:', e);
      return undefined;
    }
  }
}
