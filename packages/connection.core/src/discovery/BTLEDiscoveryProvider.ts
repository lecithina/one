/**
 * BTLEDiscoveryProvider - Discovers peers over Bluetooth LE
 * Uses central mode (scanning) to find advertising LAMA devices
 */

import type { LocalDiscoveryProvider, LocalPeerInfo } from './DiscoveryService.js'

/**
 * BTLE Device discovered during scan
 */
export interface BTLEDevice {
  id: string
  name?: string
  rssi: number
  serviceUUIDs?: string[]
  manufacturerData?: string
  txPowerLevel?: number
  isConnected: boolean
}

/**
 * BTLE scan options
 */
export interface BTLEScanOptions {
  allowDuplicates?: boolean
  scanMode?: number
  timeout?: number
  serviceUUIDs?: string[]
}

/**
 * BTLE Service interface for discovery
 * Injected by platform (transport.expo provides implementation)
 */
export interface BTLEDiscoveryService {
  initialize(): Promise<boolean>
  startScan(options?: BTLEScanOptions): Promise<void>
  stopScan(): Promise<void>
  cleanup(): Promise<void>
  on(event: 'deviceDiscovered', callback: (device: BTLEDevice & { type?: string }) => void): void
  on(event: 'deviceDisconnected', callback: (device: BTLEDevice) => void): void
  off(event: string, callback: (...args: any[]) => void): void
}

/**
 * LAMA GATT Service UUID for P2P discovery
 */
export const LAMA_GATT_SERVICE = '9bdf81ee-8d22-40be-b075-9b5baf9c7880'

export class BTLEDiscoveryProvider implements LocalDiscoveryProvider {
  private discoveredCallbacks: ((peer: LocalPeerInfo) => void)[] = []
  private lostCallbacks: ((peerId: string) => void)[] = []
  private listening = false
  private devices: Map<string, LocalPeerInfo> = new Map()
  private deviceDiscoveredHandler: ((device: BTLEDevice & { type?: string }) => void) | null = null
  private deviceDisconnectedHandler: ((device: BTLEDevice) => void) | null = null

  constructor(private btleService: BTLEDiscoveryService) {}

  private initializationSucceeded = false

  async initialize(): Promise<void> {
    console.log('[BTLEDiscoveryProvider] Initializing BTLE service...')
    const success = await this.btleService.initialize()
    if (!success) {
      console.warn('[BTLEDiscoveryProvider] BTLE service not available')
      this.initializationSucceeded = false
      return
    }
    this.initializationSucceeded = true
    console.log('[BTLEDiscoveryProvider] BTLE service initialized successfully')

    // Set up device discovery handler
    this.deviceDiscoveredHandler = (device) => {
      // Only process LAMA devices
      if (device.type !== 'LAMA_APP' && !device.serviceUUIDs?.includes(LAMA_GATT_SERVICE)) {
        return
      }

      const peer: LocalPeerInfo = {
        id: device.id,
        name: device.name || 'Unknown LAMA Device',
        address: device.id, // BLE uses device ID as address
        publicKey: this.extractPubKeyFromName(device.name),
        capabilities: ['btle'],
        discoveredAt: Date.now(),
        lastSeenAt: Date.now(),
      }

      const existing = this.devices.get(device.id)
      if (existing) {
        // Update last seen time
        existing.lastSeenAt = Date.now()
      } else {
        // New device
        this.devices.set(device.id, peer)
        this.discoveredCallbacks.forEach(cb => cb(peer))
      }
    }
    this.btleService.on('deviceDiscovered', this.deviceDiscoveredHandler)

    // Set up device disconnected handler
    this.deviceDisconnectedHandler = (device) => {
      if (this.devices.has(device.id)) {
        this.devices.delete(device.id)
        this.lostCallbacks.forEach(cb => cb(device.id))
      }
    }
    this.btleService.on('deviceDisconnected', this.deviceDisconnectedHandler)
  }

  async startListening(): Promise<void> {
    if (this.listening) return

    if (!this.initializationSucceeded) {
      console.warn('[BTLEDiscoveryProvider] Cannot start listening - BTLE service not initialized')
      return
    }

    console.log('[BTLEDiscoveryProvider] Starting BTLE scan...')
    try {
      await this.btleService.startScan({
        serviceUUIDs: [LAMA_GATT_SERVICE],
        allowDuplicates: true,
      })
      this.listening = true
      console.log('[BTLEDiscoveryProvider] BTLE scan started')
    } catch (error) {
      console.error('[BTLEDiscoveryProvider] Failed to start BTLE scan:', error)
      // Don't crash - just continue without BTLE
    }
  }

  stopListening(): void {
    if (!this.listening) return

    this.btleService.stopScan().catch(err => {
      console.warn('[BTLEDiscoveryProvider] Error stopping scan:', err)
    })
    this.listening = false
  }

  async scan(timeout: number): Promise<LocalPeerInfo[]> {
    // Clear existing devices for fresh scan
    this.devices.clear()

    await this.startListening()
    await new Promise(resolve => setTimeout(resolve, timeout))
    this.stopListening()

    return Array.from(this.devices.values())
  }

  onPeerDiscovered(callback: (peer: LocalPeerInfo) => void): void {
    this.discoveredCallbacks.push(callback)
  }

  onPeerLost(callback: (peerId: string) => void): void {
    this.lostCallbacks.push(callback)
  }

  async shutdown(): Promise<void> {
    this.stopListening()

    // Remove event listeners
    if (this.deviceDiscoveredHandler) {
      this.btleService.off('deviceDiscovered', this.deviceDiscoveredHandler)
      this.deviceDiscoveredHandler = null
    }
    if (this.deviceDisconnectedHandler) {
      this.btleService.off('deviceDisconnected', this.deviceDisconnectedHandler)
      this.deviceDisconnectedHandler = null
    }

    this.devices.clear()
    this.discoveredCallbacks = []
    this.lostCallbacks = []

    await this.btleService.cleanup()
  }

  /**
   * Extract public key prefix from device name
   * Device names follow format: LAMA-{pubKeyPrefix}
   */
  private extractPubKeyFromName(name?: string): string {
    if (!name?.startsWith('LAMA-')) return ''
    return name.slice(5)
  }
}
