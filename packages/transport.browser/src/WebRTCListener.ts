import { EventEmitter } from 'events'
import type { Listener, Connection, SignalingChannel, TransportAddress, ListenOptions, SignalingMessage } from '@refinio/transport.core'
import { TransportError, TransportErrorCode } from '@refinio/transport.core'
import { WebRTCConnection } from './WebRTCConnection.js'
import { getIceServers } from './ice-config.js'

/**
 * WebRTC listener for incoming connections
 */
export class WebRTCListener extends EventEmitter implements Listener {
  public readonly address: TransportAddress
  private closed = false
  private pendingConnections = new Map<string, RTCPeerConnection>()
  private signalHandler?: (from: TransportAddress, signal: SignalingMessage) => void

  constructor(
    private signaling: SignalingChannel,
    options?: ListenOptions
  ) {
    super()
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
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.signaling.sendSignal(from, {
          type: 'ice-candidate',
          payload: event.candidate.toJSON(),
          timestamp: Date.now()
        }).catch(err => this.emit('error', err))
      }
    }

    // Wait for data channel from remote
    pc.ondatachannel = (event: RTCDataChannelEvent) => {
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
