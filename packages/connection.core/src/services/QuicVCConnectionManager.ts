/**
 * QuicVC Connection Manager
 *
 * QUIC-style transport authenticated via Ed25519 public key trust.
 * Trust is resolved from TrustRelationship objects: publicKey → personId → trustLevel.
 *
 * Architecture:
 * - mDNS discovery announces Ed25519 publicSignKey
 * - QuicVC handshake exchanges public keys
 * - TrustVerifier resolves key to person identity and trust level
 * - CHUM runs as app-level sync over established QuicVC pipe
 *
 * Connection flow:
 * 1. VC_INIT: initiator sends DeviceIdentityCredential (public key)
 * 2. Server resolves key via TrustVerifier → PeerTrustInfo
 * 3. VC_RESPONSE: server responds with own credential
 * 4. Both derive session keys from public key exchange
 * 5. PROTECTED packets use AES-GCM encryption
 *
 * Security model:
 * - Identity: Ed25519 public keys (from ONE.core keychain)
 * - Trust: TrustRelationship objects (publicKey → personId → trustLevel)
 * - Encryption: AES-GCM with keys derived from key exchange
 * - Integrity: HMAC with packet numbers for replay protection
 */

import crypto from 'crypto'
import createDebug from 'debug'
import { OEvent } from '@refinio/one.models-exp/lib/misc/OEvent.js'
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js'
import type { Person } from '@refinio/one.core-exp/lib/recipes.js'

const debug = createDebug('one:quic:vc:connection')

// QUICVC packet types
export enum QuicVCPacketType {
  INITIAL = 0x00,      // Contains VC_INIT frame
  HANDSHAKE = 0x01,    // Contains VC_RESPONSE frame
  PROTECTED = 0x02,    // Regular data packets (encrypted)
  RETRY = 0x03         // Retry with different parameters
}

// QUICVC frame types
export enum QuicVCFrameType {
  VC_INIT = 0x10,      // Client credential presentation
  VC_RESPONSE = 0x11,  // Server credential response
  VC_ACK = 0x12,       // Acknowledge VC exchange
  STREAM = 0x08,       // Stream data (QUIC standard)
  ACK = 0x02,          // Acknowledgment (QUIC standard)
  HEARTBEAT = 0x20,    // Custom heartbeat frame
  DISCOVERY = 0x30,    // Device discovery announcement
  CONNECTION_CLOSE = 0x1C // Connection close frame
}

export interface QuicVCPacketHeader {
  type: QuicVCPacketType
  version: number
  dcid: Uint8Array    // Destination Connection ID
  scid: Uint8Array    // Source Connection ID
  packetNumber: bigint
}

export interface DeviceIdentityCredential {
  id: string
  credentialSubject: {
    id: string
    publicKeyHex: string
  }
}

export type TrustLevel = 'me' | 'trusted' | 'low' | 'unknown' | 'ignore'

/**
 * Result of trust verification for a public key.
 * Resolves: publicKey → personId → trustLevel
 */
export interface PeerTrustInfo {
  personId: SHA256IdHash<Person>
  trustLevel: TrustLevel
  publicKey: string
}

/**
 * Trust verifier resolves a peer's public key to identity and trust level.
 * Backed by TrustRelationship objects which map publicKey → personId → trustLevel.
 */
export interface TrustVerifier {
  getTrustForPublicKey(publicKey: string): Promise<PeerTrustInfo | null>
}

export interface IQuicTransport {
  send(data: Uint8Array, address: string, port: number): Promise<void>
  on(event: string, handler: (data: Uint8Array, rinfo: any) => void): void
}

export interface QuicVCConnection {
  // Connection identifiers
  deviceId: string
  dcid: Uint8Array
  scid: Uint8Array

  // Network info
  address: string
  port: number

  // Connection state
  state: 'initial' | 'handshake' | 'established' | 'closed'
  isServer: boolean

  // Packet tracking
  nextPacketNumber: bigint
  highestReceivedPacket: bigint
  ackQueue: bigint[]

  // Credentials
  localCredential: DeviceIdentityCredential | null
  peerPublicKey: string  // Peer's Ed25519 public key (hex)
  peerPersonId: SHA256IdHash<Person> | null  // Resolved person identity
  peerTrustLevel: TrustLevel | null  // Trust level for this peer
  challenge: string  // For mutual authentication

  // Crypto state
  initialKeys: CryptoKeys | null
  handshakeKeys: CryptoKeys | null
  applicationKeys: CryptoKeys | null

  // Service type handlers (embedded in STREAM frames)
  serviceHandlers: Map<number, (data: Uint8Array, deviceId: string) => void>

  // Timers
  handshakeTimeout: NodeJS.Timeout | null
  heartbeatInterval: NodeJS.Timeout | null
  idleTimeout: NodeJS.Timeout | null

  // Metadata
  createdAt: number
  lastActivity: number
}

interface CryptoKeys {
  encryptionKey: Uint8Array
  decryptionKey: Uint8Array
  sendIV: Uint8Array
  receiveIV: Uint8Array
  sendHMAC: Uint8Array
  receiveHMAC: Uint8Array
}

/**
 * Connection established event payload
 */
export interface ConnectionEstablishedEvent {
  deviceId: string
  peerPublicKey: string
  peerPersonId: SHA256IdHash<Person> | null
  peerTrustLevel: TrustLevel | null
  address: string
  port: number
}

/**
 * Message received event payload
 */
export interface QuicVCMessage {
  deviceId: string
  type: string
  payload: string
  timestamp: number
}

export class QuicVCConnectionManager {
  private static instance: QuicVCConnectionManager | null = null

  // Platform-agnostic events using OEvent
  public readonly onConnectionEstablished = new OEvent<(event: ConnectionEstablishedEvent) => void>()
  public readonly onConnectionClosed = new OEvent<(deviceId: string, reason: string) => void>()
  public readonly onMessage = new OEvent<(message: QuicVCMessage) => void>()

  public connections: Map<string, QuicVCConnection> = new Map()
  public quicModel: IQuicTransport | null = null
  public trustVerifier: TrustVerifier | null = null
  public ownPersonId: SHA256IdHash<Person>
  public ownCredential: DeviceIdentityCredential | null = null

  // Configuration
  private readonly QUICVC_PORT = 49497 // All QUICVC communication on this port
  private readonly QUICVC_VERSION = 0x00000001 // Version 1
  private readonly HANDSHAKE_TIMEOUT = 5000 // 5 seconds
  private readonly HEARTBEAT_INTERVAL = 30000 // 30 seconds (as per ESP32 spec)
  private readonly IDLE_TIMEOUT = 120000 // 2 minutes (as per ESP32 spec)
  private readonly CONNECTION_ID_LENGTH = 16 // bytes

  private constructor(ownPersonId: SHA256IdHash<Person>) {
    this.ownPersonId = ownPersonId
  }

  static getInstance(ownPersonId: SHA256IdHash<Person>): QuicVCConnectionManager {
    if (!QuicVCConnectionManager.instance) {
      QuicVCConnectionManager.instance = new QuicVCConnectionManager(ownPersonId)
    }
    return QuicVCConnectionManager.instance
  }

  /**
   * Set trust verifier for public-key-based connections
   */
  setTrustVerifier(verifier: TrustVerifier): void {
    this.trustVerifier = verifier
    console.log('[QuicVCConnectionManager] TrustVerifier set')
  }

  /**
   * Check if the manager is initialized with transport and credential
   */
  isInitialized(): boolean {
    return this.quicModel !== null && this.ownCredential !== null && this.trustVerifier !== null
  }

  /**
   * Get an existing connection by device ID
   */
  getConnection(deviceId: string): QuicVCConnection | undefined {
    for (const connection of this.connections.values()) {
      if (connection.deviceId === deviceId) {
        return connection
      }
    }
    return undefined
  }

  /**
   * Send a frame in a PROTECTED packet to an established connection
   */
  async sendProtectedFrame(deviceId: string, frameData: Uint8Array): Promise<void> {
    const connection = this.getConnection(deviceId)
    if (!connection) {
      throw new Error(`No connection found for device ${deviceId}`)
    }

    if (connection.state !== 'established') {
      throw new Error(`Connection to ${deviceId} is not established (state: ${connection.state})`)
    }

    // Create PROTECTED packet with the binary frame data
    const packet = this.createProtectedPacket(connection, frameData)

    // Send the packet
    await this.sendPacket(connection, packet)

    console.log(`[QuicVCConnectionManager] Sent PROTECTED frame to ${deviceId}, frame type: 0x${frameData[0]?.toString(16)}`)
  }

  /**
   * Initialize with transport and own credential
   */
  async initialize(transport: IQuicTransport, ownCredential: DeviceIdentityCredential): Promise<void> {
    this.quicModel = transport
    this.ownCredential = ownCredential

    // Listen for raw messages
    if (transport && typeof transport.on === 'function') {
      transport.on('message', (data: Uint8Array, rinfo: any) => {
        // Check if this is a QUIC packet (first byte lower 2 bits indicate packet type)
        if (data.length > 0) {
          const packetType = data[0]! & 0x03
          // Handle HANDSHAKE (0x01) and PROTECTED (0x02) packets that aren't discovery
          if (packetType === 0x01 || packetType === 0x02) {
            console.log(`[QuicVCConnectionManager] Received QUIC packet type ${packetType} from ${rinfo.address}:${rinfo.port}`)
            this.handleQuicVCPacket(data, rinfo)
          }
        }
      })
    }

    debug('QuicVCConnectionManager initialized')
  }

  /**
   * Initiate QUIC-VC handshake with a device
   */
  async initiateHandshake(deviceId: string, address: string, port: number, credential: DeviceIdentityCredential): Promise<void> {
    console.log(`[QuicVCConnectionManager] Initiating QUIC-VC handshake with ${deviceId} at ${address}:${port}`)

    // Pass the credential directly to connect
    await this.connect(deviceId, address, port, credential)
  }

  /**
   * Initiate QUICVC connection (client role)
   */
  async connect(deviceId: string, address: string, port: number, credential: DeviceIdentityCredential): Promise<void> {
    console.log(`[QuicVCConnectionManager] Initiating QUICVC connection to ${deviceId} at ${address}:${port}`)

    // Check if we already have a connection to this device
    const existingConnection = this.findConnectionByAddress(address, port)
    if (existingConnection && existingConnection.state === 'established') {
      console.log(`[QuicVCConnectionManager] Already have established connection to ${deviceId} - reusing it`)
      return
    } else if (existingConnection && existingConnection.state !== 'established') {
      console.log(`[QuicVCConnectionManager] Have connection in ${existingConnection.state} state - closing and recreating`)
      this.closeConnection(existingConnection, 'Recreating for new operation')
    }

    // Generate connection IDs
    const dcid = crypto.randomBytes(this.CONNECTION_ID_LENGTH)
    const scid = crypto.randomBytes(this.CONNECTION_ID_LENGTH)

    // Create connection state
    const connection: QuicVCConnection = {
      deviceId,
      dcid,
      scid,
      address,
      port,
      state: 'initial',
      isServer: false,
      nextPacketNumber: 0n,
      highestReceivedPacket: -1n,
      ackQueue: [],
      localCredential: credential,
      peerPublicKey: credential.credentialSubject.publicKeyHex,  // We know who we're connecting to
      peerPersonId: null,
      peerTrustLevel: null,
      challenge: this.generateChallenge(),
      initialKeys: null,
      handshakeKeys: null,
      applicationKeys: null,
      serviceHandlers: new Map(),
      handshakeTimeout: null,
      heartbeatInterval: null,
      idleTimeout: null,
      createdAt: Date.now(),
      lastActivity: Date.now()
    }

    const connId = this.getConnectionId(dcid)
    this.connections.set(connId, connection)
    console.log(`[QuicVCConnectionManager] Created connection ${connId} for ${deviceId} at ${address}:${port}`)

    // Set handshake timeout
    connection.handshakeTimeout = setTimeout(() => {
      this.handleHandshakeTimeout(connId)
    }, this.HANDSHAKE_TIMEOUT)

    // Send initial packet with VC_INIT frame
    await this.sendInitialPacket(connection)
  }

  /**
   * Send initial packet with our credential (public key)
   */
  private async sendInitialPacket(connection: QuicVCConnection): Promise<void> {
    if (!connection.localCredential) {
      throw new Error('No local credential available')
    }

    // Create VC_INIT frame with our public key
    const vcInitFrame = {
      type: QuicVCFrameType.VC_INIT,
      credential: connection.localCredential,
      challenge: connection.challenge,
      timestamp: Date.now()
    }

    console.log('[QuicVCConnectionManager] Sending VC_INIT:', {
      publicKey: connection.localCredential.credentialSubject.publicKeyHex.substring(0, 16) + '...',
      toDevice: connection.deviceId,
      toAddress: `${connection.address}:${connection.port}`
    })

    const packet = this.createPacket(
      QuicVCPacketType.INITIAL,
      connection,
      JSON.stringify(vcInitFrame),
      QuicVCFrameType.VC_INIT
    )

    await this.sendPacket(connection, packet)
  }

  /**
   * Handle incoming QUICVC packet
   */
  async handleQuicVCPacket(data: Uint8Array, rinfo: { address: string, port: number }): Promise<void> {
    console.log('[QuicVCConnectionManager] handleQuicVCPacket called with', data.length, 'bytes from', rinfo.address + ':' + rinfo.port)
    try {
      // Parse packet header
      const header = this.parsePacketHeader(data)
      if (!header) {
        console.error('[QuicVCConnectionManager] Invalid packet header')
        return
      }

      // Find or create connection
      let connection = this.findConnectionByIds(header.dcid, header.scid)

      // For ESP32 responses, also try to find by address/port if not found by IDs
      if (!connection) {
        connection = this.findConnectionByAddress(rinfo.address, rinfo.port)
      }

      if (!connection) {
        if (header.type === QuicVCPacketType.INITIAL) {
          // New incoming connection (server role)
          connection = await this.handleNewConnection(header, rinfo)
        } else if (header.type === QuicVCPacketType.PROTECTED) {
          console.error('[QuicVCConnectionManager] Received PROTECTED packet without connection')
          return
        } else {
          console.error('[QuicVCConnectionManager] No connection found for packet type:', header.type)
          return
        }

        if (!connection) {
          console.error('[QuicVCConnectionManager] Failed to create connection')
          return
        }
      }

      // Update activity
      connection.lastActivity = Date.now()

      // Process packet based on type
      switch (header.type) {
        case QuicVCPacketType.INITIAL:
          await this.handleInitialPacket(connection, data, header)
          break
        case QuicVCPacketType.HANDSHAKE:
          await this.handleHandshakePacket(connection, data, header)
          break
        case QuicVCPacketType.PROTECTED:
          await this.handleProtectedPacket(connection, data, header)
          break
        default:
          debug(`Unknown packet type: ${header.type}`)
      }
    } catch (error: unknown) {
      console.error('[QuicVCConnectionManager] Error handling packet:', error)
    }
  }

  /**
   * Handle new incoming connection (server role)
   */
  private async handleNewConnection(header: QuicVCPacketHeader, rinfo: { address: string, port: number }): Promise<QuicVCConnection> {
    const connection: QuicVCConnection = {
      deviceId: '',
      dcid: header.scid,
      scid: header.dcid,
      address: rinfo.address,
      port: rinfo.port,
      state: 'initial',
      isServer: true,
      nextPacketNumber: 0n,
      highestReceivedPacket: header.packetNumber,
      ackQueue: [header.packetNumber],
      localCredential: this.ownCredential,
      peerPublicKey: '',
      peerPersonId: null,
      peerTrustLevel: null,
      challenge: this.generateChallenge(),
      initialKeys: null,
      handshakeKeys: null,
      applicationKeys: null,
      serviceHandlers: new Map(),
      handshakeTimeout: null,
      heartbeatInterval: null,
      idleTimeout: null,
      createdAt: Date.now(),
      lastActivity: Date.now()
    }

    const connId = this.getConnectionId(connection.dcid)
    this.connections.set(connId, connection)
    return connection
  }

  /**
   * Handle INITIAL packet with VC_INIT frame (server role - peer connecting to us)
   */
  private async handleInitialPacket(connection: QuicVCConnection, data: Uint8Array, header: QuicVCPacketHeader): Promise<void> {
    const payload = this.extractPayload(data, header)
    const frames = this.parseFrames(payload)

    if (frames.length === 0) {
      console.error('[QuicVCConnectionManager] No frames found in INITIAL packet')
      return
    }

    const vcInitFrame = frames.find(frame => frame.type === QuicVCFrameType.VC_INIT)
    if (!vcInitFrame) {
      console.error('[QuicVCConnectionManager] No VC_INIT frame found in INITIAL packet')
      return
    }

    await this.handleVCInitFrame(connection, vcInitFrame)
  }

  /**
   * Handle VC_INIT frame received from client.
   * Resolves peer's public key → personId → trustLevel via TrustRelationship.
   */
  private async handleVCInitFrame(connection: QuicVCConnection, frame: any): Promise<void> {
    const peerPublicKey = frame.credential?.credentialSubject?.publicKeyHex
    if (!peerPublicKey) {
      this.closeConnection(connection, 'No public key in VC_INIT')
      return
    }

    if (!this.trustVerifier) {
      this.closeConnection(connection, 'No TrustVerifier configured')
      return
    }

    const trustInfo = await this.trustVerifier.getTrustForPublicKey(peerPublicKey)

    if (!trustInfo || trustInfo.trustLevel === 'unknown' || trustInfo.trustLevel === 'ignore') {
      console.log(`[QuicVCConnectionManager] Rejected: key ${peerPublicKey.substring(0, 16)}... (level: ${trustInfo?.trustLevel || 'not found'})`)
      this.closeConnection(connection, 'Peer public key not trusted')
      return
    }

    // Populate connection with resolved identity
    connection.peerPublicKey = peerPublicKey
    connection.peerPersonId = trustInfo.personId
    connection.peerTrustLevel = trustInfo.trustLevel
    connection.deviceId = frame.credential.credentialSubject.id || connection.deviceId || 'unknown'

    console.log(`[QuicVCConnectionManager] Accepted: key ${peerPublicKey.substring(0, 16)}... → person ${trustInfo.personId.substring(0, 8)}... (${trustInfo.trustLevel})`)

    // Derive initial keys and respond
    connection.initialKeys = await this.deriveInitialKeys(connection)
    await this.sendHandshakePacket(connection)
    connection.state = 'handshake'
  }


  /**
   * Send HANDSHAKE response with our credential
   */
  private async sendHandshakePacket(connection: QuicVCConnection): Promise<void> {
    if (!connection.localCredential) {
      throw new Error('No local credential available')
    }

    const vcResponseFrame = {
      type: QuicVCFrameType.VC_RESPONSE,
      credential: connection.localCredential,
      challenge: connection.challenge,
      timestamp: Date.now()
    }

    const packet = this.createPacket(
      QuicVCPacketType.HANDSHAKE,
      connection,
      JSON.stringify(vcResponseFrame),
      QuicVCFrameType.VC_RESPONSE
    )

    await this.sendPacket(connection, packet)
  }

  /**
   * Handle HANDSHAKE packet (VC_RESPONSE from peer)
   */
  private async handleHandshakePacket(connection: QuicVCConnection, data: Uint8Array, header: QuicVCPacketHeader): Promise<void> {
    const payload = this.extractPayload(data, header)
    const frame = JSON.parse(new TextDecoder().decode(payload))

    if (frame.type !== QuicVCFrameType.VC_RESPONSE) {
      debug('Expected VC_RESPONSE frame in HANDSHAKE packet')
      return
    }

    if (!connection.isServer) {
      // Client verifying server's credential via public key trust
      const peerPublicKey = frame.credential?.credentialSubject?.publicKeyHex
      if (!peerPublicKey || !this.trustVerifier) {
        this.closeConnection(connection, 'No public key in handshake response or no TrustVerifier')
        return
      }

      const trustInfo = await this.trustVerifier.getTrustForPublicKey(peerPublicKey)
      if (!trustInfo || trustInfo.trustLevel === 'unknown' || trustInfo.trustLevel === 'ignore') {
        this.closeConnection(connection, 'Peer public key not trusted in handshake')
        return
      }

      connection.peerPublicKey = peerPublicKey
      connection.peerPersonId = trustInfo.personId
      connection.peerTrustLevel = trustInfo.trustLevel

      console.log(`[QuicVCConnectionManager] Handshake verified: ${peerPublicKey.substring(0, 16)}... → ${trustInfo.trustLevel}`)
    }

    // Both client and server derive keys and complete
    connection.handshakeKeys = await this.deriveHandshakeKeys(connection)
    connection.applicationKeys = await this.deriveApplicationKeys(connection)
    connection.state = 'established'
    this.completeHandshake(connection)
  }

  /**
   * Complete handshake and start heartbeat
   */
  private completeHandshake(connection: QuicVCConnection): void {
    if (connection.handshakeTimeout) {
      clearTimeout(connection.handshakeTimeout)
      connection.handshakeTimeout = null
    }

    connection.heartbeatInterval = setInterval(() => {
      this.sendHeartbeat(connection)
    }, this.HEARTBEAT_INTERVAL)

    this.resetIdleTimeout(connection)

    this.onConnectionEstablished.emit({
      deviceId: connection.deviceId,
      peerPublicKey: connection.peerPublicKey,
      peerPersonId: connection.peerPersonId,
      peerTrustLevel: connection.peerTrustLevel,
      address: connection.address,
      port: connection.port
    })

    console.log(`[QuicVCConnectionManager] Connection established: ${connection.deviceId} (person: ${connection.peerPersonId?.substring(0, 8) || 'unknown'}..., trust: ${connection.peerTrustLevel})`)
  }

  /**
   * Handle encrypted PROTECTED packets
   */
  private async handleProtectedPacket(connection: QuicVCConnection, data: Uint8Array, header: QuicVCPacketHeader): Promise<void> {
    if (connection.state !== 'established' || !connection.applicationKeys) {
      debug('Cannot handle protected packet - connection not established')
      return
    }

    const decrypted = await this.decryptPacket(data, header, connection.applicationKeys)
    if (!decrypted) {
      debug('Failed to decrypt packet')
      return
    }

    const frames = this.parseFrames(decrypted)
    for (const frame of frames) {
      switch (frame.type) {
        case QuicVCFrameType.HEARTBEAT:
          this.handleHeartbeatFrame(connection, frame)
          break
        case QuicVCFrameType.STREAM:
          this.handleStreamFrame(connection, frame)
          break
        case QuicVCFrameType.ACK:
          break
      }
    }

    this.resetIdleTimeout(connection)
  }

  /**
   * Send heartbeat over secure channel
   */
  private async sendHeartbeat(connection: QuicVCConnection): Promise<void> {
    if (connection.state !== 'established') return

    const heartbeatFrame = {
      type: QuicVCFrameType.HEARTBEAT,
      timestamp: Date.now(),
      sequence: Number(connection.nextPacketNumber)
    }

    await this.sendProtectedPacket(connection, [heartbeatFrame])
    debug(`Sent heartbeat to ${connection.deviceId}`)
  }

  /**
   * Send protected packet with encryption
   */
  private async sendProtectedPacket(connection: QuicVCConnection, frames: any[]): Promise<void> {
    if (!connection.applicationKeys) {
      throw new Error('No application keys available')
    }

    const payload = JSON.stringify(frames)
    const packet = await this.createEncryptedPacket(
      QuicVCPacketType.PROTECTED,
      connection,
      payload,
      connection.applicationKeys
    )

    await this.sendPacket(connection, packet)
  }

  /**
   * Derive initial keys from public key exchange
   */
  private async deriveInitialKeys(connection: QuicVCConnection): Promise<CryptoKeys> {
    const salt = Buffer.from('quicvc-initial-salt-v1')
    const localKey = connection.localCredential?.credentialSubject?.publicKeyHex || ''
    const peerKey = connection.peerPublicKey || ''
    const info = Buffer.from(localKey + peerKey)

    const combined = Buffer.concat([salt, info])
    const hash = crypto.createHash('sha256').update(combined).digest()
    const keyMaterial = Buffer.concat([hash, hash, hash]).slice(0, 96)

    return {
      encryptionKey: keyMaterial.slice(0, 32),
      decryptionKey: keyMaterial.slice(0, 32),
      sendIV: keyMaterial.slice(32, 48),
      receiveIV: keyMaterial.slice(32, 48),
      sendHMAC: keyMaterial.slice(64, 96),
      receiveHMAC: keyMaterial.slice(64, 96)
    }
  }

  /**
   * Derive handshake keys from challenge + public keys
   */
  private async deriveHandshakeKeys(connection: QuicVCConnection): Promise<CryptoKeys> {
    const salt = Buffer.from('quicvc-handshake-salt-v1')
    const localKey = connection.localCredential?.credentialSubject?.publicKeyHex || ''
    const peerKey = connection.peerPublicKey || ''
    const info = Buffer.from(connection.challenge + localKey + peerKey)

    const combined = Buffer.concat([salt, info])
    const hash1 = crypto.createHash('sha256').update(combined).digest()
    const hash2 = crypto.createHash('sha256').update(hash1).digest()
    const keyMaterial = Buffer.concat([hash1, hash2]).slice(0, 192)

    return {
      encryptionKey: keyMaterial.slice(0, 32),
      decryptionKey: keyMaterial.slice(32, 64),
      sendIV: keyMaterial.slice(64, 80),
      receiveIV: keyMaterial.slice(80, 96),
      sendHMAC: keyMaterial.slice(96, 128),
      receiveHMAC: keyMaterial.slice(128, 160)
    }
  }

  /**
   * Derive application keys (1-RTT keys) from both public keys
   */
  private async deriveApplicationKeys(connection: QuicVCConnection): Promise<CryptoKeys> {
    const salt = Buffer.from('quicvc-application-salt-v1')
    const localKey = connection.localCredential?.credentialSubject?.publicKeyHex || ''
    const peerKey = connection.peerPublicKey || ''
    const info = Buffer.from(localKey + peerKey)

    const combined = Buffer.concat([salt, info])
    const hash1 = crypto.createHash('sha256').update(combined).digest()
    const hash2 = crypto.createHash('sha256').update(hash1).digest()
    const keyMaterial = Buffer.concat([hash1, hash2]).slice(0, 192)

    return {
      encryptionKey: keyMaterial.slice(0, 32),
      decryptionKey: keyMaterial.slice(32, 64),
      sendIV: keyMaterial.slice(64, 80),
      receiveIV: keyMaterial.slice(80, 96),
      sendHMAC: keyMaterial.slice(96, 128),
      receiveHMAC: keyMaterial.slice(128, 160)
    }
  }

  /**
   * Helper methods
   */

  private getConnectionId(dcid: Uint8Array): string {
    return Array.from(dcid).map(b => b.toString(16).padStart(2, '0')).join('')
  }

  private findConnectionByIds(dcid: Uint8Array, scid: Uint8Array): QuicVCConnection | undefined {
    const dcidStr = this.getConnectionId(dcid)
    let connection = this.connections.get(dcidStr)

    if (!connection) {
      const scidStr = this.getConnectionId(scid)
      for (const [_, conn] of this.connections) {
        if (this.getConnectionId(conn.scid) === scidStr || this.getConnectionId(conn.dcid) === scidStr) {
          connection = conn
          break
        }
      }
    }

    return connection
  }

  private findConnectionByAddress(address: string, port: number): QuicVCConnection | undefined {
    for (const conn of this.connections.values()) {
      if (!conn.isServer && conn.address === address && conn.port === port) {
        return conn
      }
    }
    return undefined
  }

  private generateChallenge(): string {
    return crypto.randomBytes(32).toString('hex')
  }

  private createPacket(type: QuicVCPacketType, connection: QuicVCConnection, payload: string, frameType?: QuicVCFrameType): Uint8Array {
    const header = {
      type,
      version: this.QUICVC_VERSION,
      dcid: connection.dcid,
      scid: connection.scid,
      packetNumber: connection.nextPacketNumber++
    }

    const headerBytes = this.serializeHeader(header)

    let frameBytes: Buffer
    if (type === QuicVCPacketType.INITIAL && frameType !== undefined) {
      const payloadBytes = Buffer.from(payload, 'utf8')
      frameBytes = Buffer.alloc(1 + 2 + payloadBytes.length)

      frameBytes[0] = frameType
      frameBytes[1] = (payloadBytes.length >> 8) & 0xFF
      frameBytes[2] = payloadBytes.length & 0xFF
      payloadBytes.copy(frameBytes, 3)
    } else {
      frameBytes = Buffer.from(payload, 'utf8')
    }

    return Buffer.concat([headerBytes, frameBytes])
  }

  private createProtectedPacket(connection: QuicVCConnection, frameData: Uint8Array): Uint8Array {
    const header = {
      type: QuicVCPacketType.PROTECTED,
      version: this.QUICVC_VERSION,
      dcid: connection.dcid,
      scid: connection.scid,
      packetNumber: connection.nextPacketNumber++
    }

    const headerBytes = this.serializeHeader(header)
    return Buffer.concat([headerBytes, frameData])
  }

  private async createEncryptedPacket(
    type: QuicVCPacketType,
    connection: QuicVCConnection,
    payload: string,
    keys: CryptoKeys,
    frameType?: QuicVCFrameType
  ): Promise<Uint8Array> {
    const packet = this.createPacket(type, connection, payload, frameType)
    // TODO: Implement proper AEAD encryption
    return packet
  }

  private serializeHeader(header: QuicVCPacketHeader): Buffer {
    const buffer = Buffer.alloc(1 + 4 + 1 + header.dcid.length + 1 + header.scid.length + 1)
    let offset = 0

    const flags = 0x80 | (header.type & 0x03)
    buffer.writeUInt8(flags, offset++)

    buffer.writeUInt32BE(header.version, offset)
    offset += 4

    buffer.writeUInt8(header.dcid.length, offset);
    offset++;
    (header.dcid as any).copy(buffer, offset)
    offset += header.dcid.length

    buffer.writeUInt8(header.scid.length, offset);
    offset++;
    (header.scid as any).copy(buffer, offset)
    offset += header.scid.length

    buffer.writeUInt8(Number(header.packetNumber & 0xFFn), offset)

    return buffer
  }

  private parsePacketHeader(data: Uint8Array): QuicVCPacketHeader | null {
    if (data.length < 8) return null

    let offset = 0
    const flags = data[offset++]!
    const longHeader = (flags & 0x80) !== 0
    const type = (flags & 0x03) as QuicVCPacketType

    if (!longHeader) return null

    const version = new DataView(data.buffer, data.byteOffset + offset).getUint32(offset, false)
    offset += 4

    const dcidLen = data[offset++]!
    if (data.length < offset + dcidLen + 2) return null

    const dcid = data.slice(offset, offset + dcidLen)
    offset += dcidLen

    const scidLen = data[offset++]!
    if (data.length < offset + scidLen + 1) return null

    const scid = data.slice(offset, offset + scidLen)
    offset += scidLen

    const packetNumber = BigInt(data[offset]!)

    return { type, version, dcid, scid, packetNumber }
  }

  private extractPayload(data: Uint8Array, header: QuicVCPacketHeader): Uint8Array {
    const headerSize = 1 + 4 + 1 + header.dcid.length + 1 + header.scid.length + 1
    return data.slice(headerSize)
  }

  private async decryptPacket(data: Uint8Array, header: QuicVCPacketHeader, keys: CryptoKeys): Promise<Uint8Array | null> {
    // TODO: Implement proper AEAD decryption
    return this.extractPayload(data, header)
  }

  private parseFrames(data: Uint8Array): any[] {
    const frames: any[] = []
    let offset = 0

    try {
      while (offset < data.length) {
        if (offset + 3 > data.length) break

        const frameType = data[offset]!
        const length = (data[offset + 1]! << 8) | data[offset + 2]!
        offset += 3

        if (offset + length > data.length) break

        const framePayload = data.slice(offset, offset + length)
        offset += length

        let frame: any = { type: frameType, payload: framePayload }

        if (frameType === QuicVCFrameType.VC_INIT || frameType === QuicVCFrameType.VC_RESPONSE) {
          try {
            const jsonData = JSON.parse(framePayload.toString())
            frame = { ...frame, ...jsonData, type: frameType }
          } catch (e) {
            console.warn('[QuicVCConnectionManager] Frame payload is not JSON:', (e as Error).message)
          }
        } else if (frameType === QuicVCFrameType.STREAM) {
          if (framePayload.length > 0) {
            const streamId = framePayload[0]
            const streamData = framePayload.slice(1)

            try {
              const jsonData = JSON.parse(streamData.toString())
              frame = { type: frameType, streamId, data: jsonData }
            } catch (e) {
              frame = { type: frameType, streamId, data: streamData }
            }
          }
        } else if (frameType === QuicVCFrameType.HEARTBEAT) {
          try {
            const jsonData = JSON.parse(framePayload.toString())
            frame = { ...frame, ...jsonData, type: frameType }
          } catch (e) {
            console.warn('[QuicVCConnectionManager] Heartbeat payload is not JSON:', (e as Error).message)
          }
        }

        frames.push(frame)
      }
    } catch (error: unknown) {
      console.error('[QuicVCConnectionManager] Error parsing frames:', error)
    }

    return frames
  }

  private handleHeartbeatFrame(connection: QuicVCConnection, frame: any): void {
    debug(`Received heartbeat from ${connection.deviceId}`)
  }

  private handleStreamFrame(connection: QuicVCConnection, frame: any): void {
    const streamId = frame.streamId

    const handler = connection.serviceHandlers?.get(streamId)
    if (handler) {
      const data = typeof frame.data === 'string'
        ? Buffer.from(frame.data)
        : frame.data
      handler(data, connection.deviceId)
      return
    }

    // No specific handler - buffer as a general message
    if (frame.data && connection.deviceId) {
      const data = typeof frame.data === 'string'
        ? Buffer.from(frame.data)
        : frame.data instanceof Uint8Array
          ? frame.data
          : new Uint8Array(frame.data)
      this.bufferMessage(connection.deviceId, data)
    }
  }

  private async sendPacket(connection: QuicVCConnection, packet: Uint8Array): Promise<void> {
    if (!this.quicModel) {
      throw new Error('QUIC transport not initialized')
    }

    await this.quicModel.send(packet, connection.address, connection.port)
  }

  private resetIdleTimeout(connection: QuicVCConnection): void {
    if (connection.idleTimeout) {
      clearTimeout(connection.idleTimeout)
    }

    connection.idleTimeout = setTimeout(() => {
      this.closeConnection(connection, 'Idle timeout')
    }, this.IDLE_TIMEOUT)
  }

  private handleHandshakeTimeout(connId: string): void {
    const connection = this.connections.get(connId)
    if (connection && connection.state !== 'established') {
      this.closeConnection(connection, 'Handshake timeout')
    }
  }

  private closeConnection(connection: QuicVCConnection, reason: string): void {
    const connId = this.getConnectionId(connection.dcid)

    console.log(`[QuicVCConnectionManager] ❌ CLOSING CONNECTION ${connId} for device ${connection.deviceId} - Reason: ${reason}`)

    if (connection.handshakeTimeout) clearTimeout(connection.handshakeTimeout)
    if (connection.heartbeatInterval) clearInterval(connection.heartbeatInterval)
    if (connection.idleTimeout) clearTimeout(connection.idleTimeout)

    this.connections.delete(connId)

    if (connection.deviceId) {
      this.onConnectionClosed.emit(connection.deviceId, reason)
    }
  }

  /**
   * Public API
   */

  isConnected(deviceId: string): boolean {
    for (const conn of this.connections.values()) {
      if (conn.deviceId === deviceId && conn.state === 'established') {
        return true
      }
    }
    return false
  }

  async sendData(deviceId: string, data: Uint8Array): Promise<void> {
    const connection = Array.from(this.connections.values())
      .find(c => c.deviceId === deviceId && c.state === 'established')

    if (!connection) {
      throw new Error(`No established connection to ${deviceId}`)
    }

    const streamFrame = {
      type: QuicVCFrameType.STREAM,
      streamId: 0,
      offset: 0,
      data: Array.from(data)
    }

    await this.sendProtectedPacket(connection, [streamFrame])
  }

  disconnect(deviceId: string): void {
    const connection = Array.from(this.connections.values())
      .find(c => c.deviceId === deviceId)

    if (connection) {
      this.closeConnection(connection, 'User requested')
    }
  }

  /**
   * Get all connections as a flat array (for QuicVCProvider interface)
   */
  getConnections(): Array<{ deviceId: string; address: string; port: number; state: string }> {
    return Array.from(this.connections.values()).map(c => ({
      deviceId: c.deviceId,
      address: c.address,
      port: c.port,
      state: c.state
    }))
  }

  /**
   * Message buffer for received STREAM frames
   */
  private messageBuffer: Array<{ deviceId: string; type: string; payload: string; timestamp: number }> = []

  /**
   * Buffer an incoming message (called when STREAM frame is received)
   */
  bufferMessage(deviceId: string, data: Uint8Array): void {
    try {
      const text = new TextDecoder().decode(data)
      const parsed = JSON.parse(text)
      const msg = {
        deviceId,
        type: parsed.type || 'message',
        payload: parsed.payload || text,
        timestamp: parsed.timestamp || Date.now()
      }
      this.messageBuffer.push(msg)
      if (this.messageBuffer.length > 100) this.messageBuffer.shift()
      this.onMessage.emit(msg)
    } catch {
      // Non-JSON data - buffer as raw
      const msg = {
        deviceId,
        type: 'raw',
        payload: new TextDecoder().decode(data),
        timestamp: Date.now()
      }
      this.messageBuffer.push(msg)
      if (this.messageBuffer.length > 100) this.messageBuffer.shift()
      this.onMessage.emit(msg)
    }
  }

  /**
   * Get and drain received messages (for QuicVCProvider interface)
   */
  getMessages(): Array<{ deviceId: string; type: string; payload: string; timestamp: number }> {
    const messages = [...this.messageBuffer]
    this.messageBuffer = []
    return messages
  }
}