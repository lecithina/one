/**
 * DiscoveryCollectionService
 *
 * Collects and verifies discovered peers. When discovery is enabled:
 * 1. Listens to DiscoveryService peer events
 * 2. Initiates handshake verification via trust.core
 * 3. Stores verified peers with trust: low
 * 4. Detects known persons with new devices
 *
 * Platform-agnostic - depends on injected services.
 */

import { OEvent } from '@refinio/one.models-exp/lib/misc/OEvent.js';
import type { CryptoApi } from '@refinio/one.core-exp/lib/crypto/CryptoApi.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { PeerIdentity, Transport } from '../types/platform-interfaces.js';
import type { TrustLevel } from '../types/connection-types.js';
import type { CollectedPeer } from '../types/collected-peer.js';
import type { DiscoveryService } from '../discovery/DiscoveryService.js';
import { hexToUint8Array } from '@refinio/one.core-exp/lib/util/arraybuffer-to-and-from-hex-string.js';
import type { HexString } from '@refinio/one.core-exp/lib/util/arraybuffer-to-and-from-hex-string.js';
import type { PublicKey } from '@refinio/one.core-exp/lib/crypto/encryption.js';

// Forward type declarations
type Profile = { $type$: 'Profile'; [key: string]: unknown };
type Person = { $type$: 'Person'; [key: string]: unknown };
type HandshakeService = {
  createProfileResponse: (params: unknown) => Promise<unknown>;
  verifyAndAcknowledge: (params: unknown) => Promise<unknown>;
};
type LeuteModel = {
  getPersonByPublicKey?: (key: string) => Promise<unknown>;
  isKnownPerson?: (personId: string) => Promise<boolean>;
  myMainIdentity?: () => Promise<SHA256IdHash<Person>>;
};

/**
 * Dependencies required by DiscoveryCollectionService
 */
export interface DiscoveryCollectionDependencies {
  /** ONE.core crypto API (NaCl via one.core) */
  cryptoApi: CryptoApi;

  /** LeuteModel for profile/person lookups */
  leuteModel: LeuteModel;

  /** Discovery service for peer events */
  discoveryService: DiscoveryService;

  /** Handshake service for verification (from trust.core) */
  handshakeService: HandshakeService;

  /** Transport factory for handshake channel */
  createTransport: (address: string) => Promise<Transport>;

  /** Settings accessor */
  getSettings: () => Promise<{
    autoTrustKnownPersonDevices: boolean;
    profileVisibility: 'minimal' | 'full';
  }>;
}

/**
 * Service for collecting and verifying discovered peers.
 */
export class DiscoveryCollectionService {
  private readonly deps: DiscoveryCollectionDependencies;
  private readonly collectedPeers: Map<string, CollectedPeer> = new Map();
  private readonly pendingHandshakes: Map<string, { nonce: Uint8Array; timestamp: number }> = new Map();
  private isRunning: boolean = false;

  /** Platform-agnostic events using OEvent */
  public readonly onPeerCollected = new OEvent<(peer: CollectedPeer) => void>();
  public readonly onKnownPersonNewDevice = new OEvent<(peer: CollectedPeer) => void>();
  public readonly onPeerLost = new OEvent<(peerId: string) => void>();
  public readonly onHandshakeFailed = new OEvent<(peerId: string, error: string) => void>();

  /** Disconnect functions for OEvent listeners */
  private eventDisconnects: (() => void)[] = [];

  constructor(deps: DiscoveryCollectionDependencies) {
    this.deps = deps;
  }

  /**
   * Start collecting peers (listens to discovery events)
   */
  start(): void {
    if (this.isRunning) return;
    this.isRunning = true;

    // Subscribe to discovery events using OEvent pattern
    this.eventDisconnects.push(
      this.deps.discoveryService.onPeerDiscovered.listen((peer) => {
        void this.handlePeerDiscovered(peer);
      })
    );
    this.eventDisconnects.push(
      this.deps.discoveryService.onPeerLost.listen((peer) => {
        this.handlePeerLost(peer);
      })
    );

    // Process already-discovered peers (fixes race condition where peers
    // are discovered before collection is activated)
    const existingPeers = this.deps.discoveryService.getDiscoveredPeers();
    if (existingPeers.length > 0) {
      console.log('[DiscoveryCollection] Processing', existingPeers.length, 'already-discovered peers');
      for (const peer of existingPeers) {
        // handlePeerDiscovered is async but we don't await - let them run in parallel
        void this.handlePeerDiscovered(peer);
      }
    }
  }

  /**
   * Stop collecting peers
   */
  stop(): void {
    if (!this.isRunning) return;
    this.isRunning = false;

    // Disconnect all OEvent listeners
    for (const disconnect of this.eventDisconnects) {
      disconnect();
    }
    this.eventDisconnects = [];
  }

  /**
   * Get all collected peers
   */
  getCollectedPeers(): CollectedPeer[] {
    return Array.from(this.collectedPeers.values());
  }

  /**
   * Get peer by ID
   */
  getPeer(peerId: string): CollectedPeer | undefined {
    return this.collectedPeers.get(peerId);
  }

  /**
   * Handle discovered peer - initiate handshake
   */
  private async handlePeerDiscovered(peer: PeerIdentity): Promise<void> {
    console.log('[DiscoveryCollection] Peer discovered:', peer.id.substring(0, 8));

    // Skip if already collected and verified
    const existing = this.collectedPeers.get(peer.id);
    if (existing?.handshakeStatus === 'verified') {
      // Update last seen
      existing.lastSeenAt = Date.now();
      return;
    }

    // Create initial collected peer with pending status
    const collectedPeer: CollectedPeer = {
      ...peer,
      isKnownPerson: false,
      trustLevel: 'unknown',
      handshakeStatus: 'pending',
    };

    this.collectedPeers.set(peer.id, collectedPeer);

    // Initiate handshake verification
    try {
      await this.initiateHandshake(collectedPeer);
    } catch (error) {
      console.error('[DiscoveryCollection] Handshake initiation failed:', error);
      collectedPeer.handshakeStatus = 'failed';
      collectedPeer.handshakeError = (error as Error).message;
      this.onHandshakeFailed.emit(peer.id, (error as Error).message);
    }
  }

  /**
   * Handle peer lost
   */
  private handlePeerLost(peer: PeerIdentity): void {
    console.log('[DiscoveryCollection] Peer lost:', peer.id.substring(0, 8));
    this.collectedPeers.delete(peer.id);
    this.pendingHandshakes.delete(peer.id);
    this.onPeerLost.emit(peer.id);
  }

  /**
   * Initiate handshake with peer
   *
   * Flow:
   * 1. Establish transport connection to peer
   * 2. Create ProfileResponse with encrypted nonce
   * 3. Send ProfileResponse via transport
   * 4. Wait for ConnectionAckCertificate response
   */
  private async initiateHandshake(peer: CollectedPeer): Promise<void> {
    console.log('[DiscoveryCollection] Initiating handshake with', peer.id.substring(0, 8));

    // 1. Establish transport connection
    const transport = await this.deps.createTransport(peer.address);

    try {
      await transport.connect(peer.address);

      // 2. Get our identity info from LeuteModel
      if (!this.deps.leuteModel.myMainIdentity) {
        throw new Error('LeuteModel does not provide myMainIdentity method');
      }
      const myPersonId = await this.deps.leuteModel.myMainIdentity();
      console.log('[DiscoveryCollection] My person ID:', (myPersonId as string).substring(0, 8));

      // 3. Create ProfileResponse with encrypted nonce
      // Note: peer.id is used as challenger identity hash (from discovery broadcast)
      // peer.publicKey is a hex string from discovery, convert to Uint8Array for encryption
      const challengerPublicKey = hexToUint8Array(peer.publicKey as HexString) as PublicKey;
      const result = await this.deps.handshakeService.createProfileResponse({
        responder: myPersonId,
        challenger: peer.id as SHA256IdHash<Person>,
        challengerProfile: peer.id as SHA256Hash<Profile>, // Use peer ID as profile hash for now
        challengerPublicKey,
        cryptoApi: this.deps.cryptoApi,
      }) as { response: unknown; hash: string; nonce: Uint8Array };

      // 4. Store nonce for verification
      this.pendingHandshakes.set(peer.id, {
        nonce: result.nonce,
        timestamp: Date.now(),
      });

      // 5. Send ProfileResponse via transport
      const message = {
        type: 'ProfileResponse',
        payload: result.response,
        hash: result.hash,
      };
      await transport.send(new TextEncoder().encode(JSON.stringify(message)));

      // 6. Set up response handler
      transport.onReceive((data: Uint8Array) => {
        try {
          const response = JSON.parse(new TextDecoder().decode(data));
          if (response.type === 'ConnectionAckCertificate') {
            void this.handleHandshakeResponse(peer.id, response.payload);
          }
        } catch (error) {
          console.error('[DiscoveryCollection] Failed to parse response:', error);
        }
      });

      console.log('[DiscoveryCollection] ProfileResponse sent to', peer.id.substring(0, 8));
    } catch (error) {
      transport.close();
      throw error;
    }
  }

  /**
   * Handle incoming handshake response
   */
  async handleHandshakeResponse(peerId: string, response: unknown): Promise<void> {
    try {
      // 1. Get peer from collectedPeers and pending handshake
      const peer = this.collectedPeers.get(peerId);
      if (!peer) {
        throw new Error(`Peer ${peerId} not found in collected peers`);
      }

      const pendingHandshake = this.pendingHandshakes.get(peerId);
      if (!pendingHandshake) {
        throw new Error(`No pending handshake found for peer ${peerId}`);
      }

      // 2. Extract nonce from certificate, verify status is 'valid'
      const certificate = response as {
        nonce: string;
        status: string;
        [key: string]: unknown;
      };

      if (certificate.status !== 'valid') {
        throw new Error(`Certificate status is not valid: ${certificate.status}`);
      }

      // 3. Convert hex nonce to bytes and compare with stored nonce
      const receivedNonce = this.hexToBytes(certificate.nonce);
      if (!this.compareBytes(receivedNonce, pendingHandshake.nonce)) {
        throw new Error('Nonce mismatch - handshake verification failed');
      }

      // 4. Check if this is a known person
      const isKnownPerson = await this.deps.leuteModel.isKnownPerson?.(peerId) ?? false;

      // 5. Get settings to check autoTrustKnownPersonDevices
      const settings = await this.deps.getSettings();

      // 6. Update peer
      peer.isKnownPerson = isKnownPerson;
      peer.trustLevel = (isKnownPerson && settings.autoTrustKnownPersonDevices) ? 'trusted' : 'low';
      peer.handshakeStatus = 'verified';

      // 7. Clean up pendingHandshakes
      this.pendingHandshakes.delete(peerId);

      // 8. Emit appropriate event
      if (isKnownPerson) {
        this.onKnownPersonNewDevice.emit(peer);
      } else {
        this.onPeerCollected.emit(peer);
      }

      console.log('[DiscoveryCollection] Handshake verified for', peerId.substring(0, 8),
        `(known: ${isKnownPerson}, trust: ${peer.trustLevel})`);
    } catch (error) {
      // 9. On error: set handshakeStatus='failed', handshakeError, emit 'handshakeFailed'
      const peer = this.collectedPeers.get(peerId);
      if (peer) {
        peer.handshakeStatus = 'failed';
        peer.handshakeError = (error as Error).message;
      }

      this.onHandshakeFailed.emit(peerId, (error as Error).message);
      console.error('[DiscoveryCollection] Handshake failed for', peerId.substring(0, 8), ':', error);
    }
  }

  /**
   * Handle incoming ProfileResponse (when we're the challenger being responded to)
   *
   * Flow:
   * 1. Verify the ProfileResponse and create ConnectionAckCertificate
   * 2. Send ConnectionAckCertificate back via transport
   * 3. Update peer trust level based on known person status
   * 4. Emit appropriate events
   */
  async handleIncomingProfileResponse(
    peerId: string,
    response: unknown,
    transport: Transport
  ): Promise<void> {
    console.log('[DiscoveryCollection] Handling incoming ProfileResponse from', peerId.substring(0, 8));

    try {
      // 1. Call handshakeService.verifyAndAcknowledge() to verify and create certificate
      const result = await this.deps.handshakeService.verifyAndAcknowledge({
        profileResponse: response,
        profileResponseHash: (response as { hash?: string }).hash || 'unknown' as SHA256Hash<unknown>,
        responderPublicKey: (response as { responderPublicKey?: unknown }).responderPublicKey,
        cryptoApi: this.deps.cryptoApi,
        license: 'default-license' as SHA256Hash<unknown>, // Placeholder license
      }) as { certificate: unknown; hash: string } | null;

      // 2. If result is null, throw error
      if (!result) {
        throw new Error('Failed to verify ProfileResponse');
      }

      // 3. Send ConnectionAckCertificate back via transport as JSON message
      const message = {
        type: 'ConnectionAckCertificate',
        payload: result.certificate,
        hash: result.hash,
      };
      await transport.send(new TextEncoder().encode(JSON.stringify(message)));

      console.log('[DiscoveryCollection] ConnectionAckCertificate sent to', peerId.substring(0, 8));

      // 4. Update the peer in collectedPeers (if exists) with verified status
      const peer = this.collectedPeers.get(peerId);
      if (peer) {
        // 5. Check isKnownPerson and autoTrustKnownPersonDevices setting
        const settings = await this.deps.getSettings();
        let isKnownPerson = false;

        if (this.deps.leuteModel.isKnownPerson) {
          isKnownPerson = await this.deps.leuteModel.isKnownPerson(peerId);
        }

        peer.isKnownPerson = isKnownPerson;
        peer.trustLevel = (isKnownPerson && settings.autoTrustKnownPersonDevices) ? 'trusted' : 'low';
        peer.handshakeStatus = 'verified';

        // 6. Emit appropriate event (knownPersonNewDevice or peerCollected)
        if (isKnownPerson) {
          this.onKnownPersonNewDevice.emit(peer);
        } else {
          this.onPeerCollected.emit(peer);
        }

        console.log('[DiscoveryCollection] Peer verified as challenger for', peerId.substring(0, 8),
          `(known: ${isKnownPerson}, trust: ${peer.trustLevel})`);
      }
    } catch (error) {
      // 7. Handle errors by emitting handshakeFailed
      console.error('[DiscoveryCollection] Failed to handle ProfileResponse:', error);
      this.onHandshakeFailed.emit(peerId, (error as Error).message);
    }
  }

  /**
   * Convert hex string to Uint8Array
   */
  private hexToBytes(hex: string): Uint8Array {
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < hex.length; i += 2) {
      bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
    }
    return bytes;
  }

  /**
   * Compare two Uint8Arrays for equality
   */
  private compareBytes(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        return false;
      }
    }
    return true;
  }

}
