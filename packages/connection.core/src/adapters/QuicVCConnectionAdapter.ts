/**
 * QuicVCConnectionAdapter
 *
 * Adapts QuicVCConnectionManager to ONE.core's Connection interface,
 * enabling CHUM to run over QuicVC transport.
 *
 * This adapter wraps a QuicVC connection to provide the IConnection-like
 * interface that ONE.core expects for connection protocols like CHUM.
 *
 * Architecture:
 * - QuicVCConnectionManager handles the low-level QuicVC protocol
 * - This adapter provides a high-level Connection-like interface
 * - CHUM can run over this adapter just like over WebSocket connections
 *
 * Event flow:
 * - onMessage: QuicVCConnectionManager.onMessage -> filters by deviceId -> adapter.onMessage
 * - onClose: QuicVCConnectionManager.onConnectionClosed -> filters by deviceId -> adapter.onClose
 * - send(): adapter -> QuicVCConnectionManager.sendData()
 * - close(): adapter -> QuicVCConnectionManager.disconnect()
 */

import {OEvent} from '@refinio/one.models-exp/lib/misc/OEvent.js';
import type {
    QuicVCConnectionManager,
    QuicVCMessage,
} from '../services/QuicVCConnectionManager.js';

/**
 * Minimal Connection interface that CHUM needs.
 * Based on packages/one.models/src/misc/Connection/IConnection.ts
 */
export interface ConnectionLike {
    /** Unique connection ID */
    id: number;

    /** Send data to the remote peer */
    send(data: Uint8Array): Promise<void>;

    /** Event emitted when a message is received */
    onMessage: OEvent<(data: Uint8Array) => void>;

    /** Event emitted when the connection is closed */
    onClose: OEvent<(reason: string) => void>;

    /** Close the connection */
    close(reason?: string): void;

    /** Check if the connection is closed */
    isClosed(): boolean;
}

/**
 * Wraps a QuicVC connection to provide the Connection interface.
 *
 * Each adapter instance represents one logical connection to a specific device.
 * Multiple adapters can exist for different devices using the same manager.
 */
export class QuicVCConnectionAdapter implements ConnectionLike {
    private static nextId = 1;

    /** Unique connection ID (matches ONE.core Connection pattern) */
    public readonly id: number;

    /** Event emitted when data is received from this device */
    public readonly onMessage = new OEvent<(data: Uint8Array) => void>();

    /** Event emitted when the connection is closed */
    public readonly onClose = new OEvent<(reason: string) => void>();

    private closed = false;
    private readonly deviceId: string;
    private readonly manager: QuicVCConnectionManager;
    private disconnectFns: Array<() => void> = [];

    /**
     * Create a new adapter for a QuicVC connection.
     *
     * @param deviceId - The device ID to communicate with
     * @param manager - The QuicVCConnectionManager handling the connection
     */
    constructor(deviceId: string, manager: QuicVCConnectionManager) {
        this.id = QuicVCConnectionAdapter.nextId++;
        this.deviceId = deviceId;
        this.manager = manager;

        // Listen for messages from this device
        this.disconnectFns.push(
            manager.onMessage.listen((msg: QuicVCMessage) => {
                if (msg.deviceId === deviceId && !this.closed) {
                    // Convert payload to Uint8Array
                    const data = new TextEncoder().encode(msg.payload);
                    this.onMessage.emit(data);
                }
            })
        );

        // Listen for connection close events for this device
        this.disconnectFns.push(
            manager.onConnectionClosed.listen((closedDeviceId: string, reason: string) => {
                if (closedDeviceId === deviceId && !this.closed) {
                    this.closed = true;
                    this.cleanupListeners();
                    this.onClose.emit(reason);
                }
            })
        );
    }

    /**
     * Send data to the remote peer.
     *
     * @param data - The data to send
     * @throws Error if the connection is closed
     */
    async send(data: Uint8Array): Promise<void> {
        if (this.closed) {
            throw new Error('Connection is closed');
        }
        await this.manager.sendData(this.deviceId, data);
    }

    /**
     * Close the connection.
     *
     * @param reason - Optional reason for closing
     */
    close(reason?: string): void {
        if (this.closed) {
            return;
        }

        this.closed = true;
        this.manager.disconnect(this.deviceId);
        this.cleanupListeners();
        this.onClose.emit(reason || 'Connection closed');
    }

    /**
     * Check if the connection is closed.
     */
    isClosed(): boolean {
        return this.closed;
    }

    /**
     * Clean up event listeners to prevent memory leaks.
     */
    private cleanupListeners(): void {
        for (const disconnect of this.disconnectFns) {
            disconnect();
        }
        this.disconnectFns = [];
    }
}

/**
 * Factory function to create a Connection from an established QuicVC connection.
 *
 * Use this when you have an established QuicVC connection and need to provide
 * a Connection-like interface to higher-level protocols like CHUM.
 *
 * @param deviceId - The device ID of the established connection
 * @param manager - The QuicVCConnectionManager managing the connection
 * @returns A ConnectionLike adapter for the QuicVC connection
 *
 * @example
 * ```typescript
 * // After QuicVC connection is established
 * quicManager.onConnectionEstablished.listen((event) => {
 *     const connection = createConnectionFromQuicVC(event.deviceId, quicManager);
 *     // Now use connection with CHUM or other protocols
 *     startChumProtocol(connection);
 * });
 * ```
 */
export function createConnectionFromQuicVC(
    deviceId: string,
    manager: QuicVCConnectionManager
): ConnectionLike {
    return new QuicVCConnectionAdapter(deviceId, manager);
}
