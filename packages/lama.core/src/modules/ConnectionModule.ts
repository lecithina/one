// packages/lama.core/modules/ConnectionModule.ts
import type { Module } from '@refinio/api';
import { planRegistry } from '@refinio/api/registry';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import {ConnectionPlan, type PairingEventCallbacks} from '@refinio/connection.core/plans/ConnectionPlan.js';
import type {TrustPlanDependencies} from '@refinio/connection.core/plans/TrustPlan.js';
import {GroupChatPlan, type GroupChatPlanDependencies} from '@refinio/connection.core/plans/GroupChatPlan.js';
import {TrustPlan} from '@refinio/trust.core/plans/TrustPlan.js';
import {FilterGate} from '@refinio/trust.abac/services/FilterGate.js';
import type {PolicyRule} from '@refinio/trust.abac/types/filter-types.js';
import {ChumFilterAdapter} from '@refinio/trust.abac/adapters/ChumFilterAdapter.js';
import type {EffectiveAccess} from '@refinio/trust.abac/recipes/EffectiveAccess.js';
import {SyncFilterFactory} from '@refinio/sync.core/services/SyncFilterFactory.js';
import {SyncEventBus} from '@refinio/sync.core/services/SyncEventBus.js';
// CredentialEvent was removed from sync-events; define locally for ConnectionModule use
interface CredentialEvent {
    type: 'credential';
    personId: string;
    displayName: string;
    vcHash?: string;
    devices: Array<{ publicEncryptionKey: string; instanceId: string }>;
}
import type {SyncRule} from '@refinio/sync.core/types/sync-types.js';
import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core/lib/util/type-checks.js';
import type {Instance, Person} from '@refinio/one.core/lib/recipes.js';
import {DiscoveryService, type LocalDiscoveryProvider, type DiscoveredDevice} from '@refinio/connection.core';
import {getAllEntries} from '@refinio/one.core/lib/reverse-map-query.js';
import {getObject, storeUnversionedObject} from '@refinio/one.core/lib/storage-unversioned-objects.js';
import {storeVersionedObject, getObjectByIdHash} from '@refinio/one.core/lib/storage-versioned-objects.js';
import {createAccess} from '@refinio/one.core/lib/access.js';
import {SET_ACCESS_MODE} from '@refinio/one.core/lib/storage-base-common.js';
import {calculateIdHashOfObj} from '@refinio/one.core/lib/util/object.js';
import {OEvent} from '@refinio/one.models/lib/misc/OEvent.js';
import type {OneInstanceEndpoint} from '@refinio/one.models/lib/recipes/Leute/CommunicationEndpoints.js';
import type {QuicVCConnectFn} from '@refinio/one.models/lib/misc/ConnectionEstablishment/routes/OutgoingQuicVCRoute.js';
import {getInstanceIdHash, getInstanceOwnerIdHash} from '@refinio/one.core/lib/instance.js';
import {onChumEnd, onChumImportBatch, type ChumImportBatchEvent} from '@refinio/one.core/lib/chum-sync.js';
import {connectToInstance} from '@refinio/one.models/lib/misc/ConnectionEstablishment/protocols/ConnectToInstance.js';
import {startChumProtocol} from '@refinio/one.models/lib/misc/ConnectionEstablishment/protocols/Chum.js';
import {hexToUint8Array, ensureHexString} from '@refinio/one.core/lib/util/arraybuffer-to-and-from-hex-string.js';
import {ensurePublicKey} from '@refinio/one.core/lib/crypto/encryption.js';

/**
 * ConnectionModule - P2P connections and group chat
 *
 * Provides:
 * - Connection Plans (ConnectionPlan, GroupChatPlan)
 * - P2P pairing and sync
 */
export class ConnectionModule implements Module {
  readonly name = 'ConnectionModule';

  static demands = [
    { targetType: 'OneCore', required: true },
    { targetType: 'LeuteModel', required: true },
    { targetType: 'ChannelManager', required: true },
    { targetType: 'TopicModel', required: true },
    { targetType: 'TrustPlan', required: true },
    // Optional: If supplied (lama.browser), ensures bridge is ready before CHUM starts
    // If not supplied (lama.cube), ConnectionModule proceeds without waiting
    { targetType: 'BridgeReady', required: false },
    // Optional: Platform-specific QuicVC transport (supplied by cube/headless)
    { targetType: 'QuicVCProvider', required: false },
    // Optional: Trust model for public-key-based trust checks
    { targetType: 'TrustModel', required: false },
    // Optional: Custom sync rules for CHUM import filtering (e.g. RoleCertificate)
    { targetType: 'SyncRules', required: false },
    // Optional: SettingsPlan for glue.one auto-connect (reads/writes gluePaired flag)
    { targetType: 'SettingsPlan', required: false }
  ];

  static supplies = [
    { targetType: 'ConnectionsModel' },
    { targetType: 'ConnectionPlan' },
    { targetType: 'GroupChatPlan' },
    { targetType: 'DiscoveryService' }
  ];

  private deps: {
    oneCore?: any;
    leuteModel?: LeuteModel;
    channelManager?: ChannelManager;
    topicModel?: TopicModel;
    trustPlan?: TrustPlan;
    quicVCProvider?: any;
    trustModel?: any;
    syncRules?: Map<string, SyncRule>;
    settingsPlan?: any;
  } = {};

  public connectionsModel!: ConnectionsModel;

  // Connection Plans
  public connectionPlan!: ConnectionPlan;
  public groupChatPlan!: GroupChatPlan;

  // Discovery Service
  public discoveryService!: DiscoveryService;

  // Platform-specific discovery provider (set before init)
  private localDiscoveryProvider?: LocalDiscoveryProvider;
  private autoStartDiscovery = false;

  // Event emitters for platform-specific UI updates
  public onContactsChanged = new OEvent<() => void>();
  public onTopicsChanged = new OEvent<() => void>();
  public onConnectionsChanged = new OEvent<() => void>();

  // Cache for mapping topicId to participantsHash (used by channelManager adapter)
  private channelParticipantsCache = new Map<string, any>();

  // Cleanup function for QuicVC listener (to prevent memory leak)
  private quicVCListenerCleanup: (() => void) | null = null;

  // CHUM export filter gate (stored for post-init custom policy injection)
  private filterGate?: FilterGate;

  // SyncEventBus for receiving domain events (credential arrivals, etc.)
  private syncEventBus?: SyncEventBus;

  // Unsubscribe function for credential event listener
  private credentialEventCleanup?: () => void;

  // Unsubscribe function for CHUM import batch listener
  private chumImportBatchCleanup?: () => void;

  private objectFilterFactory?: (
    remotePersonId: SHA256IdHash<Person>
  ) => (hash: SHA256Hash | SHA256IdHash, type: string) => Promise<boolean>;

  private importFilterFactory?: (
    remotePersonId: SHA256IdHash<Person>
  ) => (hash: SHA256Hash | SHA256IdHash, type: string) => Promise<boolean>;

  // Key mismatch handler - platform-specific (browser shows dialog, CLI prompts, etc.)
  private keyMismatchHandler?: (remotePersonId: string, message: string) => Promise<boolean>;

  constructor(
    private commServerUrl: string,
    private webUrl?: string,
    private publicCommServerUrl?: string
  ) {}

  /**
   * Set handler for key mismatch events during connection.
   * Must be called BEFORE init() to take effect.
   *
   * @param handler - Async function that returns true to proceed (trust new key), false to abort
   */
  setKeyMismatchHandler(handler: (remotePersonId: string, message: string) => Promise<boolean>): void {
    this.keyMismatchHandler = handler;
  }

  /**
   * Set platform-specific local discovery provider
   * Must be called BEFORE init() to integrate with DiscoveryService
   * @param autoStart - If true, start discovery immediately after init (based on settings)
   */
  setLocalDiscoveryProvider(provider: LocalDiscoveryProvider, autoStart = false): void {
    this.localDiscoveryProvider = provider;
    this.autoStartDiscovery = autoStart;
  }

  /**
   * Update the display name advertised via local discovery (mDNS).
   * This updates the TXT record name field - connections are not affected.
   */
  updateDiscoveryDisplayName(newName: string): void {
    if (this.localDiscoveryProvider && 'updateDisplayName' in this.localDiscoveryProvider) {
      (this.localDiscoveryProvider as any).updateDisplayName(newName);
      console.log(`[ConnectionModule] Discovery display name updated to: ${newName}`);
    } else {
      console.warn('[ConnectionModule] Cannot update discovery display name - provider does not support it');
    }
  }

  /**
   * Set QuicVC connect function on the route manager.
   * Called by platform code after QuicVCConnectionManager is ready.
   *
   * This enables the route system to create QuicVC connections for quicvc:// URLs.
   * The function is forwarded to ConnectionRouteManager via LeuteConnectionsModule.
   *
   * @param fn - Function that creates QuicVC connections: (address, port, cryptoApi) => Connection
   */
  setQuicVCConnectFn(fn: QuicVCConnectFn): void {
    // Forward to ConnectionRouteManager via connectionsModel's leuteConnectionsModule
    const routeManager = (this.connectionsModel as any)?.leuteConnectionsModule?.connectionRouteManager;
    if (routeManager) {
      routeManager.setQuicVCConnectFn(fn);
      console.log('[ConnectionModule] QuicVC connect function set on ConnectionRouteManager');
    } else {
      console.warn('[ConnectionModule] Cannot set QuicVC connect fn - ConnectionRouteManager not available yet');
      // Store for later if needed (after init)
      this.pendingQuicVCConnectFn = fn;
    }
  }

  // Pending QuicVC connect function (set before init completes)
  private pendingQuicVCConnectFn?: QuicVCConnectFn;

  /**
   * Set custom export policy rules for the CHUM filter.
   * Called by domain modules (e.g. FlexibelModule) via emitSupplies()
   * to register application-specific export filter rules.
   *
   * Rules are forwarded to FilterGate.setCustomPolicies() which gives them
   * precedence over DEFAULT_POLICY_RULES in the PolicyEvaluator.
   */
  setExportPolicyRules(rules: PolicyRule[]): void {
    if (!this.filterGate) {
      console.warn('[ConnectionModule] Cannot set export policy rules - FilterGate not initialized (no TrustModel?)');
      return;
    }
    this.filterGate.setCustomPolicies(rules);
    console.log(`[ConnectionModule] Custom export policy rules applied (${rules.length} rules)`);
  }

  /**
   * Get topic IDs where a peer is a participant.
   * Used for building fine-grained chat access contexts.
   */
  private async getTopicsForPeer(peer: SHA256IdHash<Person>): Promise<string[]> {
    if (!this.deps.topicModel) return [];

    const topicIds: string[] = [];
    try {
      const registry = this.deps.topicModel.topics;
      const allTopics = await registry.all();

      for (const topic of allTopics) {
        try {
          if (topic.participants) {
            // Load the HashGroup to check membership
            const hashGroup = await getObject(topic.participants as any);
            if (hashGroup && 'hashes' in hashGroup && Array.isArray(hashGroup.hashes)) {
              if (hashGroup.hashes.includes(peer as any)) {
                // Get topic ID from channel or use participants hash
                const topicId = topic.channel?.toString() || topic.participants.toString();
                topicIds.push(topicId);
              }
            }
          }
        } catch {
          // Skip topics we can't load
        }
      }
    } catch (error) {
      console.warn('[ConnectionModule] Failed to enumerate topics for peer:', error);
    }
    return topicIds;
  }

  /**
   * Build EffectiveAccess from TrustModel for a given peer.
   * Maps trust levels to context-based access for CHUM filtering.
   *
   * Trust Level Mapping:
   * - me: Full access (own devices) - contexts: ['*']
   * - trusted: Access to topics they participate in + profile
   * - low: Profile only
   * - unknown/ignore: No access (except metadata)
   */
  private async buildEffectiveAccess(peer: SHA256IdHash<Person>): Promise<EffectiveAccess | undefined> {
    if (!this.deps.trustModel) return undefined;

    const trustLevel = await this.deps.trustModel.getTrustLevel(peer);

    // Map trust level to contexts
    let contexts: string[];
    switch (trustLevel || 'unknown') {
      case 'me':
        contexts = ['*']; // Full access for own devices
        break;
      case 'trusted': {
        // Trusted peers only see topics they participate in
        const topicIds = await this.getTopicsForPeer(peer);
        contexts = [
          ...topicIds.map(id => `chat:${id}`),
          'profile:*'
        ];
        break;
      }
      case 'low':
        contexts = ['profile:*']; // Profile only
        break;
      default:
        contexts = []; // No access
    }

    return {
      $type$: 'EffectiveAccess',
      id: peer,
      subject: peer,
      trustLevel: trustLevel || 'unknown',
      contexts: JSON.stringify(contexts),
      delegationAllowed: trustLevel === 'me',
      computedAt: Date.now(),
      basedOn: JSON.stringify([]),
      chainDepth: 0,
      source: 'direct'
    };
  }

  async init(): Promise<void> {
    if (!this.hasRequiredDeps()) {
      throw new Error('ConnectionModule missing required dependencies');
    }

    if (!this.deps.oneCore) {
      throw new Error('[ConnectionModule] OneCore dependency not injected - Instance not ready');
    }

    console.log('[ConnectionModule] Initializing...');

    // Get owner ID for callbacks - use getInstanceOwnerIdHash() to avoid loading Person from storage on fresh installs
    const ownerId = getInstanceOwnerIdHash() ?? await this.deps.leuteModel!.myMainIdentity();

    // ==========================================================================
    // BUILD CHUM FILTERS
    // ==========================================================================
    // Export filter: trust.abac (requires TrustModel)
    // Import filter: sync.core SyncFilterFactory (works with or without TrustModel)
    //
    // These are independent concerns. The export filter gates what we send to peers
    // based on trust policies. The import filter decides what incoming types we accept,
    // using custom SyncRules (e.g. RoleCertificate) and optionally peer trust levels.
    // SyncRules are supplied in Phase 1 before initAll(), so they're always available.
    // TrustModel is supplied by FlexibelModule which inits after ConnectionModule.
    // ==========================================================================
    let objectFilterFactory: ((remotePersonId: SHA256IdHash<Person>) =>
      (hash: SHA256Hash | SHA256IdHash, type: string) => Promise<boolean>) | undefined;
    let importFilterFactory: typeof objectFilterFactory;

    // Export filter: requires TrustModel for trust.abac policy checks
    if (this.deps.trustModel) {
      console.log('[ConnectionModule] Setting up trust-based CHUM export filter...');

      this.filterGate = new FilterGate({
        getEffectiveAccess: async (peer) => this.buildEffectiveAccess(peer),
        getObjectContext: (object) => {
          switch (object.$type$) {
            case 'ChatMessage':
            case 'ChatAttachment':
            case 'Topic':
            case 'ChannelInfo':
              return 'chat:*';
            case 'Profile':
            case 'Someone':
            case 'SomeoneLocalInformation':
              return 'profile:*';
            default:
              return undefined;
          }
        }
      });

      const chumAdapter = new ChumFilterAdapter({
        filterGate: this.filterGate,
        loadObject: async (hash) => {
          try {
            const obj = await getObject(hash as SHA256Hash);
            return obj as { $type$: string; [key: string]: unknown };
          } catch {
            return undefined;
          }
        },
        logDecisions: true
      });

      objectFilterFactory = (remotePersonId) => chumAdapter.createExportFilter(remotePersonId);
      console.log('[ConnectionModule] ✅ Trust-based export filter configured');
    }

    // Import filter: SyncFilterFactory with custom SyncRules.
    // getPeerTrustLevel uses TrustModel when available, defaults to 'unknown' otherwise.
    // SyncEventBus enables domain event emission (e.g. credential arrivals) from import rules.
    {
      const trustModel = this.deps.trustModel;
      this.syncEventBus = new SyncEventBus();
      const syncFilterFactory = new SyncFilterFactory({
        getPeerTrustLevel: trustModel
          ? async (peerId) => (await trustModel.getTrustLevel(peerId as SHA256IdHash<Person>)) ?? 'unknown'
          : async () => 'unknown' as any,
        loadObject: async (hash, _type) => {
          try {
            return await getObject(hash as SHA256Hash) as unknown as Record<string, unknown>;
          } catch {
            return undefined;
          }
        },
        rules: this.deps.syncRules,
        eventBus: this.syncEventBus,
        log: true,
        deferOnImportedToBatch: true
      });
      importFilterFactory = syncFilterFactory.createImportFilterFactory();

      // one.core emits one post-import batch per importer cycle.
      // Use this to run SyncRules.onImported deterministically after storage commit
      // instead of retrying object loads from importFilter.
      const importBatchHookFactory = syncFilterFactory.createImportBatchHookFactory();
      this.chumImportBatchCleanup?.();
      const batchCleanup = onChumImportBatch.addListener(async (event: ChumImportBatchEvent) => {
        if (event.chumName !== 'chum' || event.localPersonId !== ownerId || !event.usesImportFilter) {
          return;
        }

        const peerBatchHook = importBatchHookFactory(event.remotePersonId);
        await peerBatchHook({
          startedAtMs: event.batch.startedAtMs,
          completedAtMs: event.batch.completedAtMs,
          imported: event.batch.imported
        });
      });
      const endCleanup = onChumEnd.addListener((event) => {
        if (event.chumName !== 'chum' || event.localPersonId !== ownerId) {
          return;
        }
        syncFilterFactory.clearPeerState(event.remotePersonId);
      });
      this.chumImportBatchCleanup = () => {
        batchCleanup();
        endCleanup();
      };

      console.log(`[ConnectionModule] ✅ Import filter configured (trustModel: ${!!trustModel}, syncRules: ${this.deps.syncRules?.size ?? 0})`);
    }

    // ==========================================================================
    // CREATE ConnectionsModel (but DON'T init yet - we need to register handlers first)
    // ==========================================================================
    // This is THE single place for ConnectionsModel creation.
    // Configuration follows reference/one.leute pattern for proper pairing support.
    console.log('[ConnectionModule] Creating ConnectionsModel...');

    this.connectionsModel = new ConnectionsModel(this.deps.leuteModel!, {
      commServerUrl: this.publicCommServerUrl || this.commServerUrl,
      acceptIncomingConnections: true,
      acceptUnknownInstances: true,   // Required for pairing - creates catch-all routes
      acceptUnknownPersons: false,    // Don't accept unknown persons via catch-all CHUM
      allowPairing: true,
      allowDebugRequests: true,
      pairingTokenExpirationDuration: 60000 * 15, // 15 minutes for QR code/invitation
      establishOutgoingConnections: true,
      objectFilterFactory,
      importFilterFactory
    });
    this.objectFilterFactory = objectFilterFactory;
    this.importFilterFactory = importFilterFactory;

    // NOTE: No need to set oneCore.connectionsModel directly.
    // Model.connectionsModel is a getter that returns this.modules.get('connection').connectionsModel
    // After ConnectionModule initializes, oneCore.connectionsModel (via getter) returns this.connectionsModel

    // ==========================================================================
    // Connection Plans - MUST be created BEFORE connectionsModel.init()
    // ==========================================================================
    // CRITICAL: Register onProtocolStart handler BEFORE init() to prevent race condition.
    // When connectionsModel.init() is called, it connects to commserver and peers.
    // CHUM sync can start immediately on reconnection. If the onProtocolStart handler
    // isn't registered yet, access rights won't be granted, and CHUM finds nothing to sync.
    console.log('[ConnectionModule] Creating ConnectionPlan (before connectionsModel.init to prevent race)...');

    // Prepare TrustPlan dependencies for automatic trust establishment
    const trustDeps: TrustPlanDependencies = {
      getAllEntries,
      getObject,
      ProfileModel,
      leuteModel: this.deps.leuteModel!
    };

    // Prepare pairing event callbacks for browser-specific handling
    const pairingCallbacks: PairingEventCallbacks = {
      // Key mismatch handler - uses injected callback or default console warning
      onKeyMismatch: this.keyMismatchHandler || (async (remotePersonId, message) => {
        console.warn('[ConnectionModule] Key mismatch detected:', message);
        console.warn('[ConnectionModule] No key mismatch handler configured - rejecting connection');
        return false; // Default: reject for safety
      }),

      onContactCreated: async (contact) => {
        console.log('[ConnectionModule] Contact created:', contact.displayName);
        // Contact is already in LeuteModel - browser just needs to refresh UI
        this.onContactsChanged.emit();
        // NOTE: Contact creation audit trail now handled via Assembly architecture
        // (StoryFactory → AssemblyListener → AssemblyDimension)
      },

      onTopicCreated: async (topic) => {
        console.log('[ConnectionModule] Topic created:', topic.channelId);
        // Topic is already created - browser just needs to refresh UI
        this.onTopicsChanged.emit();
      },

      onPairingComplete: async (details) => {
        console.log('[ConnectionModule] ✅ Pairing complete:', details.type);
        // Emit general event for UI updates
        this.onConnectionsChanged.emit();
        // NOTE: Trust certificate audit trail now handled via TrustModel + StoryFactory
        // (setTrustLevel → wrapExecution → AssemblyListener → AssemblyDimension)
      }
    };

    // Connection plan (platform-agnostic from connection.core)
    // Now automatically handles trust establishment via integrated TrustPlan
    // and fires callbacks for platform-specific UI updates
    this.connectionPlan = new ConnectionPlan(
      this.deps.oneCore,
      undefined,     // No storage provider for browser
      this.webUrl,   // Web URL for invite links (from env or default)
      undefined,     // No discovery config for browser
      trustDeps,     // Trust dependencies - enables automatic trust after pairing
      pairingCallbacks,  // Platform-specific UI updates
      this.deps.trustPlan,    // trust.core TrustPlan for automatic trust level assignment
      undefined     // No storyFactory
    );

    // CRITICAL: Register pairing handler BEFORE connectionsModel.init()
    // This registers the onProtocolStart handler that grants access rights for CHUM sync.
    // Without this, CHUM starts but finds no objects to sync (race condition).
    console.log('[ConnectionModule] Registering pairing handler (before connectionsModel.init)...');
    this.connectionPlan.registerPairingHandler(this.connectionsModel);

    if (this.deps.oneCore?.paranoiaLevel !== undefined) {
      this.connectionPlan.setParanoiaLevel(this.deps.oneCore.paranoiaLevel);
      console.log('[ConnectionModule] Paranoia level set:', this.deps.oneCore.paranoiaLevel);
    }

    // Wire optional QuicVC and Trust providers for public-key-based connections
    if (this.deps.quicVCProvider) {
      this.connectionPlan.setQuicVCProvider(this.deps.quicVCProvider);
      console.log('[ConnectionModule] ✅ QuicVCProvider wired to ConnectionPlan');
    }
    if (this.deps.trustModel) {
      this.connectionPlan.setTrustProvider(this.deps.trustModel);
      console.log('[ConnectionModule] ✅ TrustProvider wired to ConnectionPlan');
    }

    // ==========================================================================
    // NOW init ConnectionsModel - handlers are registered, CHUM can start safely
    // ==========================================================================
    console.log('[ConnectionModule] Initializing ConnectionsModel (handlers already registered)...');
    await this.connectionsModel.init();
    console.log('[ConnectionModule] ConnectionsModel initialized');

    // Wire pending QuicVC connect function if it was set before init
    if (this.pendingQuicVCConnectFn) {
      this.setQuicVCConnectFn(this.pendingQuicVCConnectFn);
      this.pendingQuicVCConnectFn = undefined;
    }

    // ==========================================================================
    // SUBSCRIBE TO CREDENTIAL EVENTS for glue peer auto-connect
    // ==========================================================================
    // When a GlueProfileCredential arrives via CHUM, the SyncRule emits a 'credential'
    // event on the SyncEventBus. We use the device's publicEncryptionKey to initiate
    // a direct CHUM connection through the commserver.
    if (this.syncEventBus) {
      this.credentialEventCleanup = this.syncEventBus.on('sync' as any, (event) => {
        const credentialEvent = event as unknown as CredentialEvent;
        this.handleGlueProfileCredential(credentialEvent, ownerId as SHA256IdHash<Person>).catch(err =>
          console.warn('[ConnectionModule] Auto-connect failed:', err)
        );
      });
      console.log('[ConnectionModule] Subscribed to credential events for auto-connect');
    }

    // Group chat plan dependencies (platform-agnostic from connection.core)
    const groupChatDeps: GroupChatPlanDependencies = {
      // ONE.core storage functions
      storeVersionedObject,
      storeUnversionedObject,
      getObjectByIdHash,
      getObjectByHash: getObject,
      calculateIdHashOfObj,

      // Access control - use ONE.core's createAccess API
      grantReadAccess: async (hash: any, personId: any) => {
        try {
          await createAccess([{
            object: hash,
            person: [personId],
            hashGroup: [],
            mode: SET_ACCESS_MODE.ADD
          }]);
        } catch (error) {
          console.error('[ConnectionModule/GroupChatPlan] Failed to grant read access:', error);
          throw error;
        }
      },

      // Leute model for trust and identity
      leuteModel: {
        myMainIdentity: async () => this.deps.leuteModel!.myMainIdentity(),
        others: async () => {
          const others = await this.deps.leuteModel!.others();
          // Convert SomeoneModel[] to SHA256IdHash<Person>[]
          return others.map((someone: any) => someone.personId) as any[];
        },
        trust: {
          certify: (certType: 'AffirmationCertificate', params: any) => this.deps.leuteModel!.trust.certify(certType, params),
          isAffirmedBy: (hash: any, affirmerId: any) => this.deps.leuteModel!.trust.isAffirmedBy(hash, affirmerId),
          affirmedBy: (hash: any) => this.deps.leuteModel!.trust.affirmedBy(hash),
          refreshCaches: () => this.deps.leuteModel!.trust.refreshCaches()
        }
      },

      // Channel manager for group chat channels
      // Note: This adapter maps the old string-based channel API to the new participants-based API
      channelManager: {
        getOrCreateChannel: async (topicId: string, owner: any) => {
          // Create a channel with owner as the sole participant
          // The topicId is stored for reference but identity is based on participants
          const result = await this.deps.channelManager!.createChannel([owner], owner);
          // Cache the mapping for postToChannel
          this.channelParticipantsCache.set(topicId, result.participantsHash);
          return result;
        },
        postToChannel: async (topicId: string, message: any, owner?: any) => {
          // Look up the participantsHash from cache
          const participantsHash = this.channelParticipantsCache.get(topicId);
          if (!participantsHash) {
            console.warn(`[ConnectionModule] No cached participantsHash for topicId: ${topicId}`);
            return;
          }
          await this.deps.channelManager!.postToChannel(participantsHash, message, owner);
        }
      }
    };

    // Group chat plan (platform-agnostic from connection.core)
    this.groupChatPlan = new GroupChatPlan(groupChatDeps);

    // NOTE: Discovery display name is now set from Device.displayName in module-registry-init.ts
    // (via DevicePlan.getOrCreateLocalDevice). We no longer override it with the Profile name
    // because device discovery should show the DEVICE name, not the user's profile name.

    // Discovery service for QuicVC device discovery
    // Platform-specific providers (UDP, BTLE, mDNS) can be set via setLocalDiscoveryProvider
    this.discoveryService = new DiscoveryService();
    await this.discoveryService.initialize({
      localDiscovery: this.localDiscoveryProvider
    });

    // Wire discovery service to ConnectionPlan so MCP startDiscovery/stopDiscovery works
    this.connectionPlan.setDiscoveryService({
      start: () => this.discoveryService.start(),
      stop: () => this.discoveryService.stop(),
    });

    // Forward discovery events to ConnectionPlan for trust-based auto-connect (OEvent pattern)
    this.discoveryService.onPeerDiscovered.listen((peer) => {
      if (!peer.publicKey) return;

      const device: DiscoveredDevice = {
        deviceId: peer.id,
        address: peer.address.split(':')[0] || peer.address,
        port: parseInt(peer.address.split(':')[1] || '0', 10),
        credential: {
          id: peer.id,
          credentialSubject: {
            id: peer.id,
            publicKeyHex: peer.publicKey,
          },
        },
        discoveryMethod: peer.discoveryMethod === 'local' ? 'udp' : 'udp',
        discoveredAt: peer.discoveredAt,
        lastSeen: peer.lastSeenAt,
      };
      this.connectionPlan.reportDiscoveredDevice(device);
    });

    // Auto-start discovery if enabled by settings
    console.log(`[ConnectionModule] Auto-start check: autoStartDiscovery=${this.autoStartDiscovery}, hasProvider=${!!this.localDiscoveryProvider}`);
    if (this.autoStartDiscovery && this.localDiscoveryProvider) {
      this.discoveryService.start({ methods: ['local'] });
      console.log('[ConnectionModule] ✅ Discovery auto-started (discoveryEnabled=true)');
    }

    // ==========================================================================
    // Wire QuicVC connection events to OneInstanceEndpoint emission
    // ==========================================================================
    // When QuicVC connection is established (after trust), emit a synthetic
    // OneInstanceEndpoint with quicvc:// URL. This triggers the existing route
    // system to create CHUM routes over QuicVC transport.
    this.setupQuicVCConnectionHandler();

    console.log('[ConnectionModule] ✅ Initialized with ConnectionPlan, GroupChatPlan, and DiscoveryService');
  }

  /**
   * Set up handler for QuicVC connection established events.
   *
   * When a QuicVC connection is established with a known person (peerPersonId),
   * we look up their existing OneInstanceEndpoint and emit a new endpoint with
   * the quicvc:// URL. This triggers the route system to create QuicVC routes.
   */
  private setupQuicVCConnectionHandler(): void {
    // Only set up if QuicVC provider is available
    if (!this.deps.quicVCProvider) {
      console.log('[ConnectionModule] No QuicVCProvider - skipping QuicVC connection handler');
      return;
    }

    // Check if provider has onConnectionEstablished event (QuicVCConnectionManager does)
    const provider = this.deps.quicVCProvider as any;
    if (!provider.onConnectionEstablished || typeof provider.onConnectionEstablished.listen !== 'function') {
      console.warn('[ConnectionModule] QuicVCProvider does not expose onConnectionEstablished event');
      return;
    }

    this.quicVCListenerCleanup = provider.onConnectionEstablished.listen(async (event: {
      deviceId: string;
      peerPublicKey: string;
      peerPersonId: string | null;
      peerTrustLevel: string | null;
      address: string;
      port: number;
    }) => {
      console.log('[ConnectionModule] QuicVC connection established:', event.deviceId);

      // Only proceed if we have identity info (trust was resolved)
      if (!event.peerPersonId) {
        console.warn('[ConnectionModule] No peerPersonId in QuicVC connection - skipping endpoint emission');
        return;
      }

      const quicvcUrl = `quicvc://${event.address}:${event.port}`;
      console.log('[ConnectionModule] Creating QuicVC endpoint:', quicvcUrl, 'for person:', event.peerPersonId);

      try {
        // Look up existing endpoints for this person
        // If CHUM has already synced their profile, we'll have their endpoint with keys
        const existingEndpoints = await this.deps.leuteModel!.findAllOneInstanceEndpointsForPerson(
          event.peerPersonId as any
        );

        if (existingEndpoints.length === 0) {
          console.log('[ConnectionModule] No existing endpoints for person - CHUM will sync profile');
          // Cannot emit synthetic endpoint without valid keys
          // The profile will be synced via CHUM over the existing QuicVC connection
          return;
        }

        // Find an endpoint to use as template (prefer one with instanceKeys)
        const templateEndpoint = existingEndpoints.find(ep => ep.instanceKeys) || existingEndpoints[0];

        if (!templateEndpoint.instanceKeys) {
          console.warn('[ConnectionModule] Template endpoint missing instanceKeys - cannot create route');
          return;
        }

        // Create synthetic endpoint with QuicVC URL
        const quicvcEndpoint: OneInstanceEndpoint = {
          $type$: 'OneInstanceEndpoint',
          personId: templateEndpoint.personId,
          instanceId: templateEndpoint.instanceId,
          personKeys: templateEndpoint.personKeys,
          instanceKeys: templateEndpoint.instanceKeys,
          url: quicvcUrl
        };

        // Emit via leuteModel so the route system picks it up
        // The route system will create an OutgoingQuicVCRoute for this endpoint
        console.log('[ConnectionModule] Emitting QuicVC endpoint for route creation');
        this.deps.leuteModel!.onNewOneInstanceEndpoint.emit(quicvcEndpoint, false);

      } catch (error) {
        console.error('[ConnectionModule] Failed to emit QuicVC endpoint:', error);
      }
    });

    console.log('[ConnectionModule] ✅ QuicVC connection handler wired');
  }

  /**
   * Auto-connect to a peer whose GlueProfileCredential was received via CHUM.
   *
   * Uses connectToInstance() with the device's publicEncryptionKey to send a
   * communication_request on the commserver, then starts CHUM protocol on the
   * resulting connection. This is the same mechanism the route system uses for
   * reconnection — the connection goes through the full encrypted handshake,
   * group name exchange, person/instance ID exchange, and then CHUM sync.
   */
  private async handleGlueProfileCredential(
    event: CredentialEvent,
    ownerId: SHA256IdHash<Person>
  ): Promise<void> {
    // Skip if already connected to this person
    const activePersonIds = this.connectionsModel.getActiveConnectionPersonIds();
    const eventPersonId = event.personId;
    // The personId in the credential is a DID — extract the hash part if needed
    const personIdHash = eventPersonId.startsWith('did:one:sha256:')
      ? eventPersonId.replace('did:one:sha256:', '')
      : eventPersonId;

    if (activePersonIds.some(id => id === personIdHash || id === eventPersonId)) {
      console.log(`[ConnectionModule] Already connected to ${event.displayName}, skipping auto-connect`);
      return;
    }

    // Verify the credential's signatures before trusting the device keys.
    // Load the full VC from storage (by hash from the event) and verify.
    if (this.deps.trustModel?.verifyGlueProfileCredential && event.vcHash) {
      try {
        const vcResult = await getObject(event.vcHash as SHA256Hash);
        if (vcResult) {
          const verification = await this.deps.trustModel.verifyGlueProfileCredential(vcResult);
          if (!verification.valid) {
            console.warn(`[ConnectionModule] GlueProfileCredential rejected for ${event.displayName}: ${verification.reason}`);
            return;
          }
          console.log(`[ConnectionModule] GlueProfileCredential verified for ${event.displayName}`);
        }
      } catch (err) {
        console.warn(`[ConnectionModule] GlueProfileCredential verification error for ${event.displayName}:`, err);
        return;
      }
    }

    console.log(`[ConnectionModule] Auto-connecting to ${event.displayName} (${event.devices.length} device(s))`);

    for (const device of event.devices) {
      try {
        const remotePublicKey = ensurePublicKey(hexToUint8Array(ensureHexString(device.publicEncryptionKey)));

        // connectToInstance performs the full protocol:
        // 1. connectWithEncryption (sends communication_request to commserver)
        // 2. exchangeConnectionGroupName ('chum')
        // 3. sync step
        // 4. verifyAndExchangePersonId
        // 5. exchangeInstanceIdObjects
        const connInfo = await connectToInstance(
          this.commServerUrl,
          remotePublicKey,
          this.deps.leuteModel!,
          'chum',
          ownerId
        );

        // Now start CHUM protocol on the established connection
        // This mirrors what ConnectionsModel.onKnownConnection does
        console.log(`[ConnectionModule] Connection established to ${event.displayName} device ${device.instanceId.substring(0, 8)}..., starting CHUM`);

        await startChumProtocol(
          connInfo.conn,
          ownerId,
          connInfo.instanceInfo.localInstanceId,
          connInfo.personInfo.personId,
          connInfo.instanceInfo.remoteInstanceId,
          true, // initiatedLocally
          'chum',
          this.connectionsModel.onProtocolStart,
          false, // don't disable import
          false,  // don't disable export
          this.objectFilterFactory?.(connInfo.personInfo.personId),
          this.importFilterFactory?.(connInfo.personInfo.personId)
        );

        console.log(`[ConnectionModule] CHUM started with ${event.displayName} device ${device.instanceId.substring(0, 8)}...`);
        return; // Connected to one device is enough
      } catch (err) {
        console.warn(`[ConnectionModule] Failed to connect to device ${device.instanceId.substring(0, 8)}...:`, err);
      }
    }

    console.warn(`[ConnectionModule] Could not connect to any device of ${event.displayName}`);
  }

  async shutdown(): Promise<void> {
    // Clean up credential event listener
    this.credentialEventCleanup?.();
    this.credentialEventCleanup = undefined;

    this.chumImportBatchCleanup?.();
    this.chumImportBatchCleanup = undefined;

    // Clean up QuicVC listener to prevent memory leak
    this.quicVCListenerCleanup?.();
    this.quicVCListenerCleanup = null;

    // Shutdown in reverse order
    await this.discoveryService?.shutdown?.();

    // Only shutdown ConnectionsModel if it was initialized
    // (avoids StateMachine error when init() was never called or failed)
    if (this.connectionsModel?.state?.currentState === 'Initialised') {
      await this.connectionsModel.shutdown();
    }

    console.log('[ConnectionModule] Shutdown complete');
  }

  /**
   * Auto-connect to the glue.one lama.headless server.
   *
   * Fetches a pairing invitation from the server, pairs via ONE.core
   * connectUsingInvitation, and sets the gluePaired flag so subsequent
   * startups skip pairing (CHUM reconnects automatically via routes).
   *
   * Non-fatal: logs warnings on failure, retries on next startup.
   */
  async connectToGlueServer(): Promise<void> {
    if (!this.deps.settingsPlan) {
      console.warn('[ConnectionModule] No SettingsPlan — skipping glue.one auto-connect');
      return;
    }

    // Read glue settings
    const glueSettings = await this.deps.settingsPlan.getSection({ moduleId: 'glue' });
    const values = glueSettings?.values ?? {};

    if (values.gluePaired) {
      console.log('[ConnectionModule] Already paired with glue.one — skipping');
      return;
    }

    const serverUrl = values.serverUrl || 'https://api.glue.one';
    console.log(`[ConnectionModule] Connecting to glue.one server at ${serverUrl}...`);

    // 1. Fetch invitation from lama.headless
    const res = await fetch(`${serverUrl}/api/invite`);
    if (!res.ok) {
      throw new Error(`GET ${serverUrl}/api/invite failed: ${res.status}`);
    }

    const invitation: { token: string; publicKey: string; url: string } = await res.json();
    console.log(`[ConnectionModule] Got glue.one invitation, publicKey: ${invitation.publicKey.substring(0, 12)}...`);

    // 2. Pair using standard ONE.core introduction
    await this.connectionsModel.pairing.connectUsingInvitation({
      token: invitation.token,
      publicKey: invitation.publicKey as any,
      url: invitation.url,
    });

    console.log('[ConnectionModule] Paired with glue.one server successfully');

    // 3. Mark as paired so we don't repeat on next startup
    await this.deps.settingsPlan.updateField({
      moduleId: 'glue',
      key: 'gluePaired',
      value: true,
    });
  }

  setDependency(targetType: string, instance: any): void {
    const key = targetType.charAt(0).toLowerCase() + targetType.slice(1);
    this.deps[key as keyof typeof this.deps] = instance;
  }

  emitSupplies(registry: any): void {
    registry.supply('ConnectionsModel', this.connectionsModel);
    registry.supply('ConnectionPlan', this.connectionPlan);
    registry.supply('GroupChatPlan', this.groupChatPlan);
    registry.supply('DiscoveryService', this.discoveryService);

    // Self-register plans with PlanRegistry
    planRegistry.register('connections', this.connectionPlan, { description: 'Connection management', version: '1.0.0' });
    planRegistry.register('connectionGroupChat', this.groupChatPlan, { description: 'Certificate-based group chat establishment', version: '1.0.0' });
  }

  private hasRequiredDeps(): boolean {
    return !!(
      this.deps.oneCore &&
      this.deps.leuteModel &&
      this.deps.channelManager &&
      this.deps.topicModel &&
      this.deps.trustPlan
    );
  }
}
