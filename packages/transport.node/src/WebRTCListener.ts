import { EventEmitter } from 'events'
import type { Listener, Connection, SignalingChannel, TransportAddress, ListenOptions, SignalingMessage } from '@refinio/transport.core'
import { TransportError, TransportErrorCode } from '@refinio/transport.core'
import { WebRTCConnection } from './WebRTCConnection.js'
import { getIceServers } from './ice-config.js'
import { createRequire } from 'module'

// Lazy load wrtc - it may not be available in bundled apps
// Skip entirely in Electron: the native .node addon crashes the process on Windows
// before the try-catch can handle it (hard native crash, exit code 127)
let RTCPeerConnection: any = null
let RTCIceCandidate: any = null
let wrtcAvailable = false

const isElectron = typeof process !== 'undefined' && process.versions && !!process.versions.electron
if (!isElectron) {
  try {
    const require = createRequire(import.meta.url)
    const wrtc = require('@roamhq/wrtc')
    RTCPeerConnection = wrtc.RTCPeerConnection
    RTCIceCandidate = wrtc.RTCIceCandidate
    wrtcAvailable = true
  } catch {
    // Already warned in WebRTCTransport.ts
  }
}

/**
 * WebRTC listener for incoming connections
 */
export class WebRTCListener extends EventEmitter implements Listener {
  public readonly address: TransportAddress
  private closed = false
  private pendingConnections = new Map<string, any>()
  private signalHandler?: (from: TransportAddress, signal: SignalingMessage) => void

  constructor(
    private signaling: SignalingChannel,
    options?: ListenOptions
  ) {
    super()
    if (!wrtcAvailable) {
      throw new TransportError(
        'WebRTC not available: @roamhq/wrtc module not found. WebRTC transport is disabled in bundled apps.',
        TransportErrorCode.CONNECTION_REFUSED
      )
    }
    this.address = {
      host: '0.0.0.0',
      port: options?.port ?? 0,
      protocol: 'webrtc'
    }
    this.setupSignalingHandler()
  }

  private setupSignalingHandler(): void {
    this.signalHandler = async (from: TransportAddress, signal: SignalingMessage) => {
      if (this.closed) return

      try {
        if (signal.type === 'offer') {
          await this.handleIncomingOffer(from, signal)
        } else if (signal.type === 'ice-candidate') {
          await this.handleIceCandidate(from, signal)
        }
      } catch (err) {
        this.emit('error', err instanceof Error ? err : new Error(String(err)))
      }
    }

    this.signaling.onSignal(this.signalHandler)
  }

  private async handleIncomingOffer(
    from: TransportAddress,
    signal: SignalingMessage
  ): Promise<void> {
    const pc = new RTCPeerConnection({
      iceServers: getIceServers()
    })

    const key = `${from.host}:${from.port}`
    this.pendingConnections.set(key, pc)

    // Set remote description (offer)
    await pc.setRemoteDescription({
      type: 'offer',
      sdp: signal.payload as string
    })

    // Create and send answer
    const answer = await pc.createAnswer()
    await pc.setLocalDescription(answer)

    await this.signaling.sendSignal(from, {
      type: 'answer',
      payload: answer.sdp!,
      timestamp: Date.now()
    })

    // Setup ICE candidate exchange
    pc.onicecandidate = (event: any) => {
      if (event.candidate) {
        this.signaling.sendSignal(from, {
          type: 'ice-candidate',
          payload: event.candidate.toJSON(),
          timestamp: Date.now()
        }).catch(err => this.emit('error', err))
      }
    }

    // Wait for data channel from remote
    pc.ondatachannel = (event: any) => {
      const channel = event.channel
      channel.onopen = () => {
        this.pendingConnections.delete(key)
        const connection = new WebRTCConnection(
          pc,
          channel,
          from,
          this.address
        )
        this.emit('connection', connection)
      }
    }
  }

  private async handleIceCandidate(
    from: TransportAddress,
    signal: SignalingMessage
  ): Promise<void> {
    const key = `${from.host}:${from.port}`
    const pc = this.pendingConnections.get(key)

    if (pc && signal.payload) {
      await pc.addIceCandidate(new RTCIceCandidate(signal.payload as any))
    }
  }

  async close(): Promise<void> {
    if (this.closed) return

    this.closed = true

    // Close all pending connections
    for (const pc of this.pendingConnections.values()) {
      pc.close()
    }
    this.pendingConnections.clear()

    this.removeAllListeners()
  }

  // EventEmitter type safety
  on(event: 'connection', listener: (connection: Connection) => void): this
  on(event: 'error', listener: (error: Error) => void): this
  on(event: string, listener: (...args: any[]) => void): this {
    return super.on(event, listener)
  }

  once(event: 'connection', listener: (connection: Connection) => void): this
  once(event: 'error', listener: (error: Error) => void): this
  once(event: string, listener: (...args: any[]) => void): this {
    return super.once(event, listener)
  }
}
