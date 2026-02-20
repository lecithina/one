/**
 * BaileysConnectionPlan - Connection lifecycle management
 *
 * Handles connecting to WhatsApp, authentication (QR code or pairing code),
 * and disconnection. Follows the Plan pattern for transport-agnostic operations.
 */

import type { BaileysClient, AuthStateHandler } from '../services/BaileysClient.js';
import type { BaileysAuthService } from '../services/BaileysAuthService.js';
import type {
    ConnectRequest,
    ConnectResponse,
    DisconnectResponse,
    StatusResponse,
    BaileysClientConfig
} from '../types/index.js';

/**
 * BaileysConnectionPlan manages WhatsApp connection lifecycle
 */
export class BaileysConnectionPlan {
    static get planId(): string { return 'baileys-connection'; }
    static get planName(): string { return 'Baileys Connection'; }
    static get description(): string { return 'Manages WhatsApp connection via Baileys'; }
    static get version(): string { return '1.0.0'; }

    private client: BaileysClient;
    private authService: BaileysAuthService;
    private authStateHandler: AuthStateHandler | null = null;
    private pendingQRCode: string | null = null;
    private pendingPairingCode: string | null = null;
    private connectionPromise: Promise<void> | null = null;

    constructor(client: BaileysClient, authService: BaileysAuthService) {
        this.client = client;
        this.authService = authService;

        // Listen for QR codes during connection
        this.client.onQRCodeBase64.listen((qr) => {
            this.pendingQRCode = qr;
        });

        // Listen for pairing codes
        this.client.onPairingCode.listen((code) => {
            this.pendingPairingCode = code;
        });
    }

    /**
     * Connect to WhatsApp
     *
     * If already connected, returns success immediately.
     * If connecting, waits for connection to complete.
     */
    async connect(request: ConnectRequest = {}): Promise<ConnectResponse> {
        try {
            console.log('[BaileysConnectionPlan] connect() called, useQR:', request.useQR ?? true, 'forceNew:', request.forceNewSession ?? false);

            // Check if already connected
            if (this.client.isConnected()) {
                console.log('[BaileysConnectionPlan] Already connected');
                return {
                    success: true
                };
            }

            // Check if connection is already in progress
            if (this.connectionPromise) {
                console.log('[BaileysConnectionPlan] Connection already in progress, waiting...');
                await this.connectionPromise;
                return {
                    success: true
                };
            }

            // Reset pending codes
            this.pendingQRCode = null;
            this.pendingPairingCode = null;

            // Clear existing session if forcing new connection
            if (request.forceNewSession) {
                console.log('[BaileysConnectionPlan] Forcing new session, clearing existing...');
                await this.authService.clearSession();
            }

            // Create auth state handler
            console.log('[BaileysConnectionPlan] Creating auth state handler...');
            this.authStateHandler = await this.authService.createAuthStateHandler();
            console.log('[BaileysConnectionPlan] Auth state handler created');

            // Configure client
            const config: BaileysClientConfig = {
                printQRInTerminal: false,
                browser: ['lama.one', 'Chrome', '1.0.0']
            };

            // Wait for QR code, pairing code, or restored session before returning
            const waitForAuthMethod = new Promise<void>((resolve) => {
                const timeout = setTimeout(() => {
                    console.log('[BaileysConnectionPlan] Auth method timeout (30s) — returning without code');
                    resolve();
                }, 30000);

                // Resolve when QR code received
                const unsubQR = this.client.onQRCodeBase64.listen(() => {
                    console.log('[BaileysConnectionPlan] QR code received');
                    clearTimeout(timeout);
                    unsubQR();
                    unsubPairing();
                    unsubConnected();
                    resolve();
                });

                // Resolve when pairing code received
                const unsubPairing = this.client.onPairingCode.listen(() => {
                    console.log('[BaileysConnectionPlan] Pairing code received');
                    clearTimeout(timeout);
                    unsubQR();
                    unsubPairing();
                    unsubConnected();
                    resolve();
                });

                // Resolve when connected (restored session)
                const unsubConnected = this.client.onConnected.listen(() => {
                    console.log('[BaileysConnectionPlan] Connected (restored session)');
                    clearTimeout(timeout);
                    unsubQR();
                    unsubPairing();
                    unsubConnected();
                    resolve();
                });
            });

            // Start connection
            console.log('[BaileysConnectionPlan] Starting connection...');
            this.connectionPromise = this.performConnection(config, request);

            // If using pairing code, wait for socket then request it
            if (!request.useQR && request.phoneNumber) {
                // Wait for socket to be ready (poll quickly)
                const waitForSocket = async () => {
                    for (let i = 0; i < 20; i++) { // Max 2 seconds
                        if (this.client.getSocket()) return true;
                        await new Promise(r => setTimeout(r, 100));
                    }
                    return false;
                };

                if (await waitForSocket()) {
                    try {
                        const code = await this.client.requestPairingCode(request.phoneNumber);
                        this.pendingPairingCode = code;
                    } catch (error) {
                        console.error('[BaileysConnectionPlan] Failed to request pairing code:', error);
                    }
                }
            }

            // Wait for QR code, pairing code, or connection
            await waitForAuthMethod;

            // Return current state
            return {
                success: true,
                qrCode: this.pendingQRCode ?? undefined,
                pairingCode: this.pendingPairingCode ?? undefined
            };

        } catch (error) {
            this.connectionPromise = null;
            return {
                success: false,
                error: (error as Error).message
            };
        }
    }

    /**
     * Perform the actual connection
     */
    private async performConnection(
        config: BaileysClientConfig,
        request: ConnectRequest
    ): Promise<void> {
        try {
            await this.client.connect(config, this.authStateHandler!);
        } catch (error) {
            this.connectionPromise = null;
            throw error;
        } finally {
            this.connectionPromise = null;
        }
    }

    /**
     * Wait for connection to complete (with timeout)
     */
    async waitForConnection(timeoutMs: number = 60000): Promise<ConnectResponse> {
        return new Promise((resolve) => {
            const startTime = Date.now();

            // Check connection status periodically
            const checkConnection = () => {
                if (this.client.isConnected()) {
                    resolve({ success: true });
                    return;
                }

                if (Date.now() - startTime > timeoutMs) {
                    resolve({
                        success: false,
                        error: 'Connection timeout'
                    });
                    return;
                }

                // Check again in 500ms
                setTimeout(checkConnection, 500);
            };

            // Also listen for connection event
            const disconnect = this.client.onConnected.listen(() => {
                disconnect();
                resolve({ success: true });
            });

            checkConnection();
        });
    }

    /**
     * Get current QR code (if available during connection)
     */
    getQRCode(): string | null {
        return this.pendingQRCode;
    }

    /**
     * Get current pairing code (if available during connection)
     */
    getPairingCode(): string | null {
        return this.pendingPairingCode;
    }

    /**
     * Disconnect from WhatsApp (preserves session for auto-reconnect)
     */
    async disconnect(): Promise<DisconnectResponse> {
        try {
            await this.client.disconnect();
            return { success: true };
        } catch (error) {
            return {
                success: false,
                error: (error as Error).message
            };
        }
    }

    /**
     * Unlink device from WhatsApp — destructive, requires new QR scan to reconnect
     */
    async unlink(): Promise<DisconnectResponse> {
        try {
            await this.client.logout();
            await this.authService.clearSession();
            return { success: true };
        } catch (error) {
            return {
                success: false,
                error: (error as Error).message
            };
        }
    }

    /**
     * Get connection status
     */
    async getStatus(): Promise<StatusResponse> {
        return {
            connected: this.client.isConnected(),
            phoneNumber: this.client.getPhoneNumber() ?? undefined
        };
    }

    /**
     * Request a new pairing code (for phone number authentication)
     */
    async requestPairingCode(phoneNumber: string): Promise<ConnectResponse> {
        try {
            if (!this.client.getSocket()) {
                // Need to start connection first
                await this.connect({ useQR: false, phoneNumber });
            }

            const code = await this.client.requestPairingCode(phoneNumber);
            this.pendingPairingCode = code;

            return {
                success: true,
                pairingCode: code
            };
        } catch (error) {
            return {
                success: false,
                error: (error as Error).message
            };
        }
    }
}
