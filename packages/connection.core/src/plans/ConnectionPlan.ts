/**
 * Connection Plan (Pure Business Logic)
 *
 * Transport-agnostic plan for connection, pairing, and instance management operations.
 * Handles both device pairing (IoM) and partner pairing (IoP).
 * Delegates to one.models ConnectionsModel and ChannelManager.
 * Platform-specific operations (fs, storage) are injected.
 *
 * Can be used from both Electron IPC and Web Worker contexts.
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { Invitation } from '@refinio/one.models-exp/lib/misc/ConnectionEstablishment/PairingManager.js';
import type ConnectionsModel from '@refinio/one.models-exp/lib/models/ConnectionsModel.js';
import type { ConnectionInfo as OneConnectionInfo } from '@refinio/one.models-exp/lib/misc/ConnectionEstablishment/LeuteConnectionsModule.js';
import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';
import type { StoryFactory } from '@refinio/api/plan-system';
import ProfileModel from '@refinio/one.models-exp/lib/models/Leute/ProfileModel.js';
import { createAccess } from '@refinio/one.core-exp/lib/access.js';
import { SET_ACCESS_MODE } from '@refinio/one.core-exp/lib/storage-base-common.js';
import { getObject } from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import { handlePairingCompletion } from '../connections/PairingPlan.js';

/**
 * TopicGroupManager interface - defines the contract for mesh propagation.
 * Defined inline to avoid circular dependency with @refinio/chat.core.
 */
export interface TopicGroupManager {
  getGroupsContainingPerson?(personId: any): Promise<any[]>;
  shareGroupToParticipant?(groupId: any, personId: any): Promise<void>;
}

/**
 * Platform-specific QuicVC transport provider.
 * Platforms inject this to enable actual QuicVC connections.
 */
export interface QuicVCProvider {
  /** Connect to a device using its credential */
  connect(deviceId: string, address: string, port: number, credential: { id: string; credentialSubject: { id: string; publicKeyHex: string } }): Promise<void>;
  /** Send data over an established connection */
  sendData(deviceId: string, data: Uint8Array): Promise<void>;
  /** Check if connected to a device */
  isConnected(deviceId: string): boolean;
  /** Get all active connections */
  getConnections(): Array<{ deviceId: string; address: string; port: number; state: string }>;
  /** Disconnect from a device */
  disconnect(deviceId: string): void;
  /** Get received messages (drains buffer) */
  getMessages(): Array<{ deviceId: string; type: string; payload: string; timestamp: number }>;
}

/**
 * Platform-specific trust provider for public-key-based trust.
 * Platforms inject this to enable trust checking by public key.
 */
export interface TrustProvider {
  /** Check if a public key is trusted */
  isPublicKeyTrusted(publicKey: string): Promise<boolean>;
  /** Set trust for a public key */
  setTrustForPublicKey(publicKey: string, displayName: string, status: 'trusted' | 'pending' | 'untrusted' | 'revoked', trustLevel?: string): Promise<void>;
}

import type {
  DiscoveredDevice,
  QuicVCConnectionInfo,
  ConnectToDeviceRequest,
  ConnectToDeviceResponse,
  SendQuicVCDataRequest,
  SendQuicVCDataResponse,
  GetQuicVCConnectionsRequest,
  GetQuicVCConnectionsResponse,
  DisconnectDeviceRequest,
  DisconnectDeviceResponse,
  StartDiscoveryRequest,
  StartDiscoveryResponse,
  StopDiscoveryRequest,
  StopDiscoveryResponse,
  GetDiscoveredDevicesRequest,
  GetDiscoveredDevicesResponse
} from '../types/quicvc-types.js';
import { DiscoveryPlan, type DiscoveryPlanConfig } from './DiscoveryPlan.js';
import { TrustPlan, type TrustPlanDependencies } from './TrustPlan.js';

/**
 * Interface matching trust.core's TrustPlan for optional integration
 * This avoids a hard build-time dependency on @refinio/trust.core
 */
interface TrustCorePlan {
  setTrustLevel(request: {
    personId: SHA256IdHash<Person>;
    trustLevel: 'me' | 'trusted' | 'low' | 'unknown' | 'ignore';
    establishedBy?: SHA256IdHash<Person>;
    reason?: string;
  }): Promise<{ success: boolean; error?: string }>;

  getTrustLevel(request: {
    personId: SHA256IdHash<Person>;
  }): Promise<{ trustLevel?: 'me' | 'trusted' | 'low' | 'unknown' | 'ignore'; error?: string }>;
}

/**
 * ONE.core instance interface
 * Defines the subset of ONE.core that ConnectionPlan uses
 */
export interface NodeOneCoreInstance {
  initialized: boolean;
  ownerId?: SHA256IdHash<Person>;
  getInfo(): {
    ownerId?: SHA256IdHash<Person>;
    initialized: boolean;
  };
  connectionsModel: ConnectionsModel;
  leuteModel: LeuteModel; // Required for IoM detection
  topicModel?: any; // Required for P2P channel access
  channelManager?: any; // Required for channel access granting
}

/**
 * Platform-specific storage provider interface
 * Injected to get storage information from platform (fs, IndexedDB, etc.)
 */
export interface StorageProvider {
  getNodeStorage(): Promise<StorageInfo>;
}

/**
 * Simplified connection info for status reporting
 */
export interface ConnectionStatus {
  id: string;
  status: string;
  isInternetOfMe: boolean; // True if connection is to user's own device (IoM)
}

// Request/Response interfaces
export interface GetInstancesRequest {}

export interface GetInstancesResponse {
  instances: Instance[];
}

export interface Instance {
  id: string;
  name: string;
  type: string;
  role: string;
  status: string;
  endpoint: string;
  storage: StorageInfo;
  lastSync: string | null;
  replication: ReplicationInfo;
}

export interface StorageInfo {
  used: number;
  total: number;
  percentage: number;
}

export interface ReplicationInfo {
  inProgress: boolean;
  lastCompleted: string | null;
  queueSize: number;
  failedItems: number;
  errors: Error[];
}

export interface CreatePairingInvitationRequest {
  mode?: 'IoM' | 'IoP'; // IoM = device pairing, IoP = partner pairing (default)
  webUrl?: string; // Base URL for invitation web app (overrides constructor value)
}

export interface CreatePairingInvitationResponse {
  success: boolean;
  invitation?: {
    url: string;
    token: string;
    mode: 'IoM' | 'IoP';
  };
  error?: string;
}

export interface AcceptPairingInvitationRequest {
  invitationUrl: string;
  /**
   * If true, skip local key comparison check.
   * Use this when the user explicitly confirms they want to pair
   * despite a key mismatch (e.g., the remote device regenerated keys).
   *
   * WARNING: Setting this to true bypasses an important security check.
   * Only use when the user has been warned about the key change.
   */
  skipLocalKeyCompare?: boolean;
}

export interface AcceptPairingInvitationResponse {
  success: boolean;
  message?: string;
  error?: string;
  /**
   * If true, the error was due to a key mismatch with a previously known peer.
   * The user can retry with skipLocalKeyCompare: true to override.
   */
  isKeyMismatch?: boolean;
}

export interface GetConnectionStatusRequest {}

export interface GetConnectionStatusResponse {
  connections: ConnectionStatus[];
  syncing: boolean;
}

export interface GetIoMConnectionsRequest {}

export interface GetIoMConnectionsResponse {
  iomConnections: ConnectionStatus[];
}

/**
 * ConnectionPlan - Pure business logic for connection, pairing, and instance management
 *
 * Dependencies are injected via constructor to support both platforms:
 * - nodeOneCore: Platform-specific ONE.core instance
 * - storageProvider: Platform-specific storage info provider (optional)
 * - webUrl: Base URL for invitation web app (e.g., http://localhost:5173 for dev, https://lama.one for prod)
 * - discoveryConfig: Configuration for QuicVC device discovery (optional)
 */
/**
 * Platform callbacks for pairing events
 */
export interface PairingEventCallbacks {
  onContactCreated?: (contact: ContactCreatedEvent) => void | Promise<void>;
  onTopicCreated?: (topic: TopicCreatedEvent) => void | Promise<void>;
  onPairingComplete?: (details: PairingCompleteEvent) => void | Promise<void>;
  /**
   * Called when a key mismatch is detected during connection.
   * The remote peer's key has changed since the last connection.
   * Return true to proceed (trust the new key), false to abort.
   *
   * @param remotePersonId - ID of the remote person (may be 'unknown' if not yet identified)
   * @param message - Human-readable explanation of the situation
   * @returns Promise<boolean> - true to proceed, false to abort
   */
  onKeyMismatch?: (remotePersonId: string, message: string) => Promise<boolean>;
}

export interface ContactCreatedEvent {
  personId: SHA256IdHash<Person>;
  someoneId: string;
  displayName: string;
}

export interface TopicCreatedEvent {
  channelId: string;
  type: 'IoM' | 'IoP' | 'p2p' | 'group';
  participants: SHA256IdHash<Person>[];
}

export interface PairingCompleteEvent {
  localPersonId: SHA256IdHash<Person>;
  remotePersonId: SHA256IdHash<Person>;
  initiatedLocally: boolean;
  type: 'IoM' | 'IoP' | 'p2p' | 'group';
}

export class ConnectionPlan {
  // Stable Plan ID for Story/Assembly tracking
  static get planId(): SHA256IdHash<any> {
    // TODO: Generate proper Plan ID hash
    return 'plan-connection-core-v1' as SHA256IdHash<any>;
  }

  private nodeOneCore: NodeOneCoreInstance;
  private storageProvider?: StorageProvider;
  private webUrl?: string;
  private discoveryPlan?: DiscoveryPlan;
  private trustPlan?: TrustPlan;
  private trustCorePlan?: TrustCorePlan; // trust.core's TrustPlan for trust levels
  private pairingCallbacks?: PairingEventCallbacks;
  private storyFactory?: StoryFactory;
  private topicGroupManager?: TopicGroupManager; // For mesh propagation
  private paranoiaLevel: 0 | 1 = 0; // 0 = implied trust, 1 = manual confirmation

  // QuicVC connection tracking
  private quicvcConnections: Map<string, QuicVCConnectionInfo> = new Map();
  private quicvcProvider?: QuicVCProvider;
  private trustProvider?: TrustProvider;
  private discoveredDevices: Map<string, DiscoveredDevice> = new Map();

  // External discovery service delegate (from ConnectionModule's DiscoveryService)
  private discoveryServiceDelegate?: {
    start(): void;
    stop(): void;
    isRunning(): boolean;
  };

  // Pairing handler registration tracking
  private pairingHandlerRegistered: boolean = false;
  private protocolStartHandlerRegistered: boolean = false;
  private channelListenerRegistered: boolean = false;

  // Track pending access grants (personId -> true when granted)
  private pendingAccessGrants: Map<string, boolean> = new Map();

  // Track connected peers for channel access granting
  private connectedPeers: Set<SHA256IdHash<Person>> = new Set();

  constructor(
    nodeOneCore: NodeOneCoreInstance,
    storageProvider?: StorageProvider,
    webUrl?: string,
    discoveryConfig?: DiscoveryPlanConfig,
    trustDeps?: TrustPlanDependencies,
    pairingCallbacks?: PairingEventCallbacks,
    trustCorePlan?: TrustCorePlan,
    storyFactory?: StoryFactory,
    quicvcProvider?: QuicVCProvider,
    trustProvider?: TrustProvider
  ) {
    this.nodeOneCore = nodeOneCore;
    this.storageProvider = storageProvider;
    this.webUrl = webUrl;
    this.pairingCallbacks = pairingCallbacks;
    this.trustCorePlan = trustCorePlan;
    this.storyFactory = storyFactory;
    this.quicvcProvider = quicvcProvider;
    this.trustProvider = trustProvider;

    // Initialize discovery plan if config provided
    if (discoveryConfig) {
      this.discoveryPlan = new DiscoveryPlan(discoveryConfig);

      // Listen for discovered devices
      this.discoveryPlan.onDeviceDiscovered((device) => {
        console.log('[ConnectionPlan] Device discovered:', {
          deviceId: device.deviceId,
          method: device.discoveryMethod,
          address: device.address
        });
      });

      this.discoveryPlan.onDeviceLost((deviceId) => {
        console.log('[ConnectionPlan] Device lost:', deviceId);
      });
    }

    // Initialize trust plan if dependencies provided
    // This automatically handles trust establishment after pairing
    if (trustDeps) {
      this.trustPlan = new TrustPlan(trustDeps);

      // Register with ConnectionsModel to automatically establish trust after pairing
      if (nodeOneCore.connectionsModel?.pairing) {
        this.trustPlan.registerWithConnectionsModel(nodeOneCore.connectionsModel);
        console.log('[ConnectionPlan] ✅ TrustPlan integrated - trust will be established automatically after pairing');
      } else {
        console.warn('[ConnectionPlan] ⚠️ ConnectionsModel not available yet - TrustPlan will be registered later');
      }
    }

    // Wire mutual trust detection: when a device is discovered and trusted, auto-connect
    if (this.discoveryPlan && this.trustProvider && this.quicvcProvider) {
      this.discoveryPlan.onDeviceDiscovered((device) => {
        void this.checkTrustAndConnect(device);
      });
    }

    // NOTE: We do NOT auto-register the pairing handler here.
    // Platform code (e.g., lama.cube's node-one-core) registers its own onPairingSuccess
    // handler that calls handlePairingCompletion directly. Auto-registering here would
    // cause duplicate handling, leading to double topic creation attempts.
    //
    // Platforms that want ConnectionPlan to handle pairing should call
    // registerPairingHandler() explicitly after construction.
  }

  /**
   * Set StoryFactory after initialization (for gradual adoption)
   */
  setStoryFactory(factory: StoryFactory): void {
    this.storyFactory = factory;
  }

  /**
   * Set TopicGroupManager for mesh propagation.
   * When a new P2P connection is established, this enables sharing pending
   * groups to the newly connected peer.
   */
  setTopicGroupManager(manager: TopicGroupManager): void {
    this.topicGroupManager = manager;
    console.log('[ConnectionPlan] ✅ TopicGroupManager set for mesh propagation');
  }

  /**
   * Set QuicVC transport provider (for platforms that initialize it after construction)
   */
  setQuicVCProvider(provider: QuicVCProvider): void {
    this.quicvcProvider = provider;
    // Wire mutual trust detection if trust provider also available
    if (this.discoveryPlan && this.trustProvider) {
      this.discoveryPlan.onDeviceDiscovered((device) => {
        void this.checkTrustAndConnect(device);
      });
    }
  }

  /**
   * Set trust provider (for platforms that initialize it after construction)
   */
  setTrustProvider(provider: TrustProvider): void {
    this.trustProvider = provider;
  }

  /**
   * Set discovery service delegate (from ConnectionModule's DiscoveryService)
   * Enables MCP startDiscovery/stopDiscovery to work via external discovery service.
   */
  setDiscoveryService(delegate: { start(): void; stop(): void }): void {
    this.discoveryServiceDelegate = {
      ...delegate,
      isRunning: () => false // Default - caller can override if needed
    };
  }

  /**
   * Report a discovered device from platform-level discovery (UDP/BTLE).
   * Stores the device and checks if it should be auto-connected based on trust.
   */
  reportDiscoveredDevice(device: DiscoveredDevice): void {
    this.discoveredDevices.set(device.deviceId, device);
    void this.checkTrustAndConnect(device);
  }

  /**
   * Set paranoia level for mesh propagation.
   * 0 = implied trust (auto-share groups to new connections)
   * 1 = manual confirmation required
   */
  setParanoiaLevel(level: 0 | 1): void {
    this.paranoiaLevel = level;
    console.log(`[ConnectionPlan] Paranoia level set to ${level}`);
  }

  /**
   * Get current instance version hash for Story/Assembly tracking
   */
  private getCurrentInstanceVersion(): string {
    // Try to get from nodeOneCore, fallback to timestamp if not available
    return (this.nodeOneCore as any).instanceVersion || `instance-${Date.now()}`;
  }

  /**
   * Wait for CommServer connection to be ready (onlineState = true)
   * @param timeoutMs - Maximum time to wait (default 10 seconds)
   * @returns true if online, false if timeout
   */
  private async waitForOnlineState(timeoutMs = 10000): Promise<boolean> {
    // Already online
    if (this.nodeOneCore.connectionsModel?.onlineState) {
      return true;
    }

    // Wait for onlineState to become true
    return new Promise<boolean>((resolve) => {
      const startTime = Date.now();
      const checkInterval = 200; // Check every 200ms

      // Set up listener for state change
      let unsubscribe: (() => void) | undefined;
      if (this.nodeOneCore.connectionsModel?.onOnlineStateChange) {
        unsubscribe = this.nodeOneCore.connectionsModel.onOnlineStateChange((state: boolean) => {
          if (state) {
            if (unsubscribe) unsubscribe();
            clearInterval(intervalId);
            resolve(true);
          }
        });
      }

      // Also poll in case we miss the event
      const intervalId = setInterval(() => {
        if (this.nodeOneCore.connectionsModel?.onlineState) {
          if (unsubscribe) unsubscribe();
          clearInterval(intervalId);
          resolve(true);
          return;
        }

        if (Date.now() - startTime >= timeoutMs) {
          if (unsubscribe) unsubscribe();
          clearInterval(intervalId);
          resolve(false);
        }
      }, checkInterval);
    });
  }

  /**
   * Register handler for pairing success events
   * Handles contact creation, topic creation, and access grants
   *
   * Can be called with explicit ConnectionsModel if nodeOneCore.connectionsModel
   * is not available at construction time (timing issues with module initialization)
   */
  public registerPairingHandler(connectionsModel?: ConnectionsModel): void {
    console.log('[ConnectionPlan] registerPairingHandler called');
    console.log('[ConnectionPlan] connectionsModel param:', !!connectionsModel);
    console.log('[ConnectionPlan] nodeOneCore.connectionsModel:', !!this.nodeOneCore.connectionsModel);

    const cm = connectionsModel || this.nodeOneCore.connectionsModel;
    console.log('[ConnectionPlan] Using connectionsModel:', !!cm);
    console.log('[ConnectionPlan] cm.pairing:', !!(cm as any)?.pairing);

    if (!cm?.pairing) {
      console.warn('[ConnectionPlan] ConnectionsModel.pairing not available - pairing handler not registered');
      return;
    }

    // Prevent duplicate registration
    if (this.pairingHandlerRegistered) {
      console.log('[ConnectionPlan] Pairing handler already registered - skipping');
      return;
    }
    this.pairingHandlerRegistered = true;

    // Register TrustPlan if not already done during construction
    // This is the "later" registration promised in the constructor when
    // connectionsModel.pairing was not available at construction time
    if (this.trustPlan) {
      this.trustPlan.registerWithConnectionsModel(cm);
    }

    // Wire key mismatch handler if provided in callbacks
    if (this.pairingCallbacks?.onKeyMismatch) {
      console.log('[ConnectionPlan] Wiring onKeyMismatch handler to PairingManager...');
      cm.pairing.onKeyMismatch = this.pairingCallbacks.onKeyMismatch;
    }

    console.log('[ConnectionPlan] Registering onPairingSuccess handler...');
    cm.pairing.onPairingSuccess(
      async (initiatedLocally, localPersonId, localInstanceId, remotePersonId, remoteInstanceId, token) => {
        console.log('[ConnectionPlan] ✅ PAIRING SUCCESS');
        console.log('[ConnectionPlan] Local:', localPersonId?.substring(0, 8));
        console.log('[ConnectionPlan] Remote:', remotePersonId?.substring(0, 8));

        try {
          await this.handlePairingSuccess({
            initiatedLocally,
            localPersonId,
            localInstanceId,
            remotePersonId,
            remoteInstanceId,
            token
          });
        } catch (error) {
          console.error('[ConnectionPlan] ❌ Pairing handler failed:', error);
        }
      }
    );

    console.log('[ConnectionPlan] ✅ Pairing handler registered');

    // CRITICAL: Also register onProtocolStart handler for access rights
    // onProtocolStart fires BEFORE CHUM sync begins - this is the right place
    // to set up access rights. Without this, CHUM finds no objects to sync.
    this.registerProtocolStartHandler(cm);
  }

  /**
   * Register handler for CHUM protocol start
   * This fires AFTER pairing completes but BEFORE CHUM sync begins.
   * Access rights MUST be set up here to allow CHUM to find and sync objects.
   */
  private registerProtocolStartHandler(connectionsModel: ConnectionsModel): void {
    if (this.protocolStartHandlerRegistered) {
      console.log('[ConnectionPlan] Protocol start handler already registered - skipping');
      return;
    }
    this.protocolStartHandlerRegistered = true;

    console.log('[ConnectionPlan] Registering onProtocolStart handler...');

    // connectionsModel.onProtocolStart fires when CHUM is about to start
    connectionsModel.onProtocolStart(
      async (initiatedLocally, localPersonId, localInstanceId, remotePersonId, remoteInstanceId, protocol) => {
        const t0 = Date.now();
        const role = initiatedLocally ? 'ACCEPTOR' : 'CREATOR';
        console.log(`[ConnectionPlan] 🔔 PROTOCOL START [${role}] t=0ms`);
        console.log(`[ConnectionPlan] Protocol: ${protocol}, Local: ${localPersonId?.substring(0, 8)}, Remote: ${remotePersonId?.substring(0, 8)}`);

        if (protocol !== 'chum') {
          console.log('[ConnectionPlan] Not CHUM protocol, skipping access setup');
          return;
        }

        try {
          // Grant access rights synchronously BEFORE CHUM sync begins
          // This ensures CHUM can find objects to sync
          const t1 = Date.now();
          await this.grantPeerAccess(remotePersonId, initiatedLocally);
          console.log(`[ConnectionPlan] ✅ Profile access granted [${role}] t=${Date.now() - t0}ms (grantPeerAccess took ${Date.now() - t1}ms)`);

          // Grant P2P channel access for existing topics
          // This is needed for reconnections where topic already exists
          const t2 = Date.now();
          await this.grantP2PChannelAccess(localPersonId, remotePersonId);
          console.log(`[ConnectionPlan] ✅ P2P channel access granted [${role}] t=${Date.now() - t0}ms (took ${Date.now() - t2}ms)`);

          // Mesh propagation - share pending groups/topics to reconnecting peers
          // This handles the case where groups were created while peer was disconnected
          // and now they reconnect (existing CHUM connection, not new pairing)
          const t3 = Date.now();
          await this.shareGroupsToNewlyConnectedPeer(remotePersonId);
          console.log(`[ConnectionPlan] ✅ Mesh propagation checked [${role}] t=${Date.now() - t0}ms (took ${Date.now() - t3}ms)`);

          console.log(`[ConnectionPlan] 🏁 PROTOCOL START COMPLETE [${role}] total=${Date.now() - t0}ms`);
        } catch (error) {
          console.error(`[ConnectionPlan] ❌ Failed to grant access [${role}] t=${Date.now() - t0}ms:`, error);
        }
      }
    );

    console.log('[ConnectionPlan] ✅ Protocol start handler registered');
  }

  /**
   * Handle pairing success - orchestrates contact/topic creation
   * Platform-agnostic business logic, fires callbacks for platform-specific operations
   */
  private async handlePairingSuccess(params: {
    initiatedLocally: boolean;
    localPersonId: SHA256IdHash<Person>;
    localInstanceId: string;
    remotePersonId: SHA256IdHash<Person>;
    remoteInstanceId: string;
    token: string;
  }): Promise<void> {
    const { initiatedLocally, localPersonId, remotePersonId } = params;

    if (!remotePersonId || !this.nodeOneCore.leuteModel) {
      console.warn('[ConnectionPlan] Cannot process pairing - missing requirements');
      return;
    }

    // Step 1: Trust is handled automatically by TrustPlan (already registered)
    console.log('[ConnectionPlan] Trust establishment handled by TrustPlan');

    // Step 2: Create contact (Someone + Profile)
    console.log('[ConnectionPlan] Creating contact for remote peer...');
    const someone = await this.createContact(remotePersonId);

    // Get display name from profile
    let displayName = 'Unknown Contact';
    if (someone?.mainProfile) {
      try {
        const profile = typeof someone.mainProfile === 'function'
          ? await someone.mainProfile()
          : someone.mainProfile;
        const personName = profile.personDescriptions?.find((d: any) => d.$type$ === 'PersonName');
        if (personName?.name) {
          displayName = personName.name;
        }
      } catch (e) {
        console.warn('[ConnectionPlan] Could not get profile name:', e);
      }
    }

    // Fire contact created event
    if (this.pairingCallbacks?.onContactCreated) {
      await this.pairingCallbacks.onContactCreated({
        personId: remotePersonId,
        someoneId: someone?.idHash || '',
        displayName
      });
    }

    // Step 3: Create topic (P2P or IoM)
    console.log('[ConnectionPlan] Creating topic...');

    const pairingResult = await handlePairingCompletion({
      leuteModel: this.nodeOneCore.leuteModel,
      topicModel: (this.nodeOneCore as any).topicModel,
      channelManager: (this.nodeOneCore as any).channelManager,
      localPersonId,
      remotePersonId,
      initiatedLocally
    });

    if (!pairingResult) {
      throw new Error('Pairing failed - no result returned');
    }

    console.log('[ConnectionPlan] ✅ Topic created:', pairingResult.type);

    // Fire topic created event
    if (this.pairingCallbacks?.onTopicCreated) {
      await this.pairingCallbacks.onTopicCreated({
        channelId: pairingResult.channelId,
        type: pairingResult.type,
        participants: [localPersonId, remotePersonId]
      });
    }

    // Step 4: Grant access permissions
    console.log('[ConnectionPlan] Granting access permissions...');
    await this.grantPeerAccess(remotePersonId, initiatedLocally);

    // Step 5: Assign trust level for invitation-based connections
    // Auto-connected peers get 'low' trust by default.
    // 'trusted' is an explicit user configuration, not automatic.
    // IoM (Internet of Me) device pairing should get 'me' trust level.
    if (this.trustCorePlan) {
      console.log('[ConnectionPlan] Assigning low trust level for invitation-based connection...');
      try {
        const setTrustResult = await this.trustCorePlan.setTrustLevel({
          personId: remotePersonId,
          trustLevel: 'low',
          establishedBy: localPersonId,
          reason: initiatedLocally ? 'Invitation sent and accepted' : 'Invitation accepted'
        });

        if (setTrustResult.success) {
          console.log('[ConnectionPlan] Trust level assigned: low');
        } else {
          console.warn('[ConnectionPlan] ⚠️ Failed to assign trust level:', setTrustResult.error);
        }
      } catch (error) {
        console.error('[ConnectionPlan] Error assigning trust level:', error);
        // Don't throw - pairing should still complete even if trust assignment fails
      }
    }

    // Step 6: Mesh propagation - share pending groups to newly connected peer
    await this.shareGroupsToNewlyConnectedPeer(remotePersonId);

    // Fire pairing complete event
    if (this.pairingCallbacks?.onPairingComplete) {
      await this.pairingCallbacks.onPairingComplete({
        localPersonId,
        remotePersonId,
        initiatedLocally,
        type: pairingResult.type
      });
    }

    console.log('[ConnectionPlan] ✅ Pairing complete');
  }

  /**
   * Create contact (Someone + Profile) for remote person
   * Platform-agnostic using ONE.models APIs
   */
  private async createContact(remotePersonId: SHA256IdHash<Person>): Promise<any> {
    const leuteModel = this.nodeOneCore.leuteModel;

    // Check if contact already exists
    let someone = await leuteModel.getSomeone(remotePersonId);

    if (!someone) {
      // Create stub profile for remote person
      // IMPORTANT: Use 'contact-stub' (not 'default') so that when the real
      // 'default' profile syncs via CHUM, setMainProfileIfNotDefault() will
      // replace this stub as mainProfile. If both are 'default', the stub
      // stays as main and the real profile's PersonName is never displayed.
      const myIdentity = await leuteModel.myMainIdentity();
      const newProfile = await ProfileModel.constructWithNewProfile(
        remotePersonId,
        myIdentity,
        'contact-stub'
      );
      await leuteModel.addProfile(newProfile.idHash);
      someone = await leuteModel.getSomeone(remotePersonId);
    }

    console.log('[ConnectionPlan] ✅ Contact created:', someone?.idHash?.toString()?.substring(0, 8));
    return someone;
  }

  /**
   * Grant peer access to our profile and P2P channel
   * Platform-agnostic using ONE.core APIs
   *
   * @param remotePersonId - The remote peer's person ID
   * @param initiatedLocally - Whether we initiated the connection (acceptor=true, creator=false)
   */
  private async grantPeerAccess(remotePersonId: SHA256IdHash<Person>, initiatedLocally: boolean): Promise<void> {
    const t0 = Date.now();
    const role = initiatedLocally ? 'ACCEPTOR' : 'CREATOR';
    const leuteModel = this.nodeOneCore.leuteModel;
    const channelManager = (this.nodeOneCore as any).channelManager;
    const ownerId = this.nodeOneCore.ownerId;

    if (!ownerId) {
      console.warn('[ConnectionPlan] No owner ID - cannot grant access');
      return;
    }

    // Track this peer for future channel access grants
    this.connectedPeers.add(remotePersonId);
    console.log(`[grantPeerAccess] [${role}] Added peer t=${Date.now() - t0}ms`);

    console.log(`[grantPeerAccess] [${role}] Starting access grants t=${Date.now() - t0}ms`);

    // Grant access to our profile
    try {
      const t1 = Date.now();
      const me = await leuteModel.me();
      console.log(`[grantPeerAccess] [${role}] leuteModel.me() t=${Date.now() - t0}ms (took ${Date.now() - t1}ms)`);

      const t2 = Date.now();
      const mainProfile = await me.mainProfile();
      console.log(`[grantPeerAccess] [${role}] me.mainProfile() t=${Date.now() - t0}ms (took ${Date.now() - t2}ms)`);

      if (mainProfile?.idHash) {
        const t3 = Date.now();
        await createAccess([{
          id: mainProfile.idHash,
          person: [remotePersonId],
          hashGroup: [],
          mode: SET_ACCESS_MODE.ADD
        }]);
        console.log(`[grantPeerAccess] [${role}] ✅ Profile access created t=${Date.now() - t0}ms (took ${Date.now() - t3}ms)`);
      }
    } catch (error) {
      console.warn(`[grantPeerAccess] [${role}] Failed to grant profile access:`, error);
    }

    // Grant access to existing channels WHERE REMOTE PEER IS A PARTICIPANT
    // CRITICAL: Only grant access to channels the peer is actually part of, not all channels
    if (channelManager) {
      try {
        const t4 = Date.now();
        const channels = await channelManager.channels();
        console.log(`[grantPeerAccess] [${role}] Got ${channels?.length || 0} channels t=${Date.now() - t0}ms (took ${Date.now() - t4}ms)`);

        const t5 = Date.now();
        let grantedCount = 0;
        for (const channel of channels || []) {
          // Grant access to ANY channel where remote peer is a participant
          // This includes channels owned by AI Persons (not just local user)
          // The participant check below ensures we only grant access to relevant channels

          // Get participants from HashGroup to check if remote peer is a participant
          const participantsHash = channel.participants || channel.participantsHash;
          if (!participantsHash) {
            continue;
          }

          try {
            const hashGroup = await getObject(participantsHash);
            if (!hashGroup?.person) {
              continue;
            }

            // Check if remote peer is a participant of this channel
            const participantIds = new Set(hashGroup.person);
            if (!participantIds.has(remotePersonId)) {
              // Remote peer is NOT a participant - skip this channel
              continue;
            }

            // Remote peer IS a participant - grant access
            const channelInfoId = channel.channelInfoIdHash || channel.idHash;
            if (channelInfoId) {
              await createAccess([{
                id: channelInfoId,
                person: [remotePersonId],
                hashGroup: [],
                mode: SET_ACCESS_MODE.ADD
              }]);
              grantedCount++;
            }
          } catch (error) {
            // Skip channels where we can't determine participants
            console.warn(`[grantPeerAccess] [${role}] Could not check participants for channel:`, error);
          }
        }
        console.log(`[grantPeerAccess] [${role}] ✅ Channel access granted to ${grantedCount} channels (peer is participant) t=${Date.now() - t0}ms (loop took ${Date.now() - t5}ms)`);
      } catch (error) {
        console.warn(`[grantPeerAccess] [${role}] Failed to grant channel access:`, error);
      }

      // Set up listener for new channel creations (once)
      this.setupChannelAccessListener(channelManager, createAccess, SET_ACCESS_MODE);
    }
    console.log(`[grantPeerAccess] [${role}] 🏁 COMPLETE total=${Date.now() - t0}ms`);
  }

  /**
   * Set up listener to grant access to new channels as they are created.
   * CRITICAL: Only grants access to channel PARTICIPANTS, not all connected peers.
   */
  private setupChannelAccessListener(channelManager: any, createAccess: any, SET_ACCESS_MODE: any): void {
    if (this.channelListenerRegistered) {
      return;
    }
    this.channelListenerRegistered = true;

    const ownerId = this.nodeOneCore.ownerId;

    // Listen for channel updates (new channels)
    if (channelManager.onUpdated) {
      channelManager.onUpdated(async (channelInfoIdHash: any, participantsHash: any, owner: any) => {
        // Grant access to ANY channel where connected peers are participants
        // This includes channels owned by AI Persons (not just local user)
        // The participant check below ensures we only grant access to relevant peers

        // Get participants from HashGroup - only grant access to actual participants
        let participantIds: Set<string> = new Set();
        try {
          const hashGroup = await getObject(participantsHash);
          if (hashGroup && hashGroup.person) {
            // HashGroup.person is a Set of person IDs
            participantIds = new Set(hashGroup.person);
          }
        } catch (error) {
          console.warn('[ConnectionPlan] Could not get participants from HashGroup:', error);
          return; // Don't grant access if we can't determine participants
        }

        // Only grant access to connected peers who are PARTICIPANTS of this channel
        let grantedCount = 0;
        for (const peerId of this.connectedPeers) {
          // Skip if peer is not a participant
          if (!participantIds.has(peerId)) {
            continue;
          }
          try {
            await createAccess([{
              id: channelInfoIdHash,
              person: [peerId],
              hashGroup: [],
              mode: SET_ACCESS_MODE.ADD
            }]);
            grantedCount++;
          } catch (error) {
            // Ignore - access may already exist
          }
        }
        console.log(`[ConnectionPlan] ✅ Granted ${grantedCount} peers access to updated channel`);
      });
      console.log('[ConnectionPlan] ✅ Channel access listener registered');
    }
  }

  /**
   * Share pending groups to a newly connected peer (mesh completion).
   *
   * When a new P2P connection is established, checks if the peer is a member
   * of any groups that haven't been shared to them yet, and shares them.
   *
   * Honors paranoia level:
   * - paranoiaLevel=0: Auto-share and establish trust
   * - paranoiaLevel=1: Skip auto-share (requires manual confirmation via UI)
   *
   * @param personId - The newly connected peer's person ID
   */
  private async shareGroupsToNewlyConnectedPeer(personId: SHA256IdHash<Person>): Promise<void> {
    // Topic sharing is now handled automatically by CHUM when Topics are created.
    // When a peer connects, CHUM automatically syncs any Topics they have access to
    // via the Access objects created at topic creation time.
    // No manual mesh propagation needed.
    console.log(`[ConnectionPlan] CHUM handles topic sharing automatically for ${personId.substring(0, 8)}`);
  }

  /**
   * Grant P2P channel access for CHUM sync
   * Ensures both participants have IdAccess to the P2P channel
   * Called on every CHUM connection (not just initial pairing)
   */
  private async grantP2PChannelAccess(
    localPersonId: SHA256IdHash<Person>,
    remotePersonId: SHA256IdHash<Person>
  ): Promise<void> {
    const topicModel = this.nodeOneCore.topicModel;
    if (!topicModel) {
      console.warn('[ConnectionPlan] No topicModel - cannot grant P2P channel access');
      return;
    }

    // Compute P2P topic ID using HashGroup hash
    const topicId = await topicModel.computeP2PTopicIdHash(localPersonId, remotePersonId);

    try {
      // Find existing topic
      const topic = await topicModel.findTopic(topicId);
      if (!topic) {
        console.log('[ConnectionPlan] No existing P2P topic found - will be created during pairing');
        return;
      }

      // Grant access to both participants
      // addPersonsToTopic is idempotent - safe to call multiple times
      await topicModel.addPersonsToTopic([localPersonId, remotePersonId], topic);
      console.log('[ConnectionPlan] ✅ P2P channel access ensured for topic:', topicId.substring(0, 20));
    } catch (error) {
      console.warn('[ConnectionPlan] Failed to grant P2P channel access:', error);
    }
  }

  /**
   * Get instances - delegates to one.models
   */
  async getInstances(request: GetInstancesRequest): Promise<GetInstancesResponse> {
    try {
      const instances: Instance[] = [];

      // Get node instance info from ONE.core
      if (this.nodeOneCore.initialized) {
        const coreInfo = this.nodeOneCore.getInfo();

        // Get connection status from ConnectionsModel
        const connectionStatus = this.getConnectionStatusFromModel();

        const nodeInstance: Instance = {
          id: coreInfo?.ownerId || 'node-' + Date.now(),
          name: 'Desktop Node',
          type: 'node',
          role: 'archive',
          status: connectionStatus.syncing ? 'syncing' : (coreInfo?.initialized ? 'online' : 'offline'),
          endpoint: 'local',
          storage: this.storageProvider ? await this.storageProvider.getNodeStorage() : this.getDefaultStorage(),
          lastSync: null, // Would come from ChannelManager sync history
          replication: {
            inProgress: connectionStatus.syncing,
            lastCompleted: null,
            queueSize: 0,
            failedItems: 0,
            errors: []
          }
        };

        instances.push(nodeInstance);
      }

      return { instances };
    } catch (error) {
      console.error('[ConnectionPlan] Failed to get instances:', error);
      throw error;
    }
  }

  /**
   * Create pairing invitation - delegates to ConnectionsModel.pairing
   * Supports both IoM (device) and IoP (partner) invitation types
   *
   * ASSEMBLY TRIGGER: Case #2 - Creating an invite (Identity Domain)
   *
   * WHAT CONNECTION.CORE DOES:
   * ===========================
   * - Calls ONE.models' createInvitation() API
   * - Generates invitation URL with encoded invitation data
   * - Returns invitation for platform to display (QR code, link, etc.)
   *
   * WHAT ONE.MODELS HANDLES (we don't replicate this):
   * ====================================================
   * - Pairing protocol negotiation
   * - CHUM role assignment (exporter/importer based on initiatedLocally flag)
   * - Connection establishment and management
   * - Profile exchange and access rights setup
   * - Data synchronization
   *
   * PLATFORM RESPONSIBILITIES:
   * ==========================
   * - Provide TrustPlanDependencies to ConnectionPlan constructor for automatic trust setup
   * - Create P2P topics/channels if needed (listen to onPairingSuccess or use callback)
   * - Handle IoM identity merging (call IoMManager.createIoMRequest for IoM mode)
   *
   * CRITICAL: initiatedLocally flag in onPairingSuccess:
   * - Invitation creator receives initiatedLocally=false
   * - Invitation acceptor receives initiatedLocally=true
   * - This flag is set by ONE.models - connection.core just passes it through
   * - Refers to CHUM connection initiation, not invitation creation
   */
  async createPairingInvitation(request: CreatePairingInvitationRequest): Promise<CreatePairingInvitationResponse> {
    const userId = this.nodeOneCore.ownerId;
    const mode = request.mode || 'IoP';

    // TODO: Re-enable StoryFactory integration once wrapExecution API is aligned
    // For now, use direct execution as the StoryFactory recordExecution API mismatch needs fixing
    return await this.createPairingInvitationInternal(request);
  }

  /**
   * Internal implementation of createPairingInvitation (wrapped by Story+Assembly recording)
   */
  private async createPairingInvitationInternal(request: CreatePairingInvitationRequest): Promise<CreatePairingInvitationResponse> {
    if (!this.nodeOneCore.initialized) {
      return {
        success: false,
        error: 'Node instance not initialized. Please login first.'
      };
    }

    if (!this.nodeOneCore.connectionsModel?.pairing) {
      return {
        success: false,
        error: 'Pairing not available. Node instance may not be fully initialized.'
      };
    }

    // Wait for CommServer connection to be ready (with timeout)
    const isOnline = await this.waitForOnlineState(10000); // 10 second timeout
    if (!isOnline) {
      return {
        success: false,
        error: 'CommServer connection not ready after 10 seconds. Please check your network connection.'
      };
    }

    // Default to IoP (partner) if not specified
    const mode = request.mode || 'IoP';

    console.log(`[ConnectionPlan] Creating ${mode} pairing invitation via ConnectionsModel...`);

    // Use one.models pairing API
    // NOTE: Invitation creator will receive initiatedLocally=false in onPairingSuccess
    // (The acceptor who calls connectUsingInvitation gets initiatedLocally=true)
    console.log('[ConnectionPlan] Debug - Calling ONE.core createInvitation...');
    const invitation = await this.nodeOneCore.connectionsModel.pairing.createInvitation();

    if (!invitation) {
      return {
        success: false,
        error: 'Failed to create pairing invitation'
      };
    }

    console.log('[ConnectionPlan] Invitation created:', {
      mode,
      url: invitation.url,
      publicKey: invitation.publicKey,
      invitationKeys: Object.keys(invitation),
      token: String(invitation.token).substring(0, 20) + '...'
    });

    // Encode the entire invitation object for the URL fragment
    const invitationToken = encodeURIComponent(JSON.stringify(invitation));

    // Use web URL from request, then constructor, then derive from commServer
    let baseUrl: string;
    if (request.webUrl) {
      baseUrl = request.webUrl;
    } else if (this.webUrl) {
      baseUrl = this.webUrl;
    } else {
      // Fallback: use lama.one
      baseUrl = 'https://lama.one';
    }

    // Construct the invitation URL with proper path based on mode
    // IoM: /invites/inviteDevice/?invited=true (for device pairing)
    // IoP: /invites/invitePartner/?invited=true (for partner pairing)
    // NOTE: Hash fragment comes directly after query string (no slash before #)
    const invitePath = mode === 'IoM' ? 'inviteDevice' : 'invitePartner';
    const invitationUrl = `${baseUrl}/invites/${invitePath}/?invited=true#${invitationToken}`;

    console.log('[ConnectionPlan] Generated invitation URL:', {
      webUrl: this.webUrl,
      baseUrl,
      mode,
      invitePath
    });

    return {
      success: true,
      invitation: {
        url: invitationUrl,
        token: invitationToken,
        mode
      }
    };
  }

  /**
   * Accept pairing invitation - delegates to ConnectionsModel.pairing
   * Includes retry logic for reliability (following one.leute pattern)
   *
   * ASSEMBLY TRIGGER: Case #3 - Accepting an invite (Identity Domain)
   *
   * WHAT CONNECTION.CORE DOES:
   * ===========================
   * - Parses invitation URL to extract invitation data
   * - Calls ONE.models' connectUsingInvitation() API with retry logic
   * - Returns success/failure to platform
   *
   * WHAT ONE.MODELS HANDLES (we don't replicate this):
   * ====================================================
   * - All pairing protocol details (see createPairingInvitation above)
   * - After success, invitation acceptor receives initiatedLocally=true in onPairingSuccess
   *
   * See createPairingInvitation() above for platform responsibilities.
   */
  async acceptPairingInvitation(request: AcceptPairingInvitationRequest): Promise<AcceptPairingInvitationResponse> {
    const userId = this.nodeOneCore.ownerId;

    // TODO: Re-enable StoryFactory integration once wrapExecution API is aligned
    // For now, use direct execution as the StoryFactory recordExecution API mismatch needs fixing
    return await this.acceptPairingInvitationInternal(request);
  }

  /**
   * Internal implementation of acceptPairingInvitation (wrapped by Story+Assembly recording)
   */
  private async acceptPairingInvitationInternal(request: AcceptPairingInvitationRequest): Promise<AcceptPairingInvitationResponse> {
    if (!this.nodeOneCore.initialized) {
      return {
        success: false,
        error: 'Node instance not initialized. Please login first.'
      };
    }

    if (!this.nodeOneCore.connectionsModel?.pairing) {
      return {
        success: false,
        error: 'Pairing not available. Node instance may not be fully initialized.'
      };
    }

    // Rewrite the invite URL origin to match our local webUrl.
    // Invite URLs encode the creator's domain as an app-store entry point, but in dev
    // with temporary domains the pasted URL's origin won't match. Only the path (mode)
    // and hash fragment (token/publicKey/url) matter for acceptance.
    const invitationUrl = this.rewriteInvitationOrigin(request.invitationUrl);

    console.log('[ConnectionPlan] Accepting pairing invitation:', invitationUrl);

    // Extract mode from URL path
    const detectedMode = invitationUrl.includes('/inviteDevice/') ? 'IoM' :
                         invitationUrl.includes('/invitePartner/') ? 'IoP' :
                         'unknown';

    console.log('[ConnectionPlan] Debug - Detected invitation mode from URL path:', detectedMode);

    // Parse the invitation from the URL fragment
    const hashIndex = invitationUrl.indexOf('#');
    if (hashIndex === -1) {
      return {
        success: false,
        error: 'Invalid invitation URL: no fragment found'
      };
    }

    const fragment = invitationUrl.substring(hashIndex + 1);
    const invitationJson = decodeURIComponent(fragment);

    let invitation: Invitation;
    try {
      invitation = JSON.parse(invitationJson) as Invitation;
      console.log('[ConnectionPlan] Debug - Parsed invitation object:', {
        hasToken: !!invitation.token,
        hasUrl: !!invitation.url,
        hasPublicKey: !!(invitation as any).publicKey,
        urlPrefix: invitation.url?.substring(0, 50),
        tokenPrefix: String(invitation.token).substring(0, 20),
        invitationKeys: Object.keys(invitation)
      });
    } catch (error) {
      console.error('[ConnectionPlan] Failed to parse invitation:', error);
      return {
        success: false,
        error: 'Invalid invitation format'
      };
    }

    const { token, url } = invitation;

    if (!token || !url) {
      return {
        success: false,
        error: 'Invalid invitation: missing token or URL'
      };
    }

    console.log('[ConnectionPlan] Accepting invitation with token:', String(token).substring(0, 20) + '...');
    console.log('[ConnectionPlan] Connection URL:', url);

    // Debug: Log current state before attempting connection
    console.log('[ConnectionPlan] Debug - ONE.core state:', {
      initialized: this.nodeOneCore.initialized,
      ownerId: this.nodeOneCore.ownerId?.substring(0, 20) + '...',
      hasPairingModule: !!this.nodeOneCore.connectionsModel?.pairing,
      hasLeuteModel: !!this.nodeOneCore.leuteModel,
      onlineState: this.nodeOneCore.connectionsModel?.onlineState
    });

    try {
      // Fail fast - let ONE.core handle the connection attempt
      // Credential errors should not be retried
      // Note: IoM detection happens via onPairingSuccess event, not here
      console.log('[ConnectionPlan] 📡 Calling ONE.core connectUsingInvitation...');
      console.log('[ConnectionPlan] Debug - invitation.url:', invitation.url);
      console.log('[ConnectionPlan] Debug - invitation.publicKey:', (invitation as any).publicKey?.substring(0, 20) + '...');
      console.log('[ConnectionPlan] Debug - detectedMode:', detectedMode);
      console.log('[ConnectionPlan] Debug - skipLocalKeyCompare:', request.skipLocalKeyCompare);
      await this.nodeOneCore.connectionsModel.pairing.connectUsingInvitation(
        invitation,
        undefined, // myPersonId - use default
        { skipLocalKeyCompare: request.skipLocalKeyCompare }
      );

      console.log('[ConnectionPlan] ✅ Connected using invitation');

      return {
        success: true,
        message: 'Invitation accepted successfully'
      };
    } catch (error) {
      const err = error as Error;

      // Enhanced debug logging for credential errors
      console.error('[ConnectionPlan] ❌ Failed to accept invitation:', {
        errorMessage: err.message,
        errorName: err.name,
        errorStack: err.stack,
        invitationUrl: url,
        tokenPrefix: String(token).substring(0, 20)
      });

      // Check for key mismatch error specifically
      const isKeyMismatch = err.message.includes('Key does not match your previous visit');

      if (isKeyMismatch) {
        console.error('[ConnectionPlan] 🔑 Key mismatch detected - user can retry with skipLocalKeyCompare: true to override');
        return {
          success: false,
          error: err.message,
          isKeyMismatch: true
        };
      }

      // Categorize other credential errors for debugging
      const isCredentialError = err.message.includes('credential') ||
                                err.message.includes('authentication');

      if (isCredentialError) {
        console.error('[ConnectionPlan] Credential error detected - this requires clearing stored credentials or regenerating invitation');
      }

      return {
        success: false,
        error: err.message || 'Failed to accept pairing invitation'
      };
    }
  }

  /**
   * Rewrite an invitation URL's origin to match our local webUrl.
   *
   * Invite URLs use a domain as an app-store entry point (e.g. https://lama.one).
   * In development with temporary domains, the pasted URL's origin won't match
   * the local instance. This replaces the origin while preserving the path
   * (used for mode detection) and hash fragment (token, publicKey, commserver url).
   */
  private rewriteInvitationOrigin(url: string): string {
    if (!this.webUrl) {
      return url;
    }

    try {
      const parsed = new URL(url);
      const local = new URL(this.webUrl);
      parsed.protocol = local.protocol;
      parsed.host = local.host;
      return parsed.toString();
    } catch {
      // Not a valid URL — return as-is, let downstream parsing handle the error
      return url;
    }
  }

  /**
   * Helper: Generate random invitation token
   */
  private generateInvitationToken(): string {
    // Generate 32 random bytes and convert to hex string
    const bytes = new Uint8Array(32);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
    } else {
      // Fallback for Node.js
      const nodeCrypto = require('crypto');
      nodeCrypto.randomFillSync(bytes);
    }
    return Array.from(bytes)
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }

  /**
   * Helper: Get user's display name
   */
  private async getMyName(): Promise<string> {
    try {
      const me = await this.nodeOneCore.leuteModel.me();
      const mainProfile = await me.mainProfile();

      if (mainProfile) {
        const personDescriptions = mainProfile.personDescriptions || [];
        const personName = personDescriptions.find((d: any) => d.$type$ === 'PersonName') as any;
        if (personName?.name) {
          return personName.name as string;
        }
      }
    } catch (error) {
      console.warn('[ConnectionPlan] Could not get user name:', error);
    }

    return 'Unknown User';
  }

  /**
   * Get connection status - delegates to ConnectionsModel
   */
  async getConnectionStatus(request: GetConnectionStatusRequest): Promise<GetConnectionStatusResponse> {
    try {
      const status = this.getConnectionStatusFromModel();
      return status;
    } catch (error) {
      console.error('[ConnectionPlan] Failed to get connection status:', error);
      return {
        connections: [],
        syncing: false
      };
    }
  }

  /**
   * Get IoM (Internet of Me) connections - connections to user's own devices
   * Filters connections to return only those where isInternetOfMe is true
   */
  async getIoMConnections(request: GetIoMConnectionsRequest): Promise<GetIoMConnectionsResponse> {
    try {
      const status = this.getConnectionStatusFromModel();
      const iomConnections = status.connections.filter(conn => conn.isInternetOfMe);
      return { iomConnections };
    } catch (error) {
      console.error('[ConnectionPlan] Failed to get IoM connections:', error);
      return { iomConnections: [] };
    }
  }

  // ============================================================================
  // QuicVC Trust & Message Methods
  // ============================================================================

  /**
   * Set trust for a discovered device's public key
   */
  async trustDevice(request: { publicKey: string; displayName: string; trustLevel?: string }): Promise<{ success: boolean; error?: string }> {
    if (!this.trustProvider) {
      return { success: false, error: 'Trust provider not configured' };
    }

    try {
      await this.trustProvider.setTrustForPublicKey(
        request.publicKey,
        request.displayName,
        'trusted',
        request.trustLevel
      );

      // After trust is set, check if this device is already discovered and auto-connect
      for (const device of this.discoveredDevices.values()) {
        if (device.credential?.credentialSubject?.publicKeyHex === request.publicKey) {
          void this.checkTrustAndConnect(device);
          break;
        }
      }

      return { success: true };
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * Get received QuicVC messages (drains buffer)
   */
  async getQuicVCMessages(_request: {}): Promise<{ messages: Array<{ deviceId: string; type: string; payload: string; timestamp: number }> }> {
    if (!this.quicvcProvider) {
      return { messages: [] };
    }
    return { messages: this.quicvcProvider.getMessages() };
  }

  // ============================================================================
  // QuicVC Discovery Methods
  // ============================================================================

  /**
   * Start QuicVC device discovery
   */
  async startDiscovery(request: StartDiscoveryRequest): Promise<StartDiscoveryResponse> {
    if (!this.discoveryPlan) {
      return {
        success: false,
        methods: [],
        error: 'Discovery not configured. Provide discoveryConfig in constructor.'
      };
    }

    return await this.discoveryPlan.startDiscovery(request);
  }

  /**
   * Stop QuicVC device discovery
   */
  async stopDiscovery(request: StopDiscoveryRequest): Promise<StopDiscoveryResponse> {
    if (!this.discoveryPlan) {
      return {
        success: false,
        error: 'Discovery not configured'
      };
    }

    return await this.discoveryPlan.stopDiscovery(request);
  }

  /**
   * Get discovered devices
   */
  async getDiscoveredDevices(_request: GetDiscoveredDevicesRequest): Promise<GetDiscoveredDevicesResponse> {
    // Return devices reported by platform-level discovery
    return { devices: Array.from(this.discoveredDevices.values()) };
  }

  /**
   * Connect to a discovered device via QuicVC
   *
   * Delegates to QuicVCProvider if available, otherwise creates placeholder connection.
   */
  async connectToDevice(request: ConnectToDeviceRequest): Promise<ConnectToDeviceResponse> {
    if (!this.discoveryPlan) {
      return { success: false, error: 'Discovery not configured' };
    }

    try {
      const device = this.discoveryPlan.getDevice(request.deviceId);
      if (!device) {
        return { success: false, error: `Device ${request.deviceId} not found. Start discovery first.` };
      }

      // If we have a QuicVC provider, use real connection
      if (this.quicvcProvider) {
        const credential = device.credential || {
          id: device.deviceId,
          credentialSubject: { id: device.deviceId, publicKeyHex: '' }
        };
        await this.quicvcProvider.connect(device.deviceId, device.address, device.port, credential);

        const connectionInfo: QuicVCConnectionInfo = {
          deviceId: device.deviceId,
          address: device.address,
          port: device.port,
          state: this.quicvcProvider.isConnected(device.deviceId) ? 'established' : 'initial',
          isServer: false,
          peerTrust: null,
          createdAt: Date.now(),
          lastActivity: Date.now()
        };
        this.quicvcConnections.set(device.deviceId, connectionInfo);
        return { success: true, connectionInfo };
      }

      // Fallback: placeholder connection info (no provider)
      const connectionInfo: QuicVCConnectionInfo = {
        deviceId: device.deviceId,
        address: device.address,
        port: device.port,
        state: 'initial',
        isServer: false,
        peerTrust: null,
        createdAt: Date.now(),
        lastActivity: Date.now()
      };
      this.quicvcConnections.set(device.deviceId, connectionInfo);
      return { success: true, connectionInfo };
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * Send data to a connected device via QuicVC
   *
   * Delegates to QuicVCProvider if available, otherwise uses local connection state.
   */
  async sendQuicVCData(request: SendQuicVCDataRequest): Promise<SendQuicVCDataResponse> {
    try {
      if (this.quicvcProvider) {
        const payload = JSON.stringify({
          type: 'message',
          payload: request.data,
          timestamp: Date.now(),
        });
        await this.quicvcProvider.sendData(request.deviceId, new TextEncoder().encode(payload));
        return { success: true };
      }

      // Fallback: check connection state
      const connection = this.quicvcConnections.get(request.deviceId);
      if (!connection) {
        return { success: false, error: `Not connected to device ${request.deviceId}` };
      }
      if (connection.state !== 'established') {
        return { success: false, error: `Connection not established. State: ${connection.state}` };
      }
      connection.lastActivity = Date.now();
      return { success: true };
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * Get all QuicVC connections
   */
  async getQuicVCConnections(request: GetQuicVCConnectionsRequest): Promise<GetQuicVCConnectionsResponse> {
    if (this.quicvcProvider) {
      const connections = this.quicvcProvider.getConnections().map(c => ({
        deviceId: c.deviceId,
        address: c.address,
        port: c.port,
        state: c.state as QuicVCConnectionInfo['state'],
        isServer: false,
        peerTrust: null,
        createdAt: Date.now(),
        lastActivity: Date.now()
      }));
      return { connections };
    }
    return { connections: Array.from(this.quicvcConnections.values()) };
  }

  /**
   * Disconnect from a device
   */
  async disconnectDevice(request: DisconnectDeviceRequest): Promise<DisconnectDeviceResponse> {
    try {
      if (this.quicvcProvider) {
        await this.quicvcProvider.disconnect(request.deviceId);
        this.quicvcConnections.delete(request.deviceId);
        return { success: true };
      }

      const connection = this.quicvcConnections.get(request.deviceId);
      if (!connection) {
        return { success: false, error: `Not connected to device ${request.deviceId}` };
      }

      connection.state = 'closed';
      this.quicvcConnections.delete(request.deviceId);
      return { success: true };
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * Cleanup QuicVC resources
   */
  async disposeQuicVC(): Promise<void> {
    if (this.discoveryPlan) {
      await this.discoveryPlan.dispose();
    }
    this.quicvcConnections.clear();
  }

  // ============================================================================
  // Private: Mutual Trust Detection
  // ============================================================================

  /**
   * Check if a discovered device's key is trusted and connect if so
   */
  private async checkTrustAndConnect(device: DiscoveredDevice): Promise<void> {
    if (!this.trustProvider || !this.quicvcProvider) return;
    if (!device.credential?.credentialSubject?.publicKeyHex) return;

    const publicKey = device.credential.credentialSubject.publicKeyHex;
    const isTrusted = await this.trustProvider.isPublicKeyTrusted(publicKey);
    if (!isTrusted) return;

    // Check if already connected
    if (this.quicvcProvider.isConnected(device.deviceId)) return;

    console.log('[ConnectionPlan] Trusted device discovered, auto-connecting:', device.deviceId);
    try {
      await this.quicvcProvider.connect(device.deviceId, device.address, device.port, device.credential);
    } catch (error) {
      console.warn('[ConnectionPlan] Failed to auto-connect to trusted device:', error);
    }
  }

  /**
   * Check all discovered devices for trust and connect where possible
   */
  private async connectTrustedDevices(): Promise<void> {
    if (!this.discoveryPlan || !this.trustProvider || !this.quicvcProvider) return;

    const { devices } = await this.discoveryPlan.getDiscoveredDevices({});
    for (const device of devices) {
      await this.checkTrustAndConnect(device);
    }
  }

  /**
   * Helper: Get connection status from ConnectionsModel
   */
  private getConnectionStatusFromModel(): GetConnectionStatusResponse {
    if (!this.nodeOneCore.connectionsModel) {
      return { connections: [], syncing: false };
    }

    // Use one.models APIs to get connection state
    const connections: ConnectionStatus[] = [];
    let syncing = false;

    // ConnectionsModel tracks active connections via connectionsInfo()
    const activeConnections: OneConnectionInfo[] = this.nodeOneCore.connectionsModel.connectionsInfo();

    // Map ConnectionInfo from one.models to our simplified ConnectionStatus interface
    // Note: one.models already detects IoM by checking if remotePersonId is in myIdentities
    connections.push(...activeConnections.map(conn => ({
      id: String(conn.id),
      status: conn.isConnected ? 'connected' : 'disconnected',
      isInternetOfMe: conn.isInternetOfMe
    })));

    syncing = activeConnections.some(conn => conn.isConnected);

    return { connections, syncing };
  }

  /**
   * Helper: Get default storage info when provider not available
   */
  private getDefaultStorage(): StorageInfo {
    return {
      used: 0,
      total: 0,
      percentage: 0
    };
  }
}
