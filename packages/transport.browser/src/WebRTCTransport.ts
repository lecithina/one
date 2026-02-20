import type { Transport, Connection, Listener, SignalingChannel, TransportAddress, TransportCredentials, ListenOptions, SignalingMessage } from '@refinio/transport.core'
import { TransportError, TransportErrorCode } from '@refinio/transport.core'
import { WebRTCConnection } from './WebRTCConnection.js'
import { WebRTCListener } from './WebRTCListener.js'
import { getIceServers } from './ice-config.js'

/**
 * WebRTC transport implementation for browser
 */
export class WebRTCTransport implements Transport {
  readonly type = 'webrtc' as const

  constructor(private signaling: SignalingChannel) {}

  async connect(
    address: TransportAddress,
    credentials?: TransportCredentials
  ): Promise<Connection> {
    // Validate address
    if (!address.host) {
      throw new TransportError(
        'Invalid address: host required',
        TransportErrorCode.INVALID_ADDRESS,
        address
      )
    }

    const iceServers = getIceServers(credentials)
    const pc = new RTCPeerConnection({ iceServers })

    try {
      // Create data channel
      const channel = pc.createDataChannel('transport', {
        ordered: true,
        maxRetransmits: 3
      })

      // Setup ICE candidate exchange
      const iceCandidates: RTCIceCandidate[] = []
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          this.signaling.sendSignal(address, {
            type: 'ice-candidate',
            payload: event.candidate.toJSON(),
            timestamp: Date.now()
          }).catch(err => console.error('Failed to send ICE candidate:', err))
        }
      }

      // Generate and send offer
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)

      await this.signaling.sendSignal(address, {
        type: 'offer',
        payload: offer.sdp!,
        timestamp: Date.now()
      })

      // Wait for answer
      const answer = await this.waitForSignal(address, 'answer', 30000)
      await pc.setRemoteDescription({
        type: 'answer',
        sdp: answer.payload as string
      })

      // Handle incoming ICE candidates
      this.setupIceCandidateHandler(address, pc)

      // Wait for channel to open
      await this.waitForChannelOpen(channel, 30000)

      const localAddress: TransportAddress = {
        host: 'local',
        port: 0,
        protocol: 'webrtc'
      }

      return new WebRTCConnection(pc, channel, address, localAddress)
    } catch (err) {
      pc.close()
      if (err instanceof TransportError) throw err
      throw new TransportError(
        `Connection failed: ${err instanceof Error ? err.message : 'unknown'}`,
        TransportErrorCode.CONNECTION_REFUSED,
        address
      )
    }
  }

  async listen(options?: ListenOptions): Promise<Listener> {
    return new WebRTCListener(this.signaling, options)
  }

  // No sendDatagram - WebRTC doesn't support connectionless

  private async waitForSignal(
    from: TransportAddress,
    type: string,
    timeout: number
  ): Promise<SignalingMessage> {
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        cleanup()
        reject(new TransportError(
          `Signal timeout waiting for ${type}`,
          TransportErrorCode.TIMEOUT
        ))
      }, timeout)

      const handler = (fromAddr: TransportAddress, signal: SignalingMessage) => {
        if (fromAddr.host === from.host && signal.type === type) {
          cleanup()
          resolve(signal)
        }
      }

      const cleanup = () => {
        clearTimeout(timeoutId)
        // Note: Can't remove specific handler, would need signaling channel enhancement
      }

      this.signaling.onSignal(handler)
    })
  }

  private setupIceCandidateHandler(
    from: TransportAddress,
    pc: RTCPeerConnection
  ): void {
    this.signaling.onSignal(async (fromAddr: TransportAddress, signal: SignalingMessage) => {
      if (fromAddr.host === from.host && signal.type === 'ice-candidate' && signal.payload) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(signal.payload as any))
        } catch (err) {
          console.error('Failed to add ICE candidate:', err)
        }
      }
    })
  }

  private async waitForChannelOpen(
    channel: RTCDataChannel,
    timeout: number
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      if (channel.readyState === 'open') {
        resolve()
        return
      }

      const timeoutId = setTimeout(() => {
        cleanup()
        reject(new TransportError(
          'Channel open timeout',
          TransportErrorCode.TIMEOUT
        ))
      }, timeout)

      const onOpen = () => {
        cleanup()
        resolve()
      }

      const onError = (err: Event) => {
        cleanup()
        reject(new TransportError(
          'Channel failed to open',
          TransportErrorCode.CONNECTION_REFUSED
        ))
      }

      const cleanup = () => {
        clearTimeout(timeoutId)
        channel.removeEventListener('open', onOpen)
        channel.removeEventListener('error', onError)
      }

      channel.addEventListener('open', onOpen)
      channel.addEventListener('error', onError)
    })
  }
}
