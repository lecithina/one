import type {PublicKey} from '@refinio/one.core-exp/lib/crypto/encryption.js';
import type {SymmetricCryptoApiWithKeys} from '@refinio/one.core-exp/lib/crypto/SymmetricCryptoApi.js';
import type Connection from '../../Connection/Connection.js';
import type ConnectionRoute from './ConnectionRoute.js';
import {createMessageBus} from '@refinio/one.core-exp/lib/message-bus.js';

const MessageBus = createMessageBus('OutgoingQuicVCRoute');

/**
 * Callback type for QuicVC connection factory
 * Platform provides this to create QuicVC connections
 */
export type QuicVCConnectFn = (
    address: string,
    port: number,
    cryptoApi: SymmetricCryptoApiWithKeys
) => Promise<Connection>;

/**
 * Route for outgoing QuicVC connections (local network, UDP-based)
 *
 * Unlike WebSocket routes that connect to URLs, QuicVC routes connect
 * to IP:port pairs discovered via mDNS.
 */
export default class OutgoingQuicVCRoute implements ConnectionRoute {
    public static readonly staticType = 'OutgoingQuicVCRoute';
    public readonly type = OutgoingQuicVCRoute.staticType;
    public readonly id: string;
    public readonly outgoing = true;

    private readonly url: string;
    private readonly address: string;
    private readonly port: number;
    private readonly cryptoApi: SymmetricCryptoApiWithKeys;
    private readonly connectFn: QuicVCConnectFn;
    private readonly onConnect: (
        conn: Connection,
        localPublicKey: PublicKey,
        remotePublicKey: PublicKey,
        connectionRouteId: string
    ) => void;

    private stopRequested = false;
    private currentConnection: Connection | null = null;

    get active() {
        return this.currentConnection !== null && !this.stopRequested;
    }

    constructor(
        url: string, // quicvc://address:port format
        cryptoApi: SymmetricCryptoApiWithKeys,
        connectFn: QuicVCConnectFn,
        onConnect: (
            conn: Connection,
            localPublicKey: PublicKey,
            remotePublicKey: PublicKey,
            connectionRouteId: string
        ) => void
    ) {
        // Parse quicvc:// URL
        const parsed = new URL(url);
        this.url = url;
        this.address = parsed.hostname;
        this.port = parseInt(parsed.port, 10) || 49497;

        this.id = OutgoingQuicVCRoute.calculateId(url);
        this.cryptoApi = cryptoApi;
        this.connectFn = connectFn;
        this.onConnect = onConnect;
    }

    async start(): Promise<void> {
        MessageBus.send('log', `start: ${this.address}:${this.port}`);
        this.stopRequested = false;

        try {
            const conn = await this.connectFn(this.address, this.port, this.cryptoApi);

            if (this.stopRequested) {
                conn.close('Route stopped during connection');
                return;
            }

            this.currentConnection = conn;

            // Notify that connection is established
            this.onConnect(
                conn,
                this.cryptoApi.localPublicKey,
                this.cryptoApi.remotePublicKey,
                `${this.type}:${this.url}`
            );
        } catch (error) {
            MessageBus.send('log', `Connection failed: ${error}`);
            this.currentConnection = null;
        }
    }

    async stop(): Promise<void> {
        MessageBus.send('log', 'stop');
        this.stopRequested = true;

        if (this.currentConnection) {
            this.currentConnection.close('Route stopped');
            this.currentConnection = null;
        }
    }

    static calculateId(url: string): string {
        return `${OutgoingQuicVCRoute.staticType}:${url}`;
    }
}
