import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js'
import type { NetworkDeviceInfo, NetworkType, DiscoveryStatus } from '../recipes/NetworkDeviceInfo.js'

/**
 * Input data for creating/updating network device info from discovery
 */
export interface DiscoveryData {
    mac: string
    networkType: NetworkType
    advertisedName?: string
    ip?: string
    hostname?: string
    mdnsName?: string
    rssi?: number
    serviceUuids?: string[]
    manufacturerData?: string
    deviceId?: string
    firmwareVersion?: string
}

/**
 * Return type for network device info data
 */
export interface NetworkDeviceInfoData {
    idHash: SHA256IdHash<NetworkDeviceInfo>
    mac: string
    networkType: NetworkType
    advertisedName?: string
    ip?: string
    hostname?: string
    lastSeen: number
}

/**
 * Response from createOrUpdateFromDiscovery
 */
export interface CreateOrUpdateResponse {
    success: boolean
    networkDeviceInfo?: NetworkDeviceInfoData
    error?: string
}

/**
 * Plan for managing NetworkDeviceInfo objects
 */
export class NetworkDeviceInfoPlan {
    static get planName(): string { return 'Device.NetworkDeviceInfo' }
    static get description(): string { return 'Network device discovery and management' }
    static get version(): string { return '1.0.0' }
    static get planId(): string { return '@refinio/device.core/plans/NetworkDeviceInfoPlan' }

    private nodeOneCore: any

    constructor(nodeOneCore: any) {
        this.nodeOneCore = nodeOneCore
    }

    /**
     * Validates MAC address format
     */
    private validateMacAddress(mac: string): boolean {
        const macRegex = /^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$/
        return macRegex.test(mac)
    }

    /**
     * Creates or updates a NetworkDeviceInfo object from discovery data
     */
    async createOrUpdateFromDiscovery(data: DiscoveryData): Promise<CreateOrUpdateResponse> {
        try {
            if (!this.validateMacAddress(data.mac)) {
                return {
                    success: false,
                    error: `Invalid MAC address format: ${data.mac}`
                }
            }

            const timestamp = Date.now()

            const networkDeviceInfo: Partial<NetworkDeviceInfo> = {
                $type$: 'NetworkDeviceInfo',
                mac: data.mac,
                networkType: data.networkType,
                lastSeen: timestamp,
                advertisedName: data.advertisedName,
                ip: data.ip,
                hostname: data.hostname,
                mdnsName: data.mdnsName,
                rssi: data.rssi,
                serviceUuids: data.serviceUuids,
                manufacturerData: data.manufacturerData,
                deviceId: data.deviceId,
                firmwareVersion: data.firmwareVersion
            }

            const result = await this.nodeOneCore.storeVersionedObject(networkDeviceInfo)

            return {
                success: true,
                networkDeviceInfo: {
                    idHash: result.idHash,
                    mac: data.mac,
                    networkType: data.networkType,
                    advertisedName: data.advertisedName,
                    ip: data.ip,
                    hostname: data.hostname,
                    lastSeen: timestamp
                }
            }
        } catch (error) {
            return {
                success: false,
                error: (error as Error).message
            }
        }
    }

    /**
     * Retrieves a NetworkDeviceInfo by MAC address
     */
    async getByMac(mac: string): Promise<NetworkDeviceInfo | null> {
        try {
            if (!this.validateMacAddress(mac)) {
                throw new Error(`Invalid MAC address format: ${mac}`)
            }

            const idObj = { $type$: 'NetworkDeviceInfo', mac }
            const idHash = await this.nodeOneCore.calculateIdHashOfObj(idObj)
            const result = await this.nodeOneCore.getObjectByIdHash(idHash)
            return result?.obj || null
        } catch (error) {
            return null
        }
    }

    /**
     * Retrieves all NetworkDeviceInfo objects by network type
     */
    async getAllByType(networkType: NetworkType): Promise<NetworkDeviceInfo[]> {
        try {
            const entries = await this.nodeOneCore.getReverseMapEntries(
                networkType,
                'NetworkDeviceInfo'
            )
            const devices: NetworkDeviceInfo[] = []
            for (const entry of entries) {
                const device = await this.nodeOneCore.getObject(entry.hash)
                if (device && device.$type$ === 'NetworkDeviceInfo') {
                    devices.push(device)
                }
            }
            return devices
        } catch (error) {
            return []
        }
    }

    /**
     * Retrieves NetworkDeviceInfo objects seen since a given timestamp
     */
    async getRecentlySeen(sinceTimestamp: number): Promise<NetworkDeviceInfo[]> {
        try {
            const allEntries = await this.nodeOneCore.getReverseMapEntries(
                null,
                'NetworkDeviceInfo'
            )
            const devices: NetworkDeviceInfo[] = []
            for (const entry of allEntries) {
                const device = await this.nodeOneCore.getObject(entry.hash)
                if (device && device.$type$ === 'NetworkDeviceInfo' && device.lastSeen && device.lastSeen >= sinceTimestamp) {
                    devices.push(device)
                }
            }
            return devices
        } catch (error) {
            return []
        }
    }

    /**
     * Updates the discovery status for a device
     */
    async updateDiscoveryStatus(mac: string, status: DiscoveryStatus): Promise<CreateOrUpdateResponse> {
        try {
            const existing = await this.getByMac(mac)
            if (!existing) {
                return {
                    success: false,
                    error: `Device not found: ${mac}`
                }
            }

            const updated: NetworkDeviceInfo = {
                ...existing,
                discoveryStatus: status,
                lastSeen: Date.now()
            }

            const result = await this.nodeOneCore.storeVersionedObject(updated)
            return {
                success: true,
                networkDeviceInfo: {
                    idHash: result.idHash,
                    mac: updated.mac,
                    networkType: updated.networkType,
                    advertisedName: updated.advertisedName,
                    ip: updated.ip,
                    hostname: updated.hostname,
                    lastSeen: updated.lastSeen!
                }
            }
        } catch (error) {
            return {
                success: false,
                error: (error as Error).message
            }
        }
    }

    /**
     * Sets or clears the blocked flag for a device
     */
    async setBlocked(mac: string, blocked: boolean): Promise<CreateOrUpdateResponse> {
        try {
            const existing = await this.getByMac(mac)
            if (!existing) {
                return {
                    success: false,
                    error: `Device not found: ${mac}`
                }
            }

            const updated: NetworkDeviceInfo = {
                ...existing,
                blocked,
                lastSeen: Date.now()
            }

            const result = await this.nodeOneCore.storeVersionedObject(updated)
            return {
                success: true,
                networkDeviceInfo: {
                    idHash: result.idHash,
                    mac: updated.mac,
                    networkType: updated.networkType,
                    advertisedName: updated.advertisedName,
                    ip: updated.ip,
                    hostname: updated.hostname,
                    lastSeen: updated.lastSeen!
                }
            }
        } catch (error) {
            return {
                success: false,
                error: (error as Error).message
            }
        }
    }

    /**
     * Gets all non-blocked devices (for discovery filtering)
     */
    async getDiscoverableDevices(): Promise<NetworkDeviceInfo[]> {
        try {
            const allEntries = await this.nodeOneCore.getReverseMapEntries(
                null,
                'NetworkDeviceInfo'
            )
            const devices: NetworkDeviceInfo[] = []
            for (const entry of allEntries) {
                const device = await this.nodeOneCore.getObject(entry.hash)
                if (device && device.$type$ === 'NetworkDeviceInfo' && !device.blocked) {
                    devices.push(device)
                }
            }
            return devices
        } catch (error) {
            return []
        }
    }

    /**
     * Gets devices by discovery status
     */
    async getByDiscoveryStatus(status: DiscoveryStatus): Promise<NetworkDeviceInfo[]> {
        try {
            const allEntries = await this.nodeOneCore.getReverseMapEntries(
                null,
                'NetworkDeviceInfo'
            )
            const devices: NetworkDeviceInfo[] = []
            for (const entry of allEntries) {
                const device = await this.nodeOneCore.getObject(entry.hash)
                if (device && device.$type$ === 'NetworkDeviceInfo' && device.discoveryStatus === status) {
                    devices.push(device)
                }
            }
            return devices
        } catch (error) {
            return []
        }
    }
}
