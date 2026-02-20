import { describe, it, expect, beforeEach, vi } from 'vitest'
import { QuicVCDiscoveryAdapter } from './QuicVCDiscoveryAdapter.js'
import type { NetworkDeviceInfoPlan } from '../plans/NetworkDeviceInfoPlan.js'
import type { DiscoveredDevice } from '@refinio/connection.core'

describe('QuicVCDiscoveryAdapter', () => {
    let adapter: QuicVCDiscoveryAdapter
    let mockNetworkDeviceInfoPlan: any
    let mockDiscoveryService: any

    beforeEach(() => {
        mockNetworkDeviceInfoPlan = {
            createOrUpdateFromDiscovery: vi.fn().mockResolvedValue({
                success: true,
                networkDeviceInfo: {
                    idHash: 'mock-id-hash',
                    mac: 'AA:BB:CC:DD:EE:FF',
                    networkType: 'wifi',
                    advertisedName: 'Test Device',
                    ip: '192.168.1.100',
                    lastSeen: Date.now()
                }
            })
        }

        mockDiscoveryService = {
            onDeviceDiscovered: vi.fn(),
            onDeviceLost: vi.fn()
        }

        adapter = new QuicVCDiscoveryAdapter(mockNetworkDeviceInfoPlan)
    })

    describe('initialize', () => {
        it('should register device discovered callback', async () => {
            await adapter.initialize(mockDiscoveryService)

            expect(mockDiscoveryService.onDeviceDiscovered).toHaveBeenCalledWith(
                expect.any(Function)
            )
        })

        it('should register device lost callback', async () => {
            await adapter.initialize(mockDiscoveryService)

            expect(mockDiscoveryService.onDeviceLost).toHaveBeenCalledWith(
                expect.any(Function)
            )
        })
    })

    describe('onDeviceDiscovered', () => {
        it('should transform QuicVC device to NetworkDeviceInfo and store it', async () => {
            const quicvcDevice: DiscoveredDevice = {
                deviceId: 'esp32-device-001',
                address: '192.168.1.100',
                port: 49498,
                credential: {
                    id: 'did:example:123',
                    credentialSubject: {
                        id: 'did:example:123',
                        publicKeyHex: 'abcd1234',
                        deviceId: 'esp32-device-001'
                    },
                    proof: {
                        proofValue: 'signature-value'
                    }
                },
                discoveryMethod: 'udp',
                rssi: -45,
                discoveredAt: Date.now() - 1000,
                lastSeen: Date.now()
            }

            await adapter.initialize(mockDiscoveryService)

            // Get the callback that was registered
            const onDeviceDiscoveredCallback = mockDiscoveryService.onDeviceDiscovered.mock.calls[0][0]
            await onDeviceDiscoveredCallback(quicvcDevice)

            expect(mockNetworkDeviceInfoPlan.createOrUpdateFromDiscovery).toHaveBeenCalledWith(
                expect.objectContaining({
                    mac: expect.stringMatching(/^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$/),
                    networkType: 'wifi',
                    advertisedName: 'esp32-device-001',
                    ip: '192.168.1.100',
                    deviceId: 'esp32-device-001'
                })
            )
        })

        it('should handle BTLE discovery method', async () => {
            const btleDevice: DiscoveredDevice = {
                deviceId: 'btle-device-001',
                address: '192.168.1.101',
                port: 49498,
                credential: {
                    id: 'did:example:456',
                    credentialSubject: {
                        id: 'did:example:456',
                        publicKeyHex: 'efgh5678',
                        deviceId: 'btle-device-001'
                    },
                    proof: {
                        proofValue: 'signature-value'
                    }
                },
                discoveryMethod: 'btle',
                rssi: -60,
                discoveredAt: Date.now() - 1000,
                lastSeen: Date.now()
            }

            await adapter.initialize(mockDiscoveryService)

            const onDeviceDiscoveredCallback = mockDiscoveryService.onDeviceDiscovered.mock.calls[0][0]
            await onDeviceDiscoveredCallback(btleDevice)

            expect(mockNetworkDeviceInfoPlan.createOrUpdateFromDiscovery).toHaveBeenCalledWith(
                expect.objectContaining({
                    networkType: 'btle',
                    rssi: -60
                })
            )
        })

        it('should generate MAC address from device ID if not available', async () => {
            const device: DiscoveredDevice = {
                deviceId: 'device-without-mac',
                address: '192.168.1.102',
                port: 49498,
                credential: {
                    id: 'did:example:789',
                    credentialSubject: {
                        id: 'did:example:789',
                        publicKeyHex: 'ijkl9012',
                        deviceId: 'device-without-mac'
                    },
                    proof: {
                        proofValue: 'signature-value'
                    }
                },
                discoveryMethod: 'udp',
                discoveredAt: Date.now() - 1000,
                lastSeen: Date.now()
            }

            await adapter.initialize(mockDiscoveryService)

            const onDeviceDiscoveredCallback = mockDiscoveryService.onDeviceDiscovered.mock.calls[0][0]
            await onDeviceDiscoveredCallback(device)

            // Should generate a valid MAC address
            const call = mockNetworkDeviceInfoPlan.createOrUpdateFromDiscovery.mock.calls[0][0]
            expect(call.mac).toMatch(/^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$/)
        })

        it('should handle errors gracefully', async () => {
            mockNetworkDeviceInfoPlan.createOrUpdateFromDiscovery.mockRejectedValue(
                new Error('Storage error')
            )

            const device: DiscoveredDevice = {
                deviceId: 'error-device',
                address: '192.168.1.103',
                port: 49498,
                credential: {
                    id: 'did:example:error',
                    credentialSubject: {
                        id: 'did:example:error',
                        publicKeyHex: 'error',
                        deviceId: 'error-device'
                    },
                    proof: {
                        proofValue: 'signature-value'
                    }
                },
                discoveryMethod: 'udp',
                discoveredAt: Date.now() - 1000,
                lastSeen: Date.now()
            }

            await adapter.initialize(mockDiscoveryService)

            const onDeviceDiscoveredCallback = mockDiscoveryService.onDeviceDiscovered.mock.calls[0][0]

            // Should not throw
            await expect(onDeviceDiscoveredCallback(device)).resolves.toBeUndefined()
        })
    })

    describe('onDeviceLost', () => {
        it('should handle device lost event', async () => {
            await adapter.initialize(mockDiscoveryService)

            const onDeviceLostCallback = mockDiscoveryService.onDeviceLost.mock.calls[0][0]
            await onDeviceLostCallback('lost-device-id')

            // Currently just logs - no assertions needed
            expect(mockDiscoveryService.onDeviceLost).toHaveBeenCalled()
        })
    })

    describe('shutdown', () => {
        it('should cleanup when shutdown is called', async () => {
            await adapter.initialize(mockDiscoveryService)
            await adapter.shutdown()

            // Should complete without errors
            expect(true).toBe(true)
        })
    })

    describe('transformQuicVCToNetworkDeviceInfo', () => {
        it('should transform UDP discovery to WiFi network type', () => {
            const device: DiscoveredDevice = {
                deviceId: 'udp-device',
                address: '192.168.1.200',
                port: 49498,
                credential: {
                    id: 'did:example:udp',
                    credentialSubject: {
                        id: 'did:example:udp',
                        publicKeyHex: 'udpkey',
                        deviceId: 'udp-device'
                    },
                    proof: {
                        proofValue: 'signature'
                    }
                },
                discoveryMethod: 'udp',
                discoveredAt: Date.now(),
                lastSeen: Date.now()
            }

            const result = adapter.transformQuicVCToNetworkDeviceInfo(device)

            expect(result.networkType).toBe('wifi')
            expect(result.ip).toBe('192.168.1.200')
        })

        it('should extract firmware version from credential', () => {
            const device: DiscoveredDevice = {
                deviceId: 'fw-device',
                address: '192.168.1.201',
                port: 49498,
                credential: {
                    id: 'did:example:fw',
                    credentialSubject: {
                        id: 'did:example:fw',
                        publicKeyHex: 'fwkey',
                        deviceId: 'fw-device'
                    },
                    proof: {
                        proofValue: 'signature'
                    },
                    $type$: 'DeviceCredential'
                },
                discoveryMethod: 'udp',
                discoveredAt: Date.now(),
                lastSeen: Date.now()
            }

            const result = adapter.transformQuicVCToNetworkDeviceInfo(device)

            expect(result.deviceId).toBe('fw-device')
            expect(result.firmwareVersion).toBe('DeviceCredential')
        })
    })

    describe('generateMacFromDeviceId', () => {
        it('should generate consistent MAC addresses for same device ID', () => {
            const deviceId = 'test-device-123'
            const mac1 = adapter.generateMacFromDeviceId(deviceId)
            const mac2 = adapter.generateMacFromDeviceId(deviceId)

            expect(mac1).toBe(mac2)
            expect(mac1).toMatch(/^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$/)
        })

        it('should generate different MAC addresses for different device IDs', () => {
            const mac1 = adapter.generateMacFromDeviceId('device-1')
            const mac2 = adapter.generateMacFromDeviceId('device-2')

            expect(mac1).not.toBe(mac2)
        })

        it('should generate valid MAC address format', () => {
            const mac = adapter.generateMacFromDeviceId('any-device')

            expect(mac).toMatch(/^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$/)
        })
    })
})
