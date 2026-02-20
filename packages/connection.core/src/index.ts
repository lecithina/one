/**
 * connection.core - Platform-agnostic P2P connection management
 *
 * Public API exports for platform integration
 */

// Platform dependency interfaces
export type {
  PlatformDependencies,
  TransportFactory,
  Transport,
  TransportState,
  StorageAdapter,
  UICallbacks,
  PairingRequestUI,
  ErrorUI,
  ConnectionStateValue,
  PairingMethod,
  PeerIdentity,
  VersionedCredential,
  CredentialSubject,
  CryptographicProof,
} from './types/platform-interfaces.js';

// Connection types (excluding ConnectionState and Connection which are exported as classes below)
export type {
  TrustLevel,
  ConnectionMetadata,
  GroupConnection,
  PairingRequest,
  PairingState,
  DiscoveryOptions,
  ReconnectionTask,
  ConnectionManagerEvent,
  GroupChatMetadata,
  GroupChatMember,
  GroupChatStatus,
} from './types/connection-types.js';

// Collected peer types (discovery with verification)
export type {
  CollectedPeer,
  DiscoveryCollectionEvent,
  DiscoveryCollectionEventHandlers,
} from './types/collected-peer.js';

// Credential types
export type {
  VerificationResult,
  VerificationStatus,
  VerificationError,
  VerificationErrorCode,
  RevocationCheckResult,
  CredentialIdParts,
  TrustConfig,
} from './types/credential-types.js';

// Credential constants
export {
  W3C_VC_CONTEXT,
  REQUIRED_CREDENTIAL_TYPES,
  SUPPORTED_SIGNATURE_TYPES,
  DEFAULT_TRUST_CONFIG,
  CREDENTIAL_VALIDATION_RULES,
} from './types/credential-types.js';

// QuicVC types
export type {
  DeviceIdentityCredential,
  PeerTrustInfo,
  DiscoveredDevice,
  QuicVCConnectionInfo,
  QuicVCConnectionState,
  BLTEDiscoveryService,

  QuicVCTransport,
  TrustVerifier,
  StartDiscoveryRequest,
  StartDiscoveryResponse,
  StopDiscoveryRequest,
  StopDiscoveryResponse,
  GetDiscoveredDevicesRequest,
  GetDiscoveredDevicesResponse,
  ConnectToDeviceRequest,
  ConnectToDeviceResponse,
  SendQuicVCDataRequest,
  SendQuicVCDataResponse,
  GetQuicVCConnectionsRequest,
  GetQuicVCConnectionsResponse,
  DisconnectDeviceRequest,
  DisconnectDeviceResponse,
  QuicVCPacketType,
  QuicVCFrameType,
} from './types/quicvc-types.js';

// Error classes
export {
  ConnectionCoreError,
  MissingDependencyError,
  InvalidDependencyError,
  ConnectionError,
  TransportError,
  PairingError,
  CredentialVerificationError,
  StateTransitionError,
  DiscoveryError,
  GroupError,
  PeerNotFoundError,
  PeerNotPairedError,
  ConnectionLimitError,
  GroupSizeLimitError,
  TimeoutError,
  NotInitializedError,
  AlreadyInitializedError,
} from './utils/error-handling.js';

// Validation utilities (may be useful for platform implementations)
export {
  validatePlatformDependencies,
  validateConnectionStateTransition,
  validatePairingStateTransition,
  validatePeerId,
  validateGroupId,
  validateAddress,
  validateNonEmptyArray,
  validateRange,
  validateTimeout,
  validateTimestamp,
  validateISODate,
} from './utils/validation.js';

// Main classes
export { ConnectionManager } from './ConnectionManager.js';
export { Connection } from './connections/Connection.js';
export { ConnectionState } from './connections/ConnectionState.js';
export { ReconnectionManager } from './connections/ReconnectionManager.js';
// export { GroupConnection } from './connections/GroupConnection.js'; // Will be added in User Story 3

// ONE.core Integration (extended ConnectionManager with invitation/group chat support)
// TODO: Fix ConnectionManager.extended.ts error signatures or remove if deprecated
// export { ConnectionManagerOneCore } from './ConnectionManager.extended.js';

// ONE.core Adapter Interface
export type {
  OneCoreAdapter,
  OneCoreLeute,
  OneCoreChannels,
  OneCoreConnections,
  OneCoreTopics,
  OneCoreAttestation,
  GroupWithCertificate,
  ChannelInfo,
  TopicMessage,
  CertificateSet,
} from './adapters/OneCoreAdapter.js';

// Platform interfaces (from existing types)
// Note: PlatformDependencies, TransportFactory, Transport, etc. already exported above

// Pairing plans
export {
  handlePairingCompletion,
  detectInvitationType
} from './connections/PairingPlan.js';
export type {
  PairingContext,
  PairingResult
} from './connections/PairingPlan.js';

// Discovery (interfaces only - implementations are platform-specific)
export { DiscoveryService } from './discovery/DiscoveryService.js';
export type { LocalDiscoveryProvider, LocalPeerInfo, RelayDiscoveryProvider, RelayPeerInfo } from './discovery/DiscoveryService.js';
// NOTE: QuicVCDiscovery moved to @refinio/transport.node (Node.js-specific implementation)

// Discovery types
export * from './discovery/types.js';
// BTLE Discovery (platform implementations inject the service)
export { BTLEBroadcaster, LAMA_GATT_SERVICE as BTLE_DISCOVERY_SERVICE_UUID } from './discovery/BTLEBroadcaster.js';
export type { BTLEBroadcastService } from './discovery/BTLEBroadcaster.js';
export { BTLEDiscoveryProvider } from './discovery/BTLEDiscoveryProvider.js';
export type { BTLEDiscoveryService, BTLEDevice, BTLEScanOptions } from './discovery/BTLEDiscoveryProvider.js';

// mDNS Discovery (Node.js - bonjour-service DNS-SD)
export { MDNSDiscovery } from './services/MDNSDiscovery.js';
export type { DiscoveredDevice as MDNSDiscoveredDevice } from './services/MDNSDiscovery.js';
export { MDNSDiscoveryAdapter } from './services/MDNSDiscoveryAdapter.js';
export type { MDNSDiscoveryConfig } from './services/MDNSDiscoveryAdapter.js';

// QuicVC Connection Manager
export { QuicVCConnectionManager } from './services/QuicVCConnectionManager.js';
export type {
  DeviceIdentityCredential as QuicVCCredential,
  PeerTrustInfo as QuicVCPeerTrustInfo,
  TrustVerifier as QuicVCTrustVerifier,
  IQuicTransport,
  QuicVCConnection,
} from './services/QuicVCConnectionManager.js';

// QuicVC Connection Adapter (bridges QuicVC to ONE.core Connection interface)
export {
  QuicVCConnectionAdapter,
  createConnectionFromQuicVC,
} from './adapters/QuicVCConnectionAdapter.js';
export type { ConnectionLike } from './adapters/QuicVCConnectionAdapter.js';

// Re-export transport layer interfaces with aliases to avoid conflicts
// (platform-interfaces already has Transport which is different)
export type {
  Transport as LowLevelTransport,
  Connection as TransportConnection,
  Listener as TransportListener,
  TransportAddress,
  TransportCredentials,
  ListenOptions,
  SignalingMessage,
  SignalingChannel
} from '@refinio/transport.core'

export {
  TransportError as LowLevelTransportError,
  TransportErrorCode,
  URLSignalingChannel
} from '@refinio/transport.core'

// Services
export { completePairingTrust } from './services/PairingTrustService.js';
export {
  DiscoveryCollectionService,
  type DiscoveryCollectionDependencies,
} from './services/DiscoveryCollectionService.js';

// Plans
export { ConnectionPlan } from './plans/ConnectionPlan.js';
export type {
  // Dependency interfaces
  NodeOneCoreInstance,
  StorageProvider,
  ConnectionStatus,
  TopicGroupManager,
  QuicVCProvider,
  TrustProvider,
  // Pairing event callbacks
  PairingEventCallbacks,
  ContactCreatedEvent,
  TopicCreatedEvent,
  PairingCompleteEvent,
  // Request/Response types
  GetInstancesRequest,
  GetInstancesResponse,
  Instance,
  StorageInfo,
  ReplicationInfo,
  CreatePairingInvitationRequest,
  CreatePairingInvitationResponse,
  AcceptPairingInvitationRequest,
  AcceptPairingInvitationResponse,
  GetConnectionStatusRequest,
  GetConnectionStatusResponse,
  GetIoMConnectionsRequest,
  GetIoMConnectionsResponse
} from './plans/ConnectionPlan.js';

export { DiscoveryPlan } from './plans/DiscoveryPlan.js';
export type {
  DiscoveryPlanConfig
} from './plans/DiscoveryPlan.js';

export { TrustPlan } from './plans/TrustPlan.js';
export type {
  TrustPlanDependencies
} from './plans/TrustPlan.js';

export { GroupChatPlan } from './plans/GroupChatPlan.js';
export type {
  GroupChatPlanDependencies,
  CreateGroupResult,
  InitializeGroupChatOptions,
  InitializeGroupChatResult,
  JoinGroupChatOptions,
  JoinGroupChatResult
} from './plans/GroupChatPlan.js';
