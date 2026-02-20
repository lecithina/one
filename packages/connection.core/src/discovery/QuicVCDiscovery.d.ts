/**
 * QuicVC Discovery - Local network discovery using UDP broadcast
 *
 * Implements discovery for QuicVC devices (ESP32, other lama instances)
 * using UDP broadcast on port 49497 (QuicVC discovery port).
 *
 * Based on QuicVC protocol discovery patterns with HEARTBEAT frames.
 */
import { EventEmitter } from 'events';
export interface LocalPeerInfo {
    id: string;
    name: string;
    address: string;
    port?: number;
    lastSeen?: number;
    capabilities: string[];
    discoveredAt: number;
    lastSeenAt: number;
}
export interface LocalDiscoveryProvider {
    start(): Promise<void>;
    stop(): Promise<void>;
    on(event: 'peer-discovered', listener: (peer: LocalPeerInfo) => void): this;
    on(event: 'peer-lost', listener: (peerId: string) => void): this;
}
export interface QuicVCDevice {
    id: string;
    name: string;
    type: string;
    address: string;
    port: number;
    capabilities: string[];
    credential?: any;
    mac?: string;
    lastSeen: number;
    discoveredAt: number;
}
export declare class QuicVCDiscovery extends EventEmitter implements LocalDiscoveryProvider {
    private socket;
    private broadcastInterval;
    private expirationInterval;
    private discoveredDevices;
    private ownDeviceId;
    private ownDeviceName;
    private peerDiscoveredCallbacks;
    private peerLostCallbacks;
    constructor(ownDeviceId: string, ownDeviceName: string);
    /**
     * Start discovery (implements LocalDiscoveryProvider)
     */
    start(): Promise<void>;
    /**
     * Stop discovery (implements LocalDiscoveryProvider)
     */
    stop(): Promise<void>;
    /**
     * Initialize UDP discovery
     */
    initialize(): Promise<void>;
    /**
     * Start listening for discovery broadcasts
     */
    startListening(): Promise<void>;
    /**
     * Stop listening for discovery broadcasts
     */
    stopListening(): void;
    /**
     * Perform one-time discovery scan
     */
    scan(timeout: number): Promise<LocalPeerInfo[]>;
    /**
     * Register callback for peer discovered
     */
    onPeerDiscovered(callback: (peer: LocalPeerInfo) => void): void;
    /**
     * Register callback for peer lost
     */
    onPeerLost(callback: (peerId: string) => void): void;
    /**
     * Shutdown discovery
     */
    shutdown(): Promise<void>;
    /**
     * Start broadcasting discovery announcements
     */
    private startBroadcasting;
    /**
     * Send discovery broadcast
     */
    private sendDiscoveryBroadcast;
    /**
     * Handle incoming discovery message
     */
    private handleDiscoveryMessage;
    /**
     * Parse ESP32 HTML microdata packet
     * Format: 0xC0 [version] [length] [random] [markers] [HTML]
     */
    private parseESP32Packet;
    /**
     * Parse QuicVC binary frame (simplified)
     */
    private parseQuicVCFrame;
    /**
     * Start peer expiration checker
     */
    private startExpirationChecker;
    /**
     * Convert QuicVCDevice to LocalPeerInfo
     */
    private convertToLocalPeerInfo;
    /**
     * Get all discovered devices
     */
    getDiscoveredDevices(): QuicVCDevice[];
}
