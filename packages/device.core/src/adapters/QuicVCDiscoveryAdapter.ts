/**
 * QuicVC Discovery Adapter
 *
 * Adapts QuicVC device discovery events to NetworkDeviceInfo format.
 * Platform-agnostic - works with any DiscoveryService implementation.
 */

import type { NetworkDeviceInfoPlan, DiscoveryData } from '../plans/NetworkDeviceInfoPlan.js'
import type { NetworkType } from '../recipes/NetworkDeviceInfo.js'

/**
 * QuicVC DiscoveredDevice interface (from connection.core)
 */
export interface DiscoveredDevice {
    deviceId: string
    address: string
    port: number
    credential: DeviceIdentityCredential
    discoveryMethod: 'btle' | 'udp' | 'manual'
    rssi?: number
    discoveredAt: number
    lastSeen: number
}

/**
 * Device Identity Credential (from connection.core)
 */
export interface DeviceIdentityCredential {
    id: string
    $type$?: string
    credentialSubject: {
        id: string
        publicKeyHex: string
        deviceId?: string
    }
    proof?: {
        type?: string
        proofValue: string
        created?: string
        proofPurpose?: string
    }
}

/**
 * Discovery Service Adapter Interface
 *
 * Simplified interface for device.core adapter - only requires callback registration.
 * Note: connection.core defines a fuller DiscoveryService with start/stop/getDiscoveredDevices.
 * This interface intentionally uses a different name to avoid type conflicts.
 */
export interface DiscoveryServiceAdapter {
    onDeviceDiscovered(callback: (device: DiscoveredDevice) => void): void
    onDeviceLost(callback: (deviceId: string) => void): void
}

/**
 * Optional logger interface for platform-specific logging
 */
export interface AdapterLogger {
    error(message: string, ...args: any[]): void
    info(message: string, ...args: any[]): void
}

/**
 * QuicVC Discovery Adapter
 *
 * Transforms QuicVC discovery events into NetworkDeviceInfo objects
 * and stores them using NetworkDeviceInfoPlan.
 */
export class QuicVCDiscoveryAdapter {
    private networkDeviceInfoPlan: NetworkDeviceInfoPlan
    private discoveryService: DiscoveryServiceAdapter | null = null
    private logger: AdapterLogger

    constructor(networkDeviceInfoPlan: NetworkDeviceInfoPlan, logger?: AdapterLogger) {
        this.networkDeviceInfoPlan = networkDeviceInfoPlan
        // No-op logger by default (platform can inject real logger)
        this.logger = logger || {
            error: () => {},
            info: () => {}
        }
    }

    /**
     * Initialize the adapter with a discovery service
     */
    async initialize(discoveryService: DiscoveryServiceAdapter): Promise<void> {
        this.discoveryService = discoveryService

        // Register callbacks
        this.discoveryService.onDeviceDiscovered(async (device: DiscoveredDevice) => {
            await this.handleDeviceDiscovered(device)
        })

        this.discoveryService.onDeviceLost(async (deviceId: string) => {
            await this.handleDeviceLost(deviceId)
        })
    }

    /**
     * Shutdown the adapter
     */
    async shutdown(): Promise<void> {
        this.discoveryService = null
    }

    /**
     * Handle device discovered event
     */
    private async handleDeviceDiscovered(device: DiscoveredDevice): Promise<void> {
        try {
            const discoveryData = this.transformQuicVCToNetworkDeviceInfo(device)
            const result = await this.networkDeviceInfoPlan.createOrUpdateFromDiscovery(discoveryData)

            if (!result.success) {
                this.logger.error('[QuicVCDiscoveryAdapter] Failed to store device:', result.error)
            }
        } catch (error) {
            this.logger.error('[QuicVCDiscoveryAdapter] Error handling device discovery:', error)
        }
    }

    /**
     * Handle device lost event
     */
    private async handleDeviceLost(deviceId: string): Promise<void> {
        // Device lost events are logged but not persisted per device.core architecture.
        // Lifecycle tracking should be done via Story/Assembly objects, not NetworkDeviceInfo.
        this.logger.info('[QuicVCDiscoveryAdapter] Device lost:', deviceId)
    }

    /**
     * Transform QuicVC DiscoveredDevice to NetworkDeviceInfo DiscoveryData
     */
    transformQuicVCToNetworkDeviceInfo(device: DiscoveredDevice): DiscoveryData {
        // Map discovery method to network type
        const networkType: NetworkType = this.mapDiscoveryMethodToNetworkType(device.discoveryMethod)

        // Generate or extract MAC address
        const mac = this.extractOrGenerateMac(device)

        const discoveryData: DiscoveryData = {
            mac,
            networkType,
            advertisedName: device.deviceId,
            ip: device.address,
            deviceId: device.deviceId
        }

        // Add BTLE-specific fields
        if (device.discoveryMethod === 'btle' && device.rssi !== undefined) {
            discoveryData.rssi = device.rssi
        }

        // Extract firmware version if available from credential
        if (device.credential.$type$) {
            discoveryData.firmwareVersion = device.credential.$type$
        }

        return discoveryData
    }

    /**
     * Map QuicVC discovery method to NetworkType
     */
    private mapDiscoveryMethodToNetworkType(method: 'btle' | 'udp' | 'manual'): NetworkType {
        switch (method) {
            case 'btle':
                return 'btle'
            case 'udp':
                return 'wifi' // UDP discovery implies WiFi network
            case 'manual':
                return 'wifi' // Default to WiFi for manual entries
        }
    }

    /**
     * Extract MAC address from device or generate one from device ID
     */
    private extractOrGenerateMac(device: DiscoveredDevice): string {
        // TODO: In the future, we could extract actual MAC from device metadata
        // For now, generate a deterministic MAC from device ID
        return this.generateMacFromDeviceId(device.deviceId)
    }

    /**
     * Generate a deterministic MAC address from device ID
     *
     * Uses ONE.core's createCryptoHash for deterministic hashing.
     * The MAC is deterministic - same device ID always produces the same MAC.
     *
     * Note: This is a synchronous method that uses a simple hash algorithm.
     * For production use, consider using actual MAC addresses from device metadata.
     */
    generateMacFromDeviceId(deviceId: string): string {
        // Simple deterministic hash function (synchronous)
        // Using the original algorithm since createCryptoHash is async
        let hash = 0
        for (let i = 0; i < deviceId.length; i++) {
            hash = ((hash << 5) - hash) + deviceId.charCodeAt(i)
            hash = hash & hash // Convert to 32-bit integer
        }

        // Generate 6 bytes for MAC address
        const bytes: number[] = []
        for (let i = 0; i < 6; i++) {
            // Use different parts of the hash for each byte
            const shift = i * 8
            const byte = Math.abs((hash >> shift) & 0xFF)
            bytes.push(byte)
        }

        // Set locally administered bit (bit 1 of first byte) to avoid conflicts
        bytes[0] = (bytes[0] | 0x02) & 0xFE

        // Format as MAC address
        return bytes.map(b => b.toString(16).padStart(2, '0').toUpperCase()).join(':')
    }
}
