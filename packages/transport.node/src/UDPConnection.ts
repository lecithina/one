import { EventEmitter } from 'events'
import type { Socket } from 'dgram'
import type { Connection } from '@refinio/transport.core'
import type { TransportAddress } from '@refinio/transport.core'
import { TransportError, TransportErrorCode } from '@refinio/transport.core'

/**
 * UDP-based connection implementation
 * Note: UDP is connectionless, this wraps it with connection-like semantics
 */
export class UDPConnection extends EventEmitter implements Connection {
  private _connected: boolean = true

  constructor(
    public readonly address: TransportAddress,
    public readonly localAddress: TransportAddress,
    private socket: Socket
  ) {
    super()
  }

  get connected(): boolean {
    return this._connected
  }

  async send(data: Uint8Array): Promise<void> {
    if (!this._connected) {
      throw new TransportError(
        'Connection closed',
        TransportErrorCode.CONNECTION_CLOSED,
        this.address
      )
    }

    return new Promise((resolve, reject) => {
      this.socket.send(
        data,
        this.address.port,
        this.address.host,
        (err) => {
          if (err) {
            reject(new TransportError(
              `Send failed: ${err.message}`,
              TransportErrorCode.NETWORK_UNREACHABLE,
              this.address
            ))
          } else {
            resolve()
          }
        }
      )
    })
  }

  async close(): Promise<void> {
    if (!this._connected) return

    this._connected = false
    this.emit('close')
    this.removeAllListeners()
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
