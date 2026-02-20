import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js'
import type { Device } from '../recipes/Device.js'
import type { NetworkDeviceInfo } from '../recipes/NetworkDeviceInfo.js'
import type { OneInstanceInfo } from '../recipes/OneInstanceInfo.js'
import type { Person, Instance } from '@refinio/one.core-exp/lib/recipes.js'

/**
 * Dependencies required by DevicePlan
 */
export interface DevicePlanDependencies {
    storeVersionedObject: (obj: any) => Promise<{
        hash: SHA256Hash<any>
        idHash: SHA256IdHash<any>
    }>
    getObjectByIdHash: (idHash: SHA256IdHash<any>) => Promise<{ obj: any } | null>
    getObject: (hash: SHA256Hash<any>) => Promise<any>
    getReverseMapEntries: (key: SHA256IdHash<any>, type: string) => Promise<Array<{
        hash: SHA256Hash<any>
        idHash: SHA256IdHash<any>
    }>>
}

/**
 * Options for registering a device
 */
export interface RegisterDeviceOptions {
    description?: string
    manufacturer?: string
    model?: string
}

/**
 * Device data returned from operations
 */
export interface DeviceData {
    idHash: SHA256IdHash<Device>
    name: string
    owner: SHA256IdHash<Person>
    displayName: string
    interfaces: Set<SHA256IdHash<NetworkDeviceInfo | OneInstanceInfo>>
    description?: string
    manufacturer?: string
    model?: string
}

/**
 * Response from registerDevice
 */
export interface RegisterDeviceResponse {
    success: boolean
    device?: DeviceData
    error?: string
}

/**
 * Response from update/delete operations
 */
export interface DeviceOperationResponse {
    success: boolean
    device?: {
        idHash: SHA256IdHash<Device>
    }
    error?: string
}

/**
 * Response from getDeviceWithNetworkInfo
 */
export interface DeviceWithNetworkInfoResponse {
    success: boolean
    device?: Device & { idHash: SHA256IdHash<Device> }
    networkInterfaces?: Array<NetworkDeviceInfo | OneInstanceInfo>
    error?: string
}

/**
 * Response from getOrCreateLocalDevice
 */
export interface LocalDeviceResponse {
    success: boolean
    device?: DeviceData
    instanceInfo?: OneInstanceInfo & { idHash: SHA256IdHash<OneInstanceInfo> }
    created: boolean
    error?: string
}

/**
 * Plan for managing Device objects (logical devices with user-friendly identity)
 */
export class DevicePlan {
    static get planName(): string { return 'Device.Management' }
    static get description(): string { return 'User device registration and management' }
    static get version(): string { return '1.0.0' }
    static get planId(): string { return '@refinio/device.core/plans/DevicePlan' }

    private storeVersionedObject: DevicePlanDependencies['storeVersionedObject']
    private getObjectByIdHash: DevicePlanDependencies['getObjectByIdHash']
    private getObject: DevicePlanDependencies['getObject']
    private getReverseMapEntries: DevicePlanDependencies['getReverseMapEntries']

    constructor(deps: DevicePlanDependencies) {
        this.storeVersionedObject = deps.storeVersionedObject
        this.getObjectByIdHash = deps.getObjectByIdHash
        this.getObject = deps.getObject
        this.getReverseMapEntries = deps.getReverseMapEntries
    }

    /**
     * Validates device name is not empty
     */
    private validateName(name: string): boolean {
        return name.trim().length > 0
    }

    /**
     * Registers a new device by creating a Device object linked to a NetworkDeviceInfo or OneInstanceInfo
     *
     * @param name - User-given name for the device (part of composite ID with owner)
     * @param networkInterfaceId - SHA256IdHash of NetworkDeviceInfo or OneInstanceInfo
     * @param owner - SHA256IdHash of the Person who owns this device
     * @param options - Optional description, manufacturer, and model
     * @returns RegisterDeviceResponse with success status and device data
     */
    async registerDevice(
        name: string,
        networkInterfaceId: SHA256IdHash<NetworkDeviceInfo | OneInstanceInfo>,
        owner: SHA256IdHash<Person>,
        options?: RegisterDeviceOptions
    ): Promise<RegisterDeviceResponse> {
        try {
            if (!this.validateName(name)) {
                return {
                    success: false,
                    error: 'Name cannot be empty'
                }
            }

            const device: Partial<Device> = {
                $type$: 'Device',
                name,
                owner,
                displayName: options?.manufacturer && options?.model
                    ? `${options.manufacturer} ${options.model}`
                    : name,
                interfaces: new Set([networkInterfaceId]),
                description: options?.description,
                manufacturer: options?.manufacturer,
                model: options?.model
            }

            const result = await this.storeVersionedObject(device)

            return {
                success: true,
                device: {
                    idHash: result.idHash,
                    name,
                    owner,
                    displayName: device.displayName!,
                    interfaces: device.interfaces!,
                    description: options?.description,
                    manufacturer: options?.manufacturer,
                    model: options?.model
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
     * Retrieves all devices owned by a specific user
     *
     * @param owner - SHA256IdHash of the Person
     * @returns Array of Device objects with their idHash
     */
    async getDevicesByOwner(owner: SHA256IdHash<Person>): Promise<Array<Device & { idHash: SHA256IdHash<Device> }>> {
        try {
            const entries = await this.getReverseMapEntries(
                owner,
                'Device'
            )
            const devices: Array<Device & { idHash: SHA256IdHash<Device> }> = []
            for (const entry of entries) {
                // Use getObjectByIdHash to get LATEST version (not old version by hash)
                const result = await this.getObjectByIdHash(entry.idHash)
                if (result && result.obj && result.obj.$type$ === 'Device') {
                    devices.push({ ...result.obj, idHash: entry.idHash })
                }
            }
            return devices
        } catch (error) {
            return []
        }
    }

    /**
     * Updates properties of an existing device
     *
     * @param deviceId - SHA256IdHash of the Device
     * @param updates - Partial Device object with properties to update
     * @returns DeviceOperationResponse with success status
     */
    async updateDevice(
        deviceId: SHA256IdHash<Device>,
        updates: Partial<Device>
    ): Promise<DeviceOperationResponse> {
        try {
            const deviceResult = await this.getObjectByIdHash(deviceId)
            if (!deviceResult) {
                return { success: false, error: 'Device not found' }
            }

            const updatedDevice = {
                ...deviceResult.obj,
                ...updates
            }

            const result = await this.storeVersionedObject(updatedDevice)

            return {
                success: true,
                device: { idHash: result.idHash }
            }
        } catch (error) {
            return {
                success: false,
                error: (error as Error).message
            }
        }
    }

    /**
     * Marks a device as deleted (ONE.core doesn't support true deletion)
     *
     * @param deviceId - SHA256IdHash of the Device
     * @returns DeviceOperationResponse with success status
     */
    async deleteDevice(deviceId: SHA256IdHash<Device>): Promise<DeviceOperationResponse> {
        return await this.updateDevice(deviceId, { deleted: true } as any)
    }

    /**
     * Retrieves a device with all its network interface objects
     *
     * @param deviceId - SHA256IdHash of the Device
     * @returns DeviceWithNetworkInfoResponse with device and network interfaces
     */
    async getDeviceWithNetworkInfo(deviceId: SHA256IdHash<Device>): Promise<DeviceWithNetworkInfoResponse> {
        try {
            const deviceResult = await this.getObjectByIdHash(deviceId)
            if (!deviceResult) {
                return { success: false, error: 'Device not found' }
            }

            const device: Device = deviceResult.obj
            const networkInterfaces: Array<NetworkDeviceInfo | OneInstanceInfo> = []

            // Fetch all network interface objects
            if (device.interfaces && device.interfaces.size > 0) {
                for (const interfaceId of device.interfaces) {
                    const interfaceResult = await this.getObjectByIdHash(interfaceId)
                    if (interfaceResult && interfaceResult.obj) {
                        networkInterfaces.push(interfaceResult.obj)
                    }
                }
            }

            return {
                success: true,
                device: { ...device, idHash: deviceId },
                networkInterfaces
            }
        } catch (error) {
            return {
                success: false,
                error: (error as Error).message
            }
        }
    }

    /**
     * Gets or creates the Device object for the local ONE.core instance.
     *
     * This is the single source of truth for the local device's display name.
     * Creates a OneInstanceInfo referencing the local Instance, then creates
     * or retrieves the Device that references it.
     *
     * @param instanceId - SHA256IdHash of the local Instance
     * @param owner - SHA256IdHash of the owner Person
     * @param defaultDisplayName - Display name to use if creating new Device
     * @returns LocalDeviceResponse with device data and created flag
     */
    async getOrCreateLocalDevice(
        instanceId: SHA256IdHash<Instance>,
        owner: SHA256IdHash<Person>,
        defaultDisplayName: string
    ): Promise<LocalDeviceResponse> {
        try {
            // Step 1: Create or get OneInstanceInfo for this instance
            const instanceInfo: Partial<OneInstanceInfo> = {
                $type$: 'OneInstanceInfo',
                instanceId
            }
            const instanceInfoResult = await this.storeVersionedObject(instanceInfo)
            const instanceInfoIdHash = instanceInfoResult.idHash as SHA256IdHash<OneInstanceInfo>

            // Step 2: Check if a Device already exists that references this OneInstanceInfo
            const existingDevices = await this.getDevicesByOwner(owner)
            for (const device of existingDevices) {
                if (device.interfaces && device.interfaces.has(instanceInfoIdHash)) {
                    // Found existing Device for this instance - preserve user-set displayName
                    return {
                        success: true,
                        device: {
                            idHash: device.idHash,
                            name: device.name,
                            owner: device.owner,
                            displayName: device.displayName,
                            interfaces: device.interfaces,
                            description: device.description,
                            manufacturer: device.manufacturer,
                            model: device.model
                        },
                        instanceInfo: { ...instanceInfo as OneInstanceInfo, idHash: instanceInfoIdHash },
                        created: false
                    }
                }
            }

            // Step 3: No existing Device - create one
            // Use instanceId as the device name (stable ID field)
            const deviceName = `instance-${instanceId.substring(0, 8)}`
            const registerResult = await this.registerDevice(
                deviceName,
                instanceInfoIdHash,
                owner,
                { description: 'Local ONE.core instance' }
            )

            if (!registerResult.success || !registerResult.device) {
                return {
                    success: false,
                    created: false,
                    error: registerResult.error || 'Failed to create device'
                }
            }

            // Update displayName (registerDevice defaults to name if no manufacturer/model)
            await this.updateDevice(registerResult.device.idHash, {
                displayName: defaultDisplayName
            })

            return {
                success: true,
                device: {
                    ...registerResult.device,
                    displayName: defaultDisplayName
                },
                instanceInfo: { ...instanceInfo as OneInstanceInfo, idHash: instanceInfoIdHash },
                created: true
            }
        } catch (error) {
            return {
                success: false,
                created: false,
                error: (error as Error).message
            }
        }
    }

    /**
     * Gets the local Device by instance ID (convenience method)
     *
     * @param instanceId - SHA256IdHash of the local Instance
     * @param owner - SHA256IdHash of the owner Person
     * @returns Device if found, null otherwise
     */
    async getLocalDevice(
        instanceId: SHA256IdHash<Instance>,
        owner: SHA256IdHash<Person>
    ): Promise<(Device & { idHash: SHA256IdHash<Device> }) | null> {
        try {
            // Get OneInstanceInfo idHash for this instance
            const instanceInfo: Partial<OneInstanceInfo> = {
                $type$: 'OneInstanceInfo',
                instanceId
            }
            const instanceInfoResult = await this.storeVersionedObject(instanceInfo)
            const instanceInfoIdHash = instanceInfoResult.idHash as SHA256IdHash<OneInstanceInfo>

            // Find Device that references this OneInstanceInfo
            const devices = await this.getDevicesByOwner(owner)
            for (const device of devices) {
                if (device.interfaces && device.interfaces.has(instanceInfoIdHash)) {
                    return device
                }
            }
            return null
        } catch (error) {
            return null
        }
    }
}
