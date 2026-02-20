import dgram from 'dgram'
import type { Socket } from 'dgram'
import type { Transport, Connection, Listener } from '@refinio/transport.core'
import type { TransportAddress, TransportCredentials, ListenOptions } from '@refinio/transport.core'
import { TransportError, TransportErrorCode } from '@refinio/transport.core'
import { UDPConnection } from './UDPConnection.js'
import { UDPListener } from './UDPListener.js'

/**
 * UDP transport implementation for Node.js
 * Uses dgram module for raw UDP socket operations
 */
export class UDPTransport implements Transport {
  readonly type = 'udp' as const
  private socket: Socket | null = null
  private listener: UDPListener | null = null

  async connect(
    address: TransportAddress,
    _credentials?: TransportCredentials
  ): Promise<Connection> {
    // Validate address
    if (!address.host || !address.port) {
      throw new TransportError(
        'Invalid address: host and port required',
        TransportErrorCode.INVALID_ADDRESS,
        address
      )
    }

    // Create socket if needed
    if (!this.socket) {
      this.socket = dgram.createSocket('udp4')
    }

    // Get local address
    const localAddress: TransportAddress = {
      host: '0.0.0.0',
      port: 0  // Will be assigned when socket binds
    }

    const connection = new UDPConnection(address, localAddress, this.socket)
    return connection
  }

  async listen(options?: ListenOptions): Promise<Listener> {
    if (this.listener) {
      throw new TransportError(
        'Already listening',
        TransportErrorCode.ALREADY_LISTENING
      )
    }

    const port = options?.port ?? 0
    const host = options?.host ?? '0.0.0.0'

    // Create socket
    this.socket = dgram.createSocket('udp4')

    // Bind socket
    await new Promise<void>((resolve, reject) => {
      this.socket!.once('error', reject)
      this.socket!.bind(port, host, () => {
        this.socket!.removeListener('error', reject)
        resolve()
      })
    })

    // Get actual address
    const addr = this.socket.address()
    const address: TransportAddress = {
      host: addr.address,
      port: addr.port
    }

    this.listener = new UDPListener(address, this.socket)
    return this.listener
  }

  async sendDatagram(
    data: Uint8Array,
    address: TransportAddress
  ): Promise<void> {
    if (!address.host || !address.port) {
      throw new TransportError(
        'Invalid address: host and port required',
        TransportErrorCode.INVALID_ADDRESS,
        address
      )
    }

    // Create socket if needed
    if (!this.socket) {
      this.socket = dgram.createSocket('udp4')
    }

    return new Promise((resolve, reject) => {
      this.socket!.send(
        data,
        address.port,
        address.host,
        (err) => {
          if (err) {
            reject(new TransportError(
              `Datagram send failed: ${err.message}`,
              TransportErrorCode.NETWORK_UNREACHABLE,
              address
            ))
          } else {
            resolve()
          }
        }
      )
    })
  }
}
