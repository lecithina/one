import { describe, it, expect, beforeEach, vi } from 'vitest'
import { DeviceDiscoveryPlan } from './DeviceDiscoveryPlan'
import { NetworkDeviceInfoPlan } from './NetworkDeviceInfoPlan'
import { DevicePlan } from './DevicePlan'
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js'

describe('DeviceDiscoveryPlan', () => {
    let plan: DeviceDiscoveryPlan
    let mockOneCore: any
    let networkDeviceInfoPlan: NetworkDeviceInfoPlan
    let devicePlan: DevicePlan

    beforeEach(() => {
        mockOneCore = {
            getReverseMapEntries: vi.fn().mockResolvedValue([]),
            getObject: vi.fn(),
            storeVersionedObject: vi.fn().mockResolvedValue({
                hash: 'mock-hash',
                idHash: 'mock-id-hash'
            }),
            getObjectByIdHash: vi.fn(),
            calculateIdHashOfObj: vi.fn().mockResolvedValue('test-id-hash'),
            ownerId: 'test-owner-id' as SHA256IdHash<any>
        }
        networkDeviceInfoPlan = new NetworkDeviceInfoPlan(mockOneCore)
        devicePlan = new DevicePlan(mockOneCore)
        plan = new DeviceDiscoveryPlan(mockOneCore, networkDeviceInfoPlan, devicePlan)
    })

    describe('getUnregisteredDevices', () => {
        it('should return NetworkDeviceInfo not linked to Device', async () => {
            // Mock NetworkDeviceInfo entries - getReverseMapEntries called once for NetworkDeviceInfo
            mockOneCore.getReverseMapEntries.mockResolvedValueOnce([
                { hash: 'net-hash-1', idHash: 'net-id-1' },
                { hash: 'net-hash-2', idHash: 'net-id-2' }
            ])

            // Mock NetworkDeviceInfo objects - getObject called for each NetworkDeviceInfo
            mockOneCore.getObject
                .mockResolvedValueOnce({
                    $type$: 'NetworkDeviceInfo',
                    mac: 'AA:BB:CC:DD:EE:FF',
                    networkType: 'wifi',
                    advertisedName: 'Device 1',
                    ip: '192.168.1.100'
                })
                .mockResolvedValueOnce({
                    $type$: 'NetworkDeviceInfo',
                    mac: '11:22:33:44:55:66',
                    networkType: 'wifi',
                    advertisedName: 'Device 2',
                    ip: '192.168.1.101'
                })

            // Mock Device entries - getReverseMapEntries called once for Device
            mockOneCore.getReverseMapEntries.mockResolvedValueOnce([
                { hash: 'dev-hash-1', idHash: 'dev-id-1' }
            ])

            // Mock Device object - getObject called once for the Device
            mockOneCore.getObject.mockResolvedValueOnce({
                $type$: 'Device',
                name: 'Registered Device',
                owner: 'test-owner-id',
                displayName: 'Registered Device',
                interfaces: new Set(['net-id-1']) // Only first network device is registered
            })

            const result = await plan.getUnregisteredDevices('test-owner-id' as SHA256IdHash<any>)

            // Should return only the second device (net-id-2) since first is registered
            expect(result).toHaveLength(1)
            expect(result[0].mac).toBe('11:22:33:44:55:66')
            expect(result[0].idHash).toBe('net-id-2')
        })

        it('should return all NetworkDeviceInfo when no devices registered', async () => {
            // Mock NetworkDeviceInfo entries
            mockOneCore.getReverseMapEntries.mockResolvedValueOnce([
                { hash: 'net-hash-1', idHash: 'net-id-1' }
            ])

            mockOneCore.getObject.mockResolvedValueOnce({
                $type$: 'NetworkDeviceInfo',
                mac: 'AA:BB:CC:DD:EE:FF',
                networkType: 'wifi',
                advertisedName: 'Device 1'
            })

            // Mock empty Device entries
            mockOneCore.getReverseMapEntries.mockResolvedValueOnce([])

            const result = await plan.getUnregisteredDevices('test-owner-id' as SHA256IdHash<any>)

            expect(result).toHaveLength(1)
            expect(result[0].mac).toBe('AA:BB:CC:DD:EE:FF')
        })

        it('should return empty array when all devices registered', async () => {
            // Mock NetworkDeviceInfo entries
            mockOneCore.getReverseMapEntries.mockResolvedValueOnce([
                { hash: 'net-hash-1', idHash: 'net-id-1' }
            ])

            mockOneCore.getObject.mockResolvedValueOnce({
                $type$: 'NetworkDeviceInfo',
                mac: 'AA:BB:CC:DD:EE:FF',
                networkType: 'wifi',
                advertisedName: 'Device 1'
            })

            // Mock Device entries - all network devices registered
            mockOneCore.getReverseMapEntries.mockResolvedValueOnce([
                { hash: 'dev-hash-1', idHash: 'dev-id-1' }
            ])

            mockOneCore.getObject.mockResolvedValueOnce({
                $type$: 'Device',
                name: 'My Device',
                owner: 'test-owner-id',
                displayName: 'My Device',
                interfaces: new Set(['net-id-1'])
            })

            const result = await plan.getUnregisteredDevices('test-owner-id' as SHA256IdHash<any>)

            expect(result).toEqual([])
        })

        it('should handle devices with multiple interfaces', async () => {
            // Mock NetworkDeviceInfo entries
            mockOneCore.getReverseMapEntries.mockResolvedValueOnce([
                { hash: 'net-hash-1', idHash: 'net-id-1' },
                { hash: 'net-hash-2', idHash: 'net-id-2' }
            ])

            mockOneCore.getObject
                .mockResolvedValueOnce({
                    $type$: 'NetworkDeviceInfo',
                    mac: 'AA:BB:CC:DD:EE:FF',
                    networkType: 'wifi',
                    advertisedName: 'Device WiFi'
                })
                .mockResolvedValueOnce({
                    $type$: 'NetworkDeviceInfo',
                    mac: 'AA:BB:CC:DD:EE:FF',
                    networkType: 'btle',
                    advertisedName: 'Device BTLE'
                })

            // Mock Device with multiple interfaces
            mockOneCore.getReverseMapEntries.mockResolvedValueOnce([
                { hash: 'dev-hash-1', idHash: 'dev-id-1' }
            ])

            mockOneCore.getObject.mockResolvedValueOnce({
                $type$: 'Device',
                name: 'My Device',
                owner: 'test-owner-id',
                displayName: 'My Device',
                interfaces: new Set(['net-id-1', 'net-id-2']) // Both interfaces registered
            })

            const result = await plan.getUnregisteredDevices('test-owner-id' as SHA256IdHash<any>)

            expect(result).toEqual([])
        })

        it('should return empty array on error', async () => {
            mockOneCore.getReverseMapEntries.mockRejectedValue(new Error('Database error'))

            const result = await plan.getUnregisteredDevices('test-owner-id' as SHA256IdHash<any>)

            expect(result).toEqual([])
        })
    })

    describe('handleQuicVCDiscovery', () => {
        it('should create or update NetworkDeviceInfo from discovery data', async () => {
            const discoveryData = {
                mac: 'AA:BB:CC:DD:EE:FF',
                networkType: 'wifi' as const,
                advertisedName: 'QuicVC Device',
                ip: '192.168.1.100',
                firmwareVersion: '2.0.0'
            }

            // Spy on networkDeviceInfoPlan's method
            const createOrUpdateSpy = vi.spyOn(networkDeviceInfoPlan, 'createOrUpdateFromDiscovery')
            createOrUpdateSpy.mockResolvedValue({
                success: true,
                networkDeviceInfo: {
                    idHash: 'test-id-hash' as SHA256IdHash<any>,
                    mac: 'AA:BB:CC:DD:EE:FF',
                    networkType: 'wifi',
                    advertisedName: 'QuicVC Device',
                    ip: '192.168.1.100',
                    lastSeen: Date.now()
                }
            })

            await plan.handleQuicVCDiscovery(discoveryData)

            expect(createOrUpdateSpy).toHaveBeenCalledWith(discoveryData)
            expect(createOrUpdateSpy).toHaveBeenCalledTimes(1)
        })

        it('should handle errors gracefully', async () => {
            const discoveryData = {
                mac: 'INVALID-MAC',
                networkType: 'wifi' as const,
                advertisedName: 'Bad Device'
            }

            const createOrUpdateSpy = vi.spyOn(networkDeviceInfoPlan, 'createOrUpdateFromDiscovery')
            createOrUpdateSpy.mockResolvedValue({
                success: false,
                error: 'Invalid MAC address format'
            })

            // Should not throw
            await expect(plan.handleQuicVCDiscovery(discoveryData)).resolves.toBeUndefined()
        })
    })
})
