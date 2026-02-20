import { EventEmitter } from 'events'
import type { TransportAddress } from './types.js'

/**
 * Represents a bidirectional connection to a peer
 * Emits: 'data', 'close', 'error'
 */
export interface Connection extends EventEmitter {
  /** Remote peer address */
  readonly address: TransportAddress

  /** Local address */
  readonly localAddress: TransportAddress

  /** Whether connection is currently connected */
  readonly connected: boolean

  /**
   * Send data to peer
   * @throws TransportError if connection closed or network error
   */
  send(data: Uint8Array): Promise<void>

  /**
   * Close the connection
   */
  close(): Promise<void>

  // EventEmitter methods
  on(event: 'data', listener: (data: Uint8Array) => void): this
  on(event: 'close', listener: () => void): this
  on(event: 'error', listener: (error: Error) => void): this
  on(event: string, listener: (...args: any[]) => void): this

  once(event: 'data', listener: (data: Uint8Array) => void): this
  once(event: 'close', listener: () => void): this
  once(event: 'error', listener: (error: Error) => void): this
  once(event: string, listener: (...args: any[]) => void): this

  off(event: string, listener: (...args: any[]) => void): this
  removeAllListeners(event?: string): this
}
