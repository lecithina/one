/**
 * QuicVCDiscoveryAdapter Integration Example
 *
 * This file demonstrates how to integrate the QuicVCDiscoveryAdapter
 * with a QuicVC discovery service in your application.
 *
 * NOTE: This is an example only - not meant to be run directly.
 */

import type { QuicVCDiscoveryAdapter, DiscoveredDevice, DiscoveryServiceAdapter } from './QuicVCDiscoveryAdapter.js'
import type { NetworkDeviceInfoPlan } from '../plans/NetworkDeviceInfoPlan.js'

/**
 * Example: Setting up QuicVC discovery in an Electron main process
 */
export async function setupQuicVCDiscoveryInElectron(nodeOneCore: any) {
    // 1. Create the NetworkDeviceInfoPlan
    const { NetworkDeviceInfoPlan } = await import('../plans/NetworkDeviceInfoPlan.js')
    const networkDeviceInfoPlan = new NetworkDeviceInfoPlan(nodeOneCore)

    // 2. Create the adapter
    const { QuicVCDiscoveryAdapter } = await import('./QuicVCDiscoveryAdapter.js')
    const adapter = new QuicVCDiscoveryAdapter(networkDeviceInfoPlan)

    // 3. Create or get your QuicVC discovery service
    // This would come from your QuicVC implementation (e.g., lama.cube's QuicVCDiscovery)
    const discoveryService = await createQuicVCDiscoveryService()

    // 4. Initialize the adapter with the discovery service
    await adapter.initialize(discoveryService)

    console.log('[Device Discovery] QuicVC discovery adapter initialized')

    // 5. Return the adapter for cleanup later
    return adapter
}

/**
 * Example: Creating a discovery service wrapper
 *
 * This shows how to wrap an existing QuicVC discovery implementation
 * to match the DiscoveryService interface expected by the adapter.
 */
async function createQuicVCDiscoveryService(): Promise<DiscoveryServiceAdapter> {
    // Import your platform-specific QuicVC discovery
    // Example: from lama.cube
    // @ts-ignore - This is an example import, actual path depends on your platform
    const { QuicVCDiscovery } = await import('@lama/cube/core/quicvc-discovery')

    const ownDeviceId = 'my-device-id'
    const ownDeviceName = 'My Device'
    const quicvcDiscovery = new QuicVCDiscovery(ownDeviceId, ownDeviceName)

    await quicvcDiscovery.initialize()
    await quicvcDiscovery.startListening()

    // Wrap it to match DiscoveryService interface
    return {
        onDeviceDiscovered: (callback: (device: DiscoveredDevice) => void) => {
            quicvcDiscovery.onPeerDiscovered((peer: any) => {
                // Transform peer to DiscoveredDevice format
                const device: DiscoveredDevice = {
                    deviceId: peer.id,
                    address: peer.address.split(':')[0],
                    port: parseInt(peer.address.split(':')[1]) || 49498,
                    credential: peer.credential || createMockCredential(peer.id),
                    discoveryMethod: 'udp',
                    discoveredAt: peer.discoveredAt,
                    lastSeen: peer.lastSeenAt
                }
                callback(device)
            })
        },
        onDeviceLost: (callback: (deviceId: string) => void) => {
            quicvcDiscovery.onPeerLost(callback)
        }
    }
}

/**
 * Example: Cleanup on shutdown
 */
export async function shutdownQuicVCDiscovery(adapter: QuicVCDiscoveryAdapter) {
    await adapter.shutdown()
    console.log('[Device Discovery] QuicVC discovery adapter shut down')
}

/**
 * Helper: Create a mock credential for devices that don't provide one
 */
function createMockCredential(deviceId: string) {
    return {
        id: `did:device:${deviceId}`,
        credentialSubject: {
            id: `did:device:${deviceId}`,
            publicKeyHex: '00',
            deviceId: deviceId
        },
        proof: {
            proofValue: 'mock'
        }
    }
}

/**
 * Example: Using the adapter in a React Native app
 */
export async function setupQuicVCDiscoveryInReactNative(nodeOneCore: any) {
    const { NetworkDeviceInfoPlan } = await import('../plans/NetworkDeviceInfoPlan.js')
    const networkDeviceInfoPlan = new NetworkDeviceInfoPlan(nodeOneCore)

    const { QuicVCDiscoveryAdapter } = await import('./QuicVCDiscoveryAdapter.js')
    const adapter = new QuicVCDiscoveryAdapter(networkDeviceInfoPlan)

    // In React Native, you might use a different discovery implementation
    // Example: using react-native-udp or react-native-ble-plx
    const discoveryService = await createReactNativeDiscoveryService()

    await adapter.initialize(discoveryService)

    return adapter
}

async function createReactNativeDiscoveryService(): Promise<DiscoveryServiceAdapter> {
    // This would integrate with React Native BLE or UDP modules
    // Implementation depends on your specific React Native setup

    const callbacks: {
        onDiscovered: ((device: DiscoveredDevice) => void)[]
        onLost: ((deviceId: string) => void)[]
    } = {
        onDiscovered: [],
        onLost: []
    }

    // Set up BLE scanning or UDP listening here
    // When devices are discovered, call the callbacks

    return {
        onDeviceDiscovered: (callback: (device: DiscoveredDevice) => void) => {
            callbacks.onDiscovered.push(callback)
        },
        onDeviceLost: (callback: (deviceId: string) => void) => {
            callbacks.onLost.push(callback)
        }
    }
}

/**
 * Example: Manual device addition
 *
 * Sometimes you want to manually add a device without discovery.
 * This shows how to do that using the adapter.
 */
export async function manuallyAddDevice(
    adapter: QuicVCDiscoveryAdapter,
    deviceInfo: {
        deviceId: string
        address: string
        port: number
        credential?: any
    }
) {
    const device: DiscoveredDevice = {
        deviceId: deviceInfo.deviceId,
        address: deviceInfo.address,
        port: deviceInfo.port,
        credential: deviceInfo.credential || {
            id: `did:device:${deviceInfo.deviceId}`,
            credentialSubject: {
                id: `did:device:${deviceInfo.deviceId}`,
                publicKeyHex: '00',
                deviceId: deviceInfo.deviceId
            },
            proof: {
                proofValue: 'manual'
            }
        },
        discoveryMethod: 'manual',
        discoveredAt: Date.now(),
        lastSeen: Date.now()
    }

    // Transform and store the device
    const discoveryData = adapter.transformQuicVCToNetworkDeviceInfo(device)

    return discoveryData
}
