/**
 * In-memory signaling channel for testing WebRTC transport
 * Routes signaling messages between peers in the same process
 */

export class InMemorySignalingChannel {
  constructor(peerId) {
    this.peerId = peerId
    this.handlers = []
  }

  /**
   * Set the router that will route messages between peers
   */
  setRouter(router) {
    this.router = router
  }

  /**
   * Send signaling message to target peer
   */
  async sendSignal(target, signal) {
    if (!this.router) {
      throw new Error('Router not set - call setRouter() first')
    }

    // Create "from" address
    const from = {
      host: this.peerId,
      port: 0,
      protocol: 'webrtc'
    }

    // Route the message through the router
    await this.router.routeSignal(from, target, signal)
  }

  /**
   * Register handler for incoming signaling messages
   */
  onSignal(handler) {
    this.handlers.push(handler)
  }

  /**
   * Deliver a signal from another peer (called by router)
   */
  deliverSignal(from, signal) {
    for (const handler of this.handlers) {
      handler(from, signal)
    }
  }
}

/**
 * Routes signaling messages between in-memory channels
 */
export class SignalingRouter {
  constructor() {
    this.channels = new Map()
  }

  /**
   * Register a peer's signaling channel
   */
  register(peerId, channel) {
    this.channels.set(peerId, channel)
    channel.setRouter(this)
  }

  /**
   * Route a signal from one peer to another
   */
  async routeSignal(from, target, signal) {
    const targetChannel = this.channels.get(target.host)
    if (!targetChannel) {
      throw new Error(`Target peer not found: ${target.host}`)
    }

    // Deliver the signal to the target peer
    targetChannel.deliverSignal(from, signal)
  }
}
