/**
 * BaileysClient - Wrapper around Baileys WhatsApp socket
 *
 * Provides OEvent-based event emission for integration with lama's module system.
 * Handles connection lifecycle, authentication, and message sending.
 */

import {
    makeWASocket,
    DisconnectReason,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore,
    useMultiFileAuthState,
    type ConnectionState,
    type WASocket,
    type proto,
    type BaileysEventMap
} from '@whiskeysockets/baileys';
import { OEvent } from '@refinio/one.models-exp/lib/misc/OEvent.js';
import type {
    BaileysClientConfig,
    BaileysAuthState,
    WhatsAppMessage,
    WhatsAppContact,
    SyncStats
} from '../types/index.js';
import { Boom } from '@hapi/boom';
import * as QRCode from 'qrcode';
import pino from 'pino';

/**
 * Auth state handler interface for Baileys
 */
export interface AuthStateHandler {
    state: BaileysAuthState;
    saveCreds: () => Promise<void>;
}

/**
 * BaileysClient wraps the Baileys socket with OEvent pattern
 */
export class BaileysClient {
    private socket: WASocket | null = null;
    private config: BaileysClientConfig = {};
    private phoneNumber: string | null = null;
    private reconnectAttempts = 0;
    private maxReconnectAttempts = 5;
    private isShuttingDown = false;
    private syncStats: SyncStats = {
        contactsCount: 0,
        chatsCount: 0,
        messagesCount: 0,
        earliestMessage: undefined,
        latestMessage: undefined
    };
    private knownChats = new Set<string>();
    private syncStatsThrottleTimer: ReturnType<typeof setTimeout> | null = null;
    // Track if we've ever successfully authenticated in this session
    // Only allow auto-reconnect after successful auth (not on initial connection failures)
    private hasAuthenticated = false;
    // Track if we have saved credentials (for session restore reconnect logic)
    private hasSavedCreds = false;

    // Events (OEvent pattern from one.models)
    public readonly onQRCode = new OEvent<(qr: string) => void>();
    public readonly onQRCodeBase64 = new OEvent<(qrBase64: string) => void>();
    public readonly onPairingCode = new OEvent<(code: string) => void>();
    public readonly onConnectionUpdate = new OEvent<(state: Partial<ConnectionState>) => void>();
    public readonly onConnected = new OEvent<() => void>();
    public readonly onDisconnected = new OEvent<(reason: string) => void>();
    public readonly onMessageReceived = new OEvent<(message: WhatsAppMessage) => void>();
    public readonly onContactsUpdate = new OEvent<(contacts: WhatsAppContact[]) => void>();
    public readonly onError = new OEvent<(error: Error) => void>();
    public readonly onLog = new OEvent<(entry: { level: 'info' | 'warn' | 'error'; message: string; timestamp: number }) => void>();
    public readonly onSyncStats = new OEvent<(stats: SyncStats) => void>();
    public readonly onHistorySync = new OEvent<(data: { messages: WhatsAppMessage[]; progress?: number; isLatest?: boolean }) => void>();
    public readonly onChatsDiscovered = new OEvent<(chats: Array<{ jid: string; name?: string }>) => void>();

    /**
     * Emit a log entry and also log to console
     */
    private log(level: 'info' | 'warn' | 'error', message: string): void {
        const entry = { level, message, timestamp: Date.now() };
        this.onLog.emit(entry);
        const prefix = '[BaileysClient]';
        if (level === 'error') {
            console.error(prefix, message);
        } else if (level === 'warn') {
            console.warn(prefix, message);
        } else {
            console.log(prefix, message);
        }
    }

    /**
     * Reset sync stats (called on new connection)
     */
    private resetSyncStats(): void {
        if (this.syncStatsThrottleTimer) {
            clearTimeout(this.syncStatsThrottleTimer);
            this.syncStatsThrottleTimer = null;
        }
        this.syncStats = {
            contactsCount: 0,
            chatsCount: 0,
            messagesCount: 0,
            earliestMessage: undefined,
            latestMessage: undefined
        };
        this.knownChats.clear();
    }

    /**
     * Emit updated sync stats (throttled to avoid flooding UI)
     */
    private emitSyncStats(): void {
        if (this.syncStatsThrottleTimer) return; // Already scheduled

        this.syncStatsThrottleTimer = setTimeout(() => {
            this.syncStatsThrottleTimer = null;
            this.onSyncStats.emit({ ...this.syncStats });
        }, 250); // Emit at most every 250ms
    }

    /**
     * Connect to WhatsApp using provided auth state
     */
    async connect(
        config: BaileysClientConfig,
        authState: AuthStateHandler
    ): Promise<void> {
        this.log('info', 'Starting connection...');

        if (this.socket) {
            throw new Error('Already connected. Call disconnect() first.');
        }

        this.config = config;
        this.isShuttingDown = false;
        // Don't reset reconnectAttempts here - it's managed by reconnect()
        // Only reset on successful connection (in connection.update handler)
        this.hasAuthenticated = false;
        this.resetSyncStats();

        // Check if we have saved credentials (enables reconnect on connection failures)
        this.hasSavedCreds = !!authState.state.creds.me;

        this.log('info', 'Fetching latest Baileys version...');
        const { version, isLatest } = await fetchLatestBaileysVersion();
        this.log('info', `Using Baileys v${version.join('.')}, isLatest: ${isLatest}, hasSavedCreds: ${this.hasSavedCreds}`);

        const logger = pino({ level: 'silent' }) as any;

        this.socket = makeWASocket({
            version,
            logger,
            printQRInTerminal: config.printQRInTerminal ?? false,
            browser: config.browser ?? ['lama.one', 'Chrome', '1.0.0'],
            auth: {
                creds: authState.state.creds,
                keys: makeCacheableSignalKeyStore(authState.state.keys, logger)
            },
            generateHighQualityLinkPreview: true
        });

        this.setupEventHandlers(authState);
    }

    /**
     * Set up Baileys event handlers and forward to OEvent emitters
     */
    private setupEventHandlers(authState: AuthStateHandler): void {
        if (!this.socket) return;

        // Connection state updates
        this.socket.ev.on('connection.update', async (update) => {
            const { connection, lastDisconnect, qr } = update;

            // Emit raw connection update
            this.onConnectionUpdate.emit(update);

            // Handle QR code
            if (qr) {
                this.log('info', 'QR code received, generating image...');
                this.onQRCode.emit(qr);
                try {
                    const qrBase64 = await QRCode.toDataURL(qr);
                    this.log('info', 'QR code ready - scan with WhatsApp');
                    this.onQRCodeBase64.emit(qrBase64);
                } catch (err) {
                    this.log('error', `Failed to generate QR image: ${(err as Error).message}`);
                }
            }

            // Handle connection state changes
            if (connection === 'close') {
                const shouldReconnect = this.shouldReconnect(lastDisconnect);
                const reason = this.getDisconnectReason(lastDisconnect);

                this.log('warn', `Connection closed: ${reason}`);
                this.onDisconnected.emit(reason);

                if (shouldReconnect && !this.isShuttingDown) {
                    this.reconnectAttempts++;
                    this.log('info', `Reconnecting (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})...`);
                    // Clear socket reference before reconnecting
                    this.socket = null;
                    await this.reconnect(authState);
                } else {
                    this.socket = null;
                }
            } else if (connection === 'open') {
                this.log('info', 'Connected successfully!');
                this.reconnectAttempts = 0; // Reset counter only on successful connection
                this.phoneNumber = this.socket?.user?.id?.split(':')[0] ?? null;
                if (this.phoneNumber) {
                    this.log('info', `Authenticated as +${this.phoneNumber}`);
                    this.hasAuthenticated = true; // Mark as authenticated for reconnect logic
                }
                this.onConnected.emit();
            }
        });

        // Credentials update - save to persistence
        this.socket.ev.on('creds.update', authState.saveCreds);

        // Incoming messages
        this.socket.ev.on('messages.upsert', (m) => {
            for (const msg of m.messages) {
                // Skip status messages and messages from self
                if (msg.key.remoteJid === 'status@broadcast') continue;

                const waMessage = this.parseMessage(msg);
                if (waMessage) {
                    // Track sync stats
                    this.syncStats.messagesCount++;
                    if (!this.knownChats.has(waMessage.chatJid)) {
                        this.knownChats.add(waMessage.chatJid);
                        this.syncStats.chatsCount++;
                    }
                    if (!this.syncStats.earliestMessage || waMessage.timestamp < this.syncStats.earliestMessage) {
                        this.syncStats.earliestMessage = waMessage.timestamp;
                    }
                    if (!this.syncStats.latestMessage || waMessage.timestamp > this.syncStats.latestMessage) {
                        this.syncStats.latestMessage = waMessage.timestamp;
                    }
                    this.emitSyncStats();

                    this.onMessageReceived.emit(waMessage);
                }
            }
        });

        // Contact upserts (bulk contact list with names)
        this.socket.ev.on('contacts.upsert', (contacts) => {
            const parsed: WhatsAppContact[] = contacts.map(c => ({
                jid: c.id,
                name: c.name,
                notify: c.notify,
                imgUrl: c.imgUrl
            })).filter(c => c.jid);

            if (parsed.length > 0) {
                this.syncStats.contactsCount += parsed.length;
                this.emitSyncStats();
                this.log('info', `Contact upsert: ${parsed.length} contacts (total: ${this.syncStats.contactsCount})`);
                this.onContactsUpdate.emit(parsed);
            }
        });

        // Contact updates (incremental name/status changes)
        this.socket.ev.on('contacts.update', (contacts) => {
            const parsed: WhatsAppContact[] = contacts.map(c => ({
                jid: c.id!,
                name: c.name,
                notify: c.notify,
                imgUrl: c.imgUrl
            })).filter(c => c.jid);

            if (parsed.length > 0) {
                this.log('info', `Contact update: ${parsed.length} contacts`);
                this.onContactsUpdate.emit(parsed);
            }
        });

        // Historical message sync (bulk history from WhatsApp)
        this.socket.ev.on('messaging-history.set', (data) => {
            const { chats, contacts, messages, isLatest, progress } = data;

            this.log('info', `History sync: ${messages.length} msgs, ${chats.length} chats, ${contacts.length} contacts, progress=${progress ?? 'unknown'}%, isLatest=${isLatest ?? false}`);

            // Update sync stats
            this.syncStats.messagesCount += messages.length;
            this.syncStats.chatsCount += chats.length;
            this.syncStats.contactsCount += contacts.length;

            // Emit discovered chats for topic pre-creation
            // Enrich chat names from contacts and message pushNames in the same batch
            if (chats.length > 0) {
                const nameMap = new Map<string, string>();
                // Contacts have addressbook name or notify (push name)
                for (const c of contacts) {
                    const displayName = c.name || c.notify;
                    if (displayName) nameMap.set(c.id, displayName);
                }
                // Messages carry pushName (sender's self-set display name)
                for (const msg of messages) {
                    const jid = msg.key?.remoteJid;
                    if (jid && msg.pushName && !nameMap.has(jid)) {
                        nameMap.set(jid, msg.pushName);
                    }
                }

                const parsedChats = chats.map(c => ({
                    jid: c.id,
                    name: c.name ?? nameMap.get(c.id) ?? undefined
                }));
                this.onChatsDiscovered.emit(parsedChats);
            }

            // Parse and emit messages
            const parsedMessages: WhatsAppMessage[] = [];
            for (const msg of messages) {
                const waMessage = this.parseMessage(msg);
                if (waMessage) {
                    // Track timestamps
                    if (!this.syncStats.earliestMessage || waMessage.timestamp < this.syncStats.earliestMessage) {
                        this.syncStats.earliestMessage = waMessage.timestamp;
                    }
                    if (!this.syncStats.latestMessage || waMessage.timestamp > this.syncStats.latestMessage) {
                        this.syncStats.latestMessage = waMessage.timestamp;
                    }
                    parsedMessages.push(waMessage);
                }
            }

            this.emitSyncStats();

            // Emit history sync event with all messages at once
            if (parsedMessages.length > 0) {
                this.onHistorySync.emit({
                    messages: parsedMessages,
                    progress: progress ?? undefined,
                    isLatest: isLatest ?? undefined
                });
            }

            // Also emit contacts
            if (contacts.length > 0) {
                const parsedContacts: WhatsAppContact[] = contacts.map(c => ({
                    jid: c.id,
                    name: c.name,
                    notify: c.notify,
                    imgUrl: c.imgUrl
                }));
                this.onContactsUpdate.emit(parsedContacts);
            }
        });
    }

    /**
     * Parse Baileys message to WhatsAppMessage format
     */
    private parseMessage(msg: proto.IWebMessageInfo): WhatsAppMessage | null {
        const key = msg.key;
        if (!key.remoteJid || !key.id) return null;

        // Extract text content from various message types
        let text: string | undefined;
        const message = msg.message;
        if (message) {
            text = message.conversation
                || message.extendedTextMessage?.text
                || message.imageMessage?.caption
                || message.videoMessage?.caption
                || undefined;
        }

        return {
            id: key.id,
            from: key.participant || key.remoteJid,
            chatJid: key.remoteJid,
            text,
            timestamp: typeof msg.messageTimestamp === 'number'
                ? msg.messageTimestamp * 1000
                : Number(msg.messageTimestamp) * 1000,
            fromMe: key.fromMe ?? false,
            pushName: msg.pushName ?? undefined
        };
    }

    /**
     * Check if we should reconnect based on disconnect reason
     */
    private shouldReconnect(lastDisconnect: { error?: Error } | undefined): boolean {
        if (!lastDisconnect?.error) {
            this.log('warn', 'shouldReconnect: no error, not reconnecting');
            return false;
        }

        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
            this.log('error', `shouldReconnect: max attempts (${this.maxReconnectAttempts}) reached, giving up`);
            return false;
        }

        const error = lastDisconnect.error as Boom;
        const statusCode = error?.output?.statusCode;
        const errorMessage = error?.message || 'unknown';

        this.log('info', `shouldReconnect: statusCode=${statusCode}, error="${errorMessage}", attempts=${this.reconnectAttempts}/${this.maxReconnectAttempts}`);

        // Don't reconnect if logged out or connection was replaced
        if (statusCode === DisconnectReason.loggedOut) {
            this.log('warn', 'shouldReconnect: logged out, not reconnecting');
            return false;
        }
        if (statusCode === DisconnectReason.connectionReplaced) {
            this.log('warn', 'shouldReconnect: connection replaced, not reconnecting');
            return false;
        }

        // restartRequired is part of normal Baileys flow (QR refresh, etc.)
        // Always allow restart for this reason
        if (statusCode === DisconnectReason.restartRequired) return true;

        // For other transient errors, only reconnect if we've authenticated OR have saved creds
        // Don't reconnect on initial connection failures without saved creds (need QR scan first)
        if (!this.hasAuthenticated && !this.hasSavedCreds) {
            this.log('warn', 'shouldReconnect: no auth and no saved creds, not reconnecting');
            return false;
        }

        // Auto-reconnect for transient errors (network issues, timeouts)
        return statusCode === DisconnectReason.connectionClosed
            || statusCode === DisconnectReason.connectionLost
            || statusCode === DisconnectReason.timedOut;
    }

    /**
     * Get human-readable disconnect reason
     */
    private getDisconnectReason(lastDisconnect: { error?: Error } | undefined): string {
        if (!lastDisconnect?.error) return 'Unknown';

        const error = lastDisconnect.error as Boom;
        const statusCode = error?.output?.statusCode;

        switch (statusCode) {
            case DisconnectReason.loggedOut:
                return 'Logged out';
            case DisconnectReason.connectionClosed:
                return 'Connection closed';
            case DisconnectReason.connectionLost:
                return 'Connection lost';
            case DisconnectReason.connectionReplaced:
                return 'Connection replaced';
            case DisconnectReason.timedOut:
                return 'Timed out';
            case DisconnectReason.restartRequired:
                return 'Restart required';
            default:
                return error.message || 'Unknown error';
        }
    }

    /**
     * Reconnect with exponential backoff
     */
    private async reconnect(authState: AuthStateHandler): Promise<void> {
        const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts - 1), 30000);
        this.log('info', `Waiting ${Math.round(delay / 1000)}s before reconnect...`);
        await new Promise(resolve => setTimeout(resolve, delay));

        if (this.isShuttingDown) return;

        try {
            await this.connect(this.config, authState);
        } catch (error) {
            this.log('error', `Reconnect failed: ${(error as Error).message}`);
            this.onError.emit(error as Error);
        }
    }

    /**
     * Close the connection without invalidating the session.
     * The saved auth credentials remain valid for reconnecting later.
     */
    async disconnect(): Promise<void> {
        this.isShuttingDown = true;

        if (this.socket) {
            this.socket.end(undefined);
            this.socket = null;
        }

        this.phoneNumber = null;
        this.log('info', 'Disconnected (session preserved)');
    }

    /**
     * Logout from WhatsApp — this unlinks the device and invalidates the session.
     * Only call this when the user explicitly wants to unlink WhatsApp.
     */
    async logout(): Promise<void> {
        this.isShuttingDown = true;

        if (this.socket) {
            try {
                await this.socket.logout();
            } catch {
                // Ignore errors during logout
            }
            this.socket.end(undefined);
            this.socket = null;
        }

        this.phoneNumber = null;
        this.log('info', 'Logged out (session invalidated)');
    }

    /**
     * Request pairing code for phone number authentication
     */
    async requestPairingCode(phoneNumber: string): Promise<string> {
        if (!this.socket) {
            throw new Error('Not connected. Call connect() first.');
        }

        // Clean phone number (remove non-digits)
        const cleanNumber = phoneNumber.replace(/\D/g, '');
        this.log('info', `Requesting pairing code for +${cleanNumber}...`);

        const code = await this.socket.requestPairingCode(cleanNumber);
        this.log('info', `Pairing code received: ${code}`);
        this.onPairingCode.emit(code);
        return code;
    }

    /**
     * Send a text message
     */
    async sendTextMessage(jid: string, text: string): Promise<string> {
        if (!this.socket) {
            throw new Error('Not connected');
        }

        const result = await this.socket.sendMessage(jid, { text });
        return result?.key.id ?? '';
    }

    /**
     * Fetch message history for a chat
     * Messages will be received via onHistorySync event
     *
     * @param jid - Chat JID to fetch history for
     * @param count - Number of messages to fetch (max 50)
     * @param beforeMsgKey - Optional: fetch messages before this message
     * @param beforeTimestamp - Optional: fetch messages before this timestamp
     */
    async fetchMessageHistory(
        jid: string,
        count: number = 50,
        beforeMsgKey?: { id: string; remoteJid: string; fromMe: boolean },
        beforeTimestamp?: number
    ): Promise<void> {
        if (!this.socket) {
            throw new Error('Not connected');
        }

        this.log('info', `Fetching ${count} messages for ${jid.substring(0, 12)}...`);

        // If no anchor message provided, we need to get the latest message first
        const msgKey = beforeMsgKey ?? {
            id: '',
            remoteJid: jid,
            fromMe: false
        };

        await this.socket.fetchMessageHistory(
            Math.min(count, 50), // Max 50 per query
            msgKey,
            beforeTimestamp ?? Math.floor(Date.now() / 1000)
        );
    }

    /**
     * Check if connected
     */
    isConnected(): boolean {
        return this.socket !== null && this.socket.user !== undefined;
    }

    /**
     * Get connected phone number
     */
    getPhoneNumber(): string | null {
        return this.phoneNumber;
    }

    /**
     * Get the underlying Baileys socket (for advanced usage)
     */
    getSocket(): WASocket | null {
        return this.socket;
    }
}
