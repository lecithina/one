import { EventEmitter } from 'events'
import type { Socket, RemoteInfo } from 'dgram'
import type { Listener, Connection } from '@refinio/transport.core'
import type { TransportAddress } from '@refinio/transport.core'
import { UDPConnection } from './UDPConnection.js'

/**
 * UDP listener implementation
 * Listens on a socket and creates UDPConnection instances for incoming messages
 */
export class UDPListener extends EventEmitter implements Listener {
  private connections = new Map<string, UDPConnection>()
  private closed = false

  constructor(
    public readonly address: TransportAddress,
    private socket: Socket
  ) {
    super()
    this.setupSocket()
  }

  private setupSocket(): void {
    this.socket.on('message', (msg: Buffer, rinfo: RemoteInfo) => {
      const key = `${rinfo.address}:${rinfo.port}`

      let connection = this.connections.get(key)
      if (!connection) {
        connection = new UDPConnection(
          { host: rinfo.address, port: rinfo.port },
          this.address,
          this.socket
        )
        this.connections.set(key, connection)
        this.emit('connection', connection)
      }

      // Emit data on the connection
      connection.emit('data', new Uint8Array(msg))
    })

    this.socket.on('error', (err: Error) => {
      this.emit('error', err)
    })
  }

  async close(): Promise<void> {
    if (this.closed) return

    this.closed = true

    // Close all connections
    for (const conn of this.connections.values()) {
      await conn.close()
    }
    this.connections.clear()

    // Close socket
    return new Promise((resolve) => {
      this.socket.close(() => {
        this.removeAllListeners()
        resolve()
      })
    })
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
