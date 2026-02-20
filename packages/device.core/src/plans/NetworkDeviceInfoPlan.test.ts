import { describe, it, expect, beforeEach, vi } from 'vitest'
import { NetworkDeviceInfoPlan } from './NetworkDeviceInfoPlan'

describe('NetworkDeviceInfoPlan', () => {
    let plan: NetworkDeviceInfoPlan
    let mockOneCore: any

    beforeEach(() => {
        mockOneCore = {
            storeVersionedObject: vi.fn().mockResolvedValue({
                hash: 'mock-hash',
                idHash: 'mock-id-hash'
            }),
            getObjectByIdHash: vi.fn().mockResolvedValue(null),
            calculateIdHashOfObj: vi.fn().mockResolvedValue('test-id-hash'),
            getReverseMapEntries: vi.fn().mockResolvedValue([]),
            getObject: vi.fn()
        }
        plan = new NetworkDeviceInfoPlan(mockOneCore)
    })

    describe('createOrUpdateFromDiscovery', () => {
        it('should create new NetworkDeviceInfo from discovery data', async () => {
            const discoveryData = {
                mac: 'AA:BB:CC:DD:EE:FF',
                networkType: 'wifi' as const,
                advertisedName: 'Test Device',
                ip: '192.168.1.100',
                hostname: 'test-device.local',
                firmwareVersion: '1.0.0'
            }

            const result = await plan.createOrUpdateFromDiscovery(discoveryData)

            expect(result.success).toBe(true)
            expect(result.networkDeviceInfo).toBeDefined()
            expect(result.networkDeviceInfo?.mac).toBe('AA:BB:CC:DD:EE:FF')
            expect(result.networkDeviceInfo?.networkType).toBe('wifi')
            expect(mockOneCore.storeVersionedObject).toHaveBeenCalledWith(
                expect.objectContaining({
                    $type$: 'NetworkDeviceInfo',
                    mac: 'AA:BB:CC:DD:EE:FF',
                    networkType: 'wifi',
                    advertisedName: 'Test Device',
                    ip: '192.168.1.100',
                    lastSeen: expect.any(Number)
                })
            )
        })

        it('should reject invalid MAC address', async () => {
            const discoveryData = {
                mac: 'INVALID-MAC',
                networkType: 'wifi' as const,
                advertisedName: 'Test Device'
            }

            const result = await plan.createOrUpdateFromDiscovery(discoveryData)

            expect(result.success).toBe(false)
            expect(result.error).toContain('Invalid MAC address format')
        })
    })

    describe('getByMac', () => {
        it('should get NetworkDeviceInfo by MAC address', async () => {
            const mockDevice = {
                $type$: 'NetworkDeviceInfo',
                mac: 'AA:BB:CC:DD:EE:FF',
                networkType: 'wifi',
                advertisedName: 'Test Device',
                ip: '192.168.1.100',
                lastSeen: Date.now()
            }

            mockOneCore.getObjectByIdHash.mockResolvedValue({
                obj: mockDevice,
                idHash: 'test-id-hash'
            })

            const result = await plan.getByMac('AA:BB:CC:DD:EE:FF')

            expect(result).toBeDefined()
            expect(result?.mac).toBe('AA:BB:CC:DD:EE:FF')
            expect(mockOneCore.calculateIdHashOfObj).toHaveBeenCalledWith({
                $type$: 'NetworkDeviceInfo',
                mac: 'AA:BB:CC:DD:EE:FF'
            })
        })

        it('should return null if device not found', async () => {
            mockOneCore.getObjectByIdHash.mockResolvedValue(null)

            const result = await plan.getByMac('AA:BB:CC:DD:EE:FF')

            expect(result).toBeNull()
        })

        it('should return null for invalid MAC address', async () => {
            const result = await plan.getByMac('INVALID-MAC')

            expect(result).toBeNull()
        })
    })

    describe('getAllByType', () => {
        it('should get all NetworkDeviceInfo by network type', async () => {
            const mockDevices = [
                {
                    $type$: 'NetworkDeviceInfo',
                    mac: 'AA:BB:CC:DD:EE:FF',
                    networkType: 'wifi',
                    advertisedName: 'Device 1',
                    ip: '192.168.1.100'
                },
                {
                    $type$: 'NetworkDeviceInfo',
                    mac: '11:22:33:44:55:66',
                    networkType: 'wifi',
                    advertisedName: 'Device 2',
                    ip: '192.168.1.101'
                }
            ]

            mockOneCore.getReverseMapEntries.mockResolvedValue([
                { hash: 'hash-1', idHash: 'id-1' },
                { hash: 'hash-2', idHash: 'id-2' }
            ])

            mockOneCore.getObject
                .mockResolvedValueOnce(mockDevices[0])
                .mockResolvedValueOnce(mockDevices[1])

            const result = await plan.getAllByType('wifi')

            expect(result).toHaveLength(2)
            expect(result[0].mac).toBe('AA:BB:CC:DD:EE:FF')
            expect(result[1].mac).toBe('11:22:33:44:55:66')
        })

        it('should return empty array on error', async () => {
            mockOneCore.getReverseMapEntries.mockRejectedValue(new Error('Test error'))

            const result = await plan.getAllByType('wifi')

            expect(result).toEqual([])
        })
    })

    describe('getRecentlySeen', () => {
        it('should get devices seen since timestamp', async () => {
            const now = Date.now()
            const oldTimestamp = now - 120000 // 2 minutes ago

            const mockDevices = [
                {
                    $type$: 'NetworkDeviceInfo',
                    mac: 'AA:BB:CC:DD:EE:FF',
                    networkType: 'wifi',
                    advertisedName: 'Recent Device',
                    ip: '192.168.1.100',
                    lastSeen: now - 30000 // 30 seconds ago
                },
                {
                    $type$: 'NetworkDeviceInfo',
                    mac: '11:22:33:44:55:66',
                    networkType: 'wifi',
                    advertisedName: 'Old Device',
                    ip: '192.168.1.101',
                    lastSeen: now - 180000 // 3 minutes ago
                }
            ]

            mockOneCore.getReverseMapEntries.mockResolvedValue([
                { hash: 'hash-1', idHash: 'id-1' },
                { hash: 'hash-2', idHash: 'id-2' }
            ])

            mockOneCore.getObject
                .mockResolvedValueOnce(mockDevices[0])
                .mockResolvedValueOnce(mockDevices[1])

            const result = await plan.getRecentlySeen(oldTimestamp)

            expect(result).toHaveLength(1)
            expect(result[0].mac).toBe('AA:BB:CC:DD:EE:FF')
        })

        it('should return empty array on error', async () => {
            mockOneCore.getReverseMapEntries.mockRejectedValue(new Error('Test error'))

            const result = await plan.getRecentlySeen(Date.now())

            expect(result).toEqual([])
        })
    })
})
