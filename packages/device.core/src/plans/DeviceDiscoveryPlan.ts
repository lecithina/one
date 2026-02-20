import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js'
import type { NetworkDeviceInfoPlan, DiscoveryData, CreateOrUpdateResponse } from './NetworkDeviceInfoPlan.js'
import type { DevicePlan } from './DevicePlan.js'
import type { NetworkDeviceInfo, DiscoveryStatus } from '../recipes/NetworkDeviceInfo.js'
import type { Person } from '@refinio/one.core-exp/lib/recipes.js'

/**
 * Discovery session state - ephemeral, not persisted
 */
export type DiscoverySessionState = 'idle' | 'scanning' | 'paused'

/**
 * Callback type for session state changes
 */
export type SessionStateCallback = (state: DiscoverySessionState) => void

/**
 * Plan for orchestrating device discovery and registration workflows
 *
 * Responsibilities:
 * - Coordinate between NetworkDeviceInfoPlan and DevicePlan
 * - Identify unregistered network devices
 * - Handle discovery events from adapters
 * - Manage discovery session state (ephemeral)
 * - Provide state transition methods for device discovery status
 */
export class DeviceDiscoveryPlan {
    static get planName(): string { return 'Device.Discovery' }
    static get description(): string { return 'Device discovery orchestration' }
    static get version(): string { return '1.0.0' }
    static get planId(): string { return '@refinio/device.core/plans/DeviceDiscoveryPlan' }

    private nodeOneCore: any
    private networkDeviceInfoPlan: NetworkDeviceInfoPlan
    private devicePlan: DevicePlan

    // Session state (ephemeral - not persisted)
    private _sessionState: DiscoverySessionState = 'idle'
    private sessionStateCallbacks: Set<SessionStateCallback> = new Set()

    constructor(
        nodeOneCore: any,
        networkDeviceInfoPlan: NetworkDeviceInfoPlan,
        devicePlan: DevicePlan
    ) {
        this.nodeOneCore = nodeOneCore
        this.networkDeviceInfoPlan = networkDeviceInfoPlan
        this.devicePlan = devicePlan
    }

    // ========== Session State Management ==========

    /**
     * Gets current discovery session state
     */
    get sessionState(): DiscoverySessionState {
        return this._sessionState
    }

    /**
     * Subscribe to session state changes
     */
    onSessionStateChange(callback: SessionStateCallback): () => void {
        this.sessionStateCallbacks.add(callback)
        return () => this.sessionStateCallbacks.delete(callback)
    }

    private setSessionState(state: DiscoverySessionState): void {
        if (this._sessionState !== state) {
            this._sessionState = state
            for (const callback of this.sessionStateCallbacks) {
                callback(state)
            }
        }
    }

    /**
     * Start discovery scanning
     */
    startScanning(): void {
        this.setSessionState('scanning')
    }

    /**
     * Stop discovery scanning
     */
    stopScanning(): void {
        this.setSessionState('idle')
    }

    /**
     * Pause discovery scanning
     */
    pauseScanning(): void {
        this.setSessionState('paused')
    }

    // ========== Device State Transitions ==========

    /**
     * Dismiss a discovered device (hide from list)
     */
    async dismissDevice(mac: string): Promise<CreateOrUpdateResponse> {
        return this.networkDeviceInfoPlan.updateDiscoveryStatus(mac, 'dismissed')
    }

    /**
     * Block a device (prevent future connections)
     */
    async blockDevice(mac: string): Promise<CreateOrUpdateResponse> {
        return this.networkDeviceInfoPlan.setBlocked(mac, true)
    }

    /**
     * Unblock a device
     */
    async unblockDevice(mac: string): Promise<CreateOrUpdateResponse> {
        return this.networkDeviceInfoPlan.setBlocked(mac, false)
    }

    /**
     * Mark device as queried (user requested info)
     */
    async queryDevice(mac: string): Promise<CreateOrUpdateResponse> {
        return this.networkDeviceInfoPlan.updateDiscoveryStatus(mac, 'queried')
    }

    /**
     * Mark device as connected
     */
    async connectDevice(mac: string): Promise<CreateOrUpdateResponse> {
        return this.networkDeviceInfoPlan.updateDiscoveryStatus(mac, 'connected')
    }

    /**
     * Mark device as owned (IoM paired)
     */
    async ownDevice(mac: string): Promise<CreateOrUpdateResponse> {
        return this.networkDeviceInfoPlan.updateDiscoveryStatus(mac, 'owned')
    }

    /**
     * Get devices filtered by discovery status and block state
     */
    async getVisibleDevices(includeDissmissed: boolean = false): Promise<NetworkDeviceInfo[]> {
        const devices = await this.networkDeviceInfoPlan.getDiscoverableDevices()
        if (includeDissmissed) {
            return devices
        }
        return devices.filter(d => d.discoveryStatus !== 'dismissed')
    }

    // ========== Existing Methods ==========

    /**
     * Gets all NetworkDeviceInfo objects that are not linked to a Device for the given owner
     *
     * @param owner - SHA256IdHash of the Person who owns devices
     * @returns Array of NetworkDeviceInfo objects with idHash that are not registered
     */
    async getUnregisteredDevices(owner: SHA256IdHash<Person>): Promise<Array<NetworkDeviceInfo & { idHash: SHA256IdHash<NetworkDeviceInfo> }>> {
        try {
            // Get all NetworkDeviceInfo objects
            const networkEntries = await this.nodeOneCore.getReverseMapEntries(
                null,
                'NetworkDeviceInfo'
            )

            const networkDevices: Array<NetworkDeviceInfo & { idHash: SHA256IdHash<NetworkDeviceInfo> }> = []
            for (const entry of networkEntries) {
                const device = await this.nodeOneCore.getObject(entry.hash)
                if (device && device.$type$ === 'NetworkDeviceInfo') {
                    networkDevices.push({ ...device, idHash: entry.idHash })
                }
            }

            // Get all registered Device objects for this owner
            const registeredDevices = await this.devicePlan.getDevicesByOwner(owner)

            // Build set of all NetworkDeviceInfo IDs that are referenced by Device objects
            const registeredNetworkIds = new Set<SHA256IdHash<NetworkDeviceInfo>>()
            for (const device of registeredDevices) {
                if (device.interfaces) {
                    for (const interfaceId of device.interfaces) {
                        registeredNetworkIds.add(interfaceId as SHA256IdHash<NetworkDeviceInfo>)
                    }
                }
            }

            // Filter out NetworkDeviceInfo objects that are already registered
            return networkDevices.filter(
                nd => !registeredNetworkIds.has(nd.idHash)
            )
        } catch (error) {
            return []
        }
    }

    /**
     * Handles discovery events by creating or updating NetworkDeviceInfo
     *
     * This method is called by discovery adapters (e.g., QuicVC, BTLE) when they
     * detect a device on the network. It delegates to NetworkDeviceInfoPlan to
     * store the discovery data.
     *
     * @param discoveryData - Discovery data from the adapter
     */
    async handleQuicVCDiscovery(discoveryData: DiscoveryData): Promise<void> {
        await this.networkDeviceInfoPlan.createOrUpdateFromDiscovery(discoveryData)
    }
}
