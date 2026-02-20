import type {
  TransportPlan,
  WebRTCInviteResult,
  WebRTCAcceptResult,
  CreateWebRTCInviteOptions,
  Connection
} from '@refinio/transport.core'
import { URLSignalingChannel } from '@refinio/transport.core'
import { WebRTCTransport } from '../WebRTCTransport.js'
import { WebRTCListener } from '../WebRTCListener.js'

interface PendingInvite {
  signalingChannel: URLSignalingChannel
  transport: WebRTCTransport
  listener: WebRTCListener
  resolve: (connection: Connection) => void
  reject: (error: Error) => void
}

/**
 * Helper to add timeout to promises
 */
const withTimeout = <T>(promise: Promise<T>, ms: number, label: string): Promise<T> => {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timeout after ${ms}ms`)), ms)
    )
  ])
}

/**
 * Node.js implementation of TransportPlan
 */
export class TransportPlanImpl implements TransportPlan {
  private pendingInvites = new Map<string, PendingInvite>()
  private activeConnections = new Map<string, Connection>()

  async createWebRTCInvite(options?: CreateWebRTCInviteOptions): Promise<WebRTCInviteResult> {
    const signalingChannel = new URLSignalingChannel({
      baseUrl: options?.baseUrl
    })
    const sessionId = signalingChannel.getSessionId()

    // Create transport and listener
    const transport = new WebRTCTransport(signalingChannel)
    const listener = await transport.listen() as WebRTCListener

    // Promise that resolves when connection is established
    let resolveConnection: (conn: Connection) => void
    let rejectConnection: (err: Error) => void
    const connectionPromise = new Promise<Connection>((resolve, reject) => {
      resolveConnection = resolve
      rejectConnection = reject
    })

    // Store pending invite
    this.pendingInvites.set(sessionId, {
      signalingChannel,
      transport,
      listener,
      resolve: resolveConnection!,
      reject: rejectConnection!
    })

    // Listen for incoming connection (after answer received)
    listener.on('connection', (conn: Connection) => {
      this.activeConnections.set(sessionId, conn)
      this.pendingInvites.delete(sessionId)
      resolveConnection!(conn)
    })

    listener.on('error', (err: Error) => {
      this.pendingInvites.delete(sessionId)
      rejectConnection!(err)
    })

    // Capture the offer URL when it's ready
    const offerPromise = new Promise<string>((resolve) => {
      signalingChannel.onURLReady((url, signal) => {
        if (signal.type === 'offer') {
          resolve(url)
        }
      })
    })

    // Initiate connection (generates offer)
    const targetAddress = { host: 'peer', port: 0, protocol: 'webrtc' as const }
    transport.connect(targetAddress).catch(() => {
      // Connection attempt fails initially - actual connection happens via listener after answer
    })

    // Wait for offer URL properly
    const offerUrl = await offerPromise

    return {
      url: offerUrl,
      sessionId,
      completeWithAnswer: async (answerUrl: string): Promise<Connection> => {
        const pending = this.pendingInvites.get(sessionId)
        if (!pending) {
          throw new Error('Invite expired or already completed')
        }
        // Receive the answer URL - triggers signaling
        pending.signalingChannel.receiveURL(answerUrl)
        return connectionPromise
      },
      cancel: () => {
        const pending = this.pendingInvites.get(sessionId)
        if (pending) {
          pending.listener.close()
          pending.reject(new Error('Invite cancelled'))
          this.pendingInvites.delete(sessionId)
        }
      }
    }
  }

  async acceptWebRTCInvite(offerUrl: string): Promise<WebRTCAcceptResult> {
    const signalingChannel = new URLSignalingChannel()

    // Decode offer from URL
    const offerData = signalingChannel.decodeURL(offerUrl)
    if (!offerData || offerData.signal.type !== 'offer') {
      throw new Error('Invalid offer URL')
    }

    // Create transport
    const transport = new WebRTCTransport(signalingChannel)
    const listener = await transport.listen() as WebRTCListener

    // Capture answer URL when generated
    let answerUrl: string | undefined
    const answerPromise = new Promise<string>((resolve) => {
      signalingChannel.onURLReady((url, signal) => {
        if (signal.type === 'answer') {
          answerUrl = url
          resolve(url)
        }
      })
    })

    // Wait for connection
    const connectionPromise = new Promise<Connection>((resolve, reject) => {
      listener.on('connection', resolve)
      listener.on('error', reject)
    })

    // Process the offer - this triggers answer generation
    signalingChannel.receiveURL(offerUrl)

    // Wait for answer to be generated
    const finalAnswerUrl = await withTimeout(answerPromise, 30000, 'Answer generation')

    // Wait for connection to establish
    const connection = await withTimeout(connectionPromise, 30000, 'Connection establishment')

    const sessionId = signalingChannel.getSessionId()
    this.activeConnections.set(sessionId, connection)

    return {
      answerUrl: finalAnswerUrl,
      connection
    }
  }

  getConnection(sessionId: string): Connection | undefined {
    return this.activeConnections.get(sessionId)
  }

  async shutdown(): Promise<void> {
    // Cancel all pending invites
    for (const [sessionId, pending] of this.pendingInvites) {
      pending.listener.close()
      pending.reject(new Error('Shutdown'))
    }
    this.pendingInvites.clear()

    // Close all active connections in parallel
    await Promise.all(
      Array.from(this.activeConnections.values()).map(conn =>
        conn.close().catch(err => console.error('[TransportPlan] Error closing connection:', err))
      )
    )
    this.activeConnections.clear()
  }
}
