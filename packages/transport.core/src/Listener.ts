import { EventEmitter } from 'events'
import type { TransportAddress } from './types.js'
import type { Connection } from './Connection.js'

/**
 * Listens for incoming connections
 * Emits: 'connection', 'error'
 */
export interface Listener extends EventEmitter {
  /** Address being listened on */
  readonly address: TransportAddress

  /**
   * Stop listening and close all connections
   */
  close(): Promise<void>

  // EventEmitter methods
  on(event: 'connection', listener: (connection: Connection) => void): this
  on(event: 'error', listener: (error: Error) => void): this
  on(event: string, listener: (...args: any[]) => void): this

  once(event: 'connection', listener: (connection: Connection) => void): this
  once(event: 'error', listener: (error: Error) => void): this
  once(event: string, listener: (...args: any[]) => void): this

  off(event: string, listener: (...args: any[]) => void): this
  removeAllListeners(event?: string): this
}
