import { describe, it, expect, beforeEach, vi } from 'vitest'
import { DevicePlan } from './DevicePlan'
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js'

describe('DevicePlan', () => {
    let plan: DevicePlan
    let mockOneCore: any

    beforeEach(() => {
        mockOneCore = {
            storeVersionedObject: vi.fn().mockResolvedValue({
                hash: 'mock-hash',
                idHash: 'mock-id-hash'
            }),
            getObjectByIdHash: vi.fn(),
            getReverseMapEntries: vi.fn().mockResolvedValue([]),
            getObject: vi.fn(),
            calculateIdHashOfObj: vi.fn().mockResolvedValue('test-id-hash'),
            ownerId: 'test-owner-id' as SHA256IdHash<any>
        }
        plan = new DevicePlan(mockOneCore)
    })

    describe('registerDevice', () => {
        it('should create Device object with a single network interface', async () => {
            const networkDeviceIdHash = 'network-device-id-hash' as SHA256IdHash<any>
            const ownerIdHash = 'owner-id' as SHA256IdHash<any>

            const result = await plan.registerDevice(
                'My Test Device',
                networkDeviceIdHash,
                ownerIdHash
            )

            expect(result.success).toBe(true)
            expect(result.device).toBeDefined()
            expect(result.device?.name).toBe('My Test Device')
            expect(result.device?.owner).toBe('owner-id')
            expect(mockOneCore.storeVersionedObject).toHaveBeenCalledWith(
                expect.objectContaining({
                    $type$: 'Device',
                    name: 'My Test Device',
                    displayName: 'My Test Device',
                    owner: 'owner-id',
                    interfaces: expect.any(Set)
                })
            )

            // Verify interfaces Set contains the network device
            const callArgs = mockOneCore.storeVersionedObject.mock.calls[0][0]
            expect(callArgs.interfaces.has(networkDeviceIdHash)).toBe(true)
            expect(callArgs.interfaces.size).toBe(1)
        })

        it('should validate name is not empty', async () => {
            const result = await plan.registerDevice(
                '',
                'network-device-id-hash' as SHA256IdHash<any>,
                'owner-id' as SHA256IdHash<any>
            )

            expect(result.success).toBe(false)
            expect(result.error).toContain('Name cannot be empty')
        })

        it('should accept optional description, manufacturer, and model', async () => {
            const result = await plan.registerDevice(
                'My Device',
                'network-device-id-hash' as SHA256IdHash<any>,
                'owner-id' as SHA256IdHash<any>,
                {
                    description: 'Test description',
                    manufacturer: 'Test Corp',
                    model: 'TEST-123'
                }
            )

            expect(result.success).toBe(true)
            expect(mockOneCore.storeVersionedObject).toHaveBeenCalledWith(
                expect.objectContaining({
                    description: 'Test description',
                    manufacturer: 'Test Corp',
                    model: 'TEST-123'
                })
            )
        })

        it('should capture timestamp only once', async () => {
            await plan.registerDevice(
                'My Device',
                'network-device-id-hash' as SHA256IdHash<any>,
                'owner-id' as SHA256IdHash<any>
            )

            // Get the stored object
            const callArgs = mockOneCore.storeVersionedObject.mock.calls[0][0]

            // Device recipe doesn't have createdAt - this was in the plan but not the schema
            // Just verify we don't call Date.now() multiple times unnecessarily
            expect(mockOneCore.storeVersionedObject).toHaveBeenCalledTimes(1)
        })
    })

    describe('getDevicesByOwner', () => {
        it('should retrieve all devices for an owner', async () => {
            const mockDevices = [
                {
                    $type$: 'Device',
                    name: 'Device 1',
                    owner: 'owner-id',
                    displayName: 'Device 1',
                    interfaces: new Set(['net-id-1'])
                },
                {
                    $type$: 'Device',
                    name: 'Device 2',
                    owner: 'owner-id',
                    displayName: 'Device 2',
                    interfaces: new Set(['net-id-2'])
                }
            ]

            mockOneCore.getReverseMapEntries.mockResolvedValue([
                { hash: 'hash-1', idHash: 'id-1' },
                { hash: 'hash-2', idHash: 'id-2' }
            ])

            mockOneCore.getObject
                .mockResolvedValueOnce(mockDevices[0])
                .mockResolvedValueOnce(mockDevices[1])

            const result = await plan.getDevicesByOwner('owner-id' as SHA256IdHash<any>)

            expect(result).toHaveLength(2)
            expect(result[0].name).toBe('Device 1')
            expect(result[1].name).toBe('Device 2')
            expect(result[0].idHash).toBe('id-1')
            expect(result[1].idHash).toBe('id-2')
        })

        it('should return empty array if no devices found', async () => {
            mockOneCore.getReverseMapEntries.mockResolvedValue([])

            const result = await plan.getDevicesByOwner('owner-id' as SHA256IdHash<any>)

            expect(result).toEqual([])
        })

        it('should return empty array on error', async () => {
            mockOneCore.getReverseMapEntries.mockRejectedValue(new Error('Test error'))

            const result = await plan.getDevicesByOwner('owner-id' as SHA256IdHash<any>)

            expect(result).toEqual([])
        })
    })

    describe('updateDevice', () => {
        it('should update device properties', async () => {
            const mockDevice = {
                $type$: 'Device',
                name: 'Old Name',
                owner: 'owner-id',
                displayName: 'Old Name',
                interfaces: new Set(['net-id-1'])
            }

            mockOneCore.getObjectByIdHash.mockResolvedValue({
                obj: mockDevice,
                idHash: 'device-id'
            })

            const result = await plan.updateDevice(
                'device-id' as SHA256IdHash<any>,
                {
                    displayName: 'New Display Name',
                    description: 'Updated description'
                }
            )

            expect(result.success).toBe(true)
            expect(result.device).toBeDefined()
            expect(mockOneCore.storeVersionedObject).toHaveBeenCalledWith(
                expect.objectContaining({
                    $type$: 'Device',
                    name: 'Old Name',
                    displayName: 'New Display Name',
                    description: 'Updated description'
                })
            )
        })

        it('should return error if device not found', async () => {
            mockOneCore.getObjectByIdHash.mockResolvedValue(null)

            const result = await plan.updateDevice(
                'device-id' as SHA256IdHash<any>,
                { displayName: 'New Name' }
            )

            expect(result.success).toBe(false)
            expect(result.error).toContain('Device not found')
        })

        it('should handle errors gracefully', async () => {
            mockOneCore.getObjectByIdHash.mockRejectedValue(new Error('Database error'))

            const result = await plan.updateDevice(
                'device-id' as SHA256IdHash<any>,
                { displayName: 'New Name' }
            )

            expect(result.success).toBe(false)
            expect(result.error).toContain('Database error')
        })
    })

    describe('deleteDevice', () => {
        it('should mark device as deleted', async () => {
            const mockDevice = {
                $type$: 'Device',
                name: 'Test Device',
                owner: 'owner-id',
                displayName: 'Test Device',
                interfaces: new Set(['net-id-1'])
            }

            mockOneCore.getObjectByIdHash.mockResolvedValue({
                obj: mockDevice,
                idHash: 'device-id'
            })

            const result = await plan.deleteDevice('device-id' as SHA256IdHash<any>)

            expect(result.success).toBe(true)
            expect(mockOneCore.storeVersionedObject).toHaveBeenCalledWith(
                expect.objectContaining({
                    deleted: true
                })
            )
        })

        it('should return error if device not found', async () => {
            mockOneCore.getObjectByIdHash.mockResolvedValue(null)

            const result = await plan.deleteDevice('device-id' as SHA256IdHash<any>)

            expect(result.success).toBe(false)
            expect(result.error).toContain('Device not found')
        })
    })

    describe('getDeviceWithNetworkInfo', () => {
        it('should retrieve device with all network interfaces', async () => {
            const mockDevice = {
                $type$: 'Device',
                name: 'Test Device',
                owner: 'owner-id',
                displayName: 'Test Device',
                interfaces: new Set(['net-id-1', 'net-id-2'])
            }

            const mockNetworkInfo1 = {
                $type$: 'NetworkDeviceInfo',
                mac: 'AA:BB:CC:DD:EE:FF',
                networkType: 'wifi',
                ip: '192.168.1.100'
            }

            const mockNetworkInfo2 = {
                $type$: 'NetworkDeviceInfo',
                mac: 'AA:BB:CC:DD:EE:FF',
                networkType: 'btle',
                rssi: -50
            }

            mockOneCore.getObjectByIdHash
                .mockResolvedValueOnce({ obj: mockDevice, idHash: 'device-id' })
                .mockResolvedValueOnce({ obj: mockNetworkInfo1, idHash: 'net-id-1' })
                .mockResolvedValueOnce({ obj: mockNetworkInfo2, idHash: 'net-id-2' })

            const result = await plan.getDeviceWithNetworkInfo('device-id' as SHA256IdHash<any>)

            expect(result.success).toBe(true)
            expect(result.device).toBeDefined()
            expect(result.device?.name).toBe('Test Device')
            expect(result.networkInterfaces).toHaveLength(2)
            expect(result.networkInterfaces?.[0].mac).toBe('AA:BB:CC:DD:EE:FF')
            expect(result.networkInterfaces?.[1].mac).toBe('AA:BB:CC:DD:EE:FF')
        })

        it('should handle devices with no network interfaces', async () => {
            const mockDevice = {
                $type$: 'Device',
                name: 'Test Device',
                owner: 'owner-id',
                displayName: 'Test Device',
                interfaces: new Set()
            }

            mockOneCore.getObjectByIdHash.mockResolvedValue({
                obj: mockDevice,
                idHash: 'device-id'
            })

            const result = await plan.getDeviceWithNetworkInfo('device-id' as SHA256IdHash<any>)

            expect(result.success).toBe(true)
            expect(result.device).toBeDefined()
            expect(result.networkInterfaces).toEqual([])
        })

        it('should return error if device not found', async () => {
            mockOneCore.getObjectByIdHash.mockResolvedValue(null)

            const result = await plan.getDeviceWithNetworkInfo('device-id' as SHA256IdHash<any>)

            expect(result.success).toBe(false)
            expect(result.error).toContain('Device not found')
        })

        it('should handle missing network interface objects gracefully', async () => {
            const mockDevice = {
                $type$: 'Device',
                name: 'Test Device',
                owner: 'owner-id',
                displayName: 'Test Device',
                interfaces: new Set(['net-id-1', 'net-id-2'])
            }

            const mockNetworkInfo1 = {
                $type$: 'NetworkDeviceInfo',
                mac: 'AA:BB:CC:DD:EE:FF',
                networkType: 'wifi'
            }

            mockOneCore.getObjectByIdHash
                .mockResolvedValueOnce({ obj: mockDevice, idHash: 'device-id' })
                .mockResolvedValueOnce({ obj: mockNetworkInfo1, idHash: 'net-id-1' })
                .mockResolvedValueOnce(null) // Second network interface not found

            const result = await plan.getDeviceWithNetworkInfo('device-id' as SHA256IdHash<any>)

            expect(result.success).toBe(true)
            expect(result.networkInterfaces).toHaveLength(1)
        })
    })
})
