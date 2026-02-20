/**
 * BTLEBroadcaster - Broadcasts discovery presence over Bluetooth LE
 * Uses peripheral mode (advertising) to make device discoverable
 */

import type { DiscoveryBroadcaster, DiscoveryPacket, DiscoveryTransportType } from './types.js'

/**
 * BTLE Service interface for broadcasting
 * Injected by platform (transport.expo provides implementation)
 */
export interface BTLEBroadcastService {
  initialize(): Promise<boolean>
  startAdvertising(localName: string, serviceUUIDs: string[]): Promise<void>
  stopAdvertising(): Promise<void>
  isAdvertising(): Promise<boolean>
}

/**
 * LAMA GATT Service UUID for P2P discovery
 */
export const LAMA_GATT_SERVICE = '9bdf81ee-8d22-40be-b075-9b5baf9c7880'

export class BTLEBroadcaster implements DiscoveryBroadcaster {
  readonly type: DiscoveryTransportType = 'btle'
  private _broadcasting = false
  private currentPacket: DiscoveryPacket | null = null

  constructor(private btleService: BTLEBroadcastService) {}

  async startBroadcasting(packet: DiscoveryPacket): Promise<void> {
    if (this._broadcasting) return

    // Initialize BTLE if needed
    await this.btleService.initialize()

    // Use pubKey prefix as device name (BLE has limited space)
    const localName = `LAMA-${packet.pubKey.slice(0, 8)}`

    // Start advertising with LAMA service UUID
    await this.btleService.startAdvertising(localName, [LAMA_GATT_SERVICE])

    this.currentPacket = packet
    this._broadcasting = true
  }

  async stopBroadcasting(): Promise<void> {
    if (!this._broadcasting) return

    await this.btleService.stopAdvertising()
    this.currentPacket = null
    this._broadcasting = false
  }

  isBroadcasting(): boolean {
    return this._broadcasting
  }
}
