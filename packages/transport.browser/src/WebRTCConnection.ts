import { EventEmitter } from 'events'
import type { Connection, TransportAddress } from '@refinio/transport.core'
import { TransportError, TransportErrorCode } from '@refinio/transport.core'

/**
 * WebRTC connection implementation wrapping RTCDataChannel
 */
export class WebRTCConnection extends EventEmitter implements Connection {
  private _connected = true

  constructor(
    private pc: RTCPeerConnection,
    private channel: RTCDataChannel,
    public readonly address: TransportAddress,
    public readonly localAddress: TransportAddress
  ) {
    super()
    this.setupChannelHandlers()
  }

  get connected(): boolean {
    return this._connected && this.channel.readyState === 'open'
  }

  async send(data: Uint8Array): Promise<void> {
    if (!this.connected) {
      throw new TransportError(
        'Connection closed',
        TransportErrorCode.CONNECTION_CLOSED,
        this.address
      )
    }

    try {
      // RTCDataChannel.send accepts ArrayBufferView - we cast the Uint8Array to ensure compatibility
      this.channel.send(data as any)
    } catch (err) {
      throw new TransportError(
        `Send failed: ${err instanceof Error ? err.message : 'unknown'}`,
        TransportErrorCode.NETWORK_UNREACHABLE,
        this.address
      )
    }
  }

  async close(): Promise<void> {
    if (!this._connected) return

    this._connected = false
    this.channel.close()
    this.pc.close()
    this.emit('close')
    this.removeAllListeners()
  }

  private setupChannelHandlers(): void {
    this.channel.onmessage = (event: MessageEvent) => {
      const data = event.data instanceof ArrayBuffer
        ? new Uint8Array(event.data)
        : new Uint8Array(event.data)
      this.emit('data', data)
    }

    this.channel.onclose = () => {
      if (this._connected) {
        this._connected = false
        this.emit('close')
      }
    }

    this.channel.onerror = (error: Event) => {
      this.emit('error', new TransportError(
        'Data channel error',
        TransportErrorCode.CONNECTION_RESET
      ))
    }
  }

  // EventEmitter type safety
  on(event: 'data', listener: (data: Uint8Array) => void): this
  on(event: 'close', listener: () => void): this
  on(event: 'error', listener: (error: Error) => void): this
  on(event: string, listener: (...args: any[]) => void): this {
    return super.on(event, listener)
  }

  once(event: 'data', listener: (data: Uint8Array) => void): this
  once(event: 'close', listener: () => void): this
  once(event: 'error', listener: (error: Error) => void): this
  once(event: string, listener: (...args: any[]) => void): this {
    return super.once(event, listener)
  }
}
