import type { SignalingChannel } from './SignalingChannel.js'
import type { TransportAddress, SignalingMessage } from './types.js'

/**
 * URL-based signaling channel for manual WebRTC offer/answer exchange
 *
 * Flow:
 * 1. Inviter: transport.connect() → creates offer → sendSignal() → onURLReady fires with offer URL
 * 2. Inviter shares URL with peer (copy/paste, QR code, etc.)
 * 3. Acceptor: receiveURL(offerUrl) → onSignal fires → transport creates answer → sendSignal() → onURLReady fires
 * 4. Acceptor shares answer URL back
 * 5. Inviter: receiveURL(answerUrl) → onSignal fires → connection established
 */
export class URLSignalingChannel implements SignalingChannel {
  private signalHandler?: (from: TransportAddress, signal: SignalingMessage) => void
  private urlReadyHandler?: (url: string, signal: SignalingMessage) => void

  private baseUrl: string
  private sessionId: string
  private localAddress: TransportAddress

  constructor(options: {
    baseUrl?: string
    sessionId?: string
    localAddress?: TransportAddress
  } = {}) {
    this.baseUrl = options.baseUrl || 'https://lama.one/webrtc'
    this.sessionId = options.sessionId || this.generateSessionId()
    this.localAddress = options.localAddress || { host: 'local', port: 0, protocol: 'webrtc' }
  }

  /**
   * Send signaling message - encodes to URL and emits via onURLReady
   */
  async sendSignal(target: TransportAddress, signal: SignalingMessage): Promise<void> {
    const data = {
      v: 1,
      sessionId: this.sessionId,
      from: this.localAddress,
      to: target,
      signal
    }

    const base64 = this.encode(data)
    const url = `${this.baseUrl}#${base64}`

    // Emit URL for user to share
    if (this.urlReadyHandler) {
      this.urlReadyHandler(url, signal)
    }
  }

  /**
   * Register handler for incoming signals
   */
  onSignal(handler: (from: TransportAddress, signal: SignalingMessage) => void): void {
    this.signalHandler = handler
  }

  /**
   * Register handler for outgoing URLs (called when sendSignal encodes a URL)
   */
  onURLReady(handler: (url: string, signal: SignalingMessage) => void): void {
    this.urlReadyHandler = handler
  }

  /**
   * Receive URL from peer - decodes and triggers onSignal handler
   */
  receiveURL(url: string): void {
    const data = this.decodeURL(url)
    if (!data) {
      throw new Error('Invalid signaling URL')
    }

    // Update session ID if this is the first message (offer)
    if (data.signal.type === 'offer') {
      this.sessionId = data.sessionId
    }

    // Trigger signal handler
    if (this.signalHandler) {
      this.signalHandler(data.from, data.signal)
    }
  }

  /**
   * Get current session ID
   */
  getSessionId(): string {
    return this.sessionId
  }

  /**
   * Decode URL to extract signaling data
   */
  decodeURL(url: string): {
    sessionId: string
    from: TransportAddress
    to: TransportAddress
    signal: SignalingMessage
  } | null {
    try {
      const hashIndex = url.indexOf('#')
      if (hashIndex === -1) return null

      const base64 = url.substring(hashIndex + 1)
      return this.decode(base64)
    } catch {
      return null
    }
  }

  private encode(data: any): string {
    const json = JSON.stringify(data)
    // Use base64url encoding (URL-safe)
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(json).toString('base64url')
    }
    // Browser fallback
    return btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
  }

  private decode(base64: string): any {
    // Handle base64url
    let normalized = base64.replace(/-/g, '+').replace(/_/g, '/')
    while (normalized.length % 4) {
      normalized += '='
    }

    if (typeof Buffer !== 'undefined') {
      return JSON.parse(Buffer.from(base64, 'base64url').toString('utf8'))
    }
    // Browser fallback
    return JSON.parse(atob(normalized))
  }

  private generateSessionId(): string {
    // Use Web Crypto API when available (browser/React Native)
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const bytes = new Uint8Array(16)
      crypto.getRandomValues(bytes)
      return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('')
    }

    // Fallback: This code path should never execute in React Native or browser.
    // For Node.js environments, this would need to import and use platform-specific crypto.
    throw new Error('Platform crypto not available - Web Crypto API required')
  }
}
