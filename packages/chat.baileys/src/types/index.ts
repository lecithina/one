/**
 * WhatsApp Baileys integration types
 */

import type { ConnectionState } from '@whiskeysockets/baileys';

/**
 * Configuration for BaileysClient
 */
export interface BaileysClientConfig {
    /** Print QR code in terminal (useful for CLI apps) */
    printQRInTerminal?: boolean;
    /** Browser identification [name, browser, version] */
    browser?: [string, string, string];
    /** Logger instance */
    logger?: any;
}

/**
 * WhatsApp contact information
 */
export interface WhatsAppContact {
    /** Full JID (e.g., "1234567890@s.whatsapp.net") */
    jid: string;
    /** Contact's saved name */
    name?: string;
    /** Push name (WhatsApp profile name) */
    notify?: string;
    /** Profile picture URL */
    imgUrl?: string | null;
}

/**
 * Incoming WhatsApp message
 */
export interface WhatsAppMessage {
    /** Message ID */
    id: string;
    /** Sender JID */
    from: string;
    /** Chat JID (same as from for individual chats) */
    chatJid: string;
    /** Message content */
    text?: string;
    /** Timestamp (unix ms) */
    timestamp: number;
    /** Whether this is from me */
    fromMe: boolean;
    /** Push name of sender */
    pushName?: string;
}

/**
 * Connection request for BaileysConnectionPlan
 */
export interface ConnectRequest {
    /** Use QR code for authentication (default: true) */
    useQR?: boolean;
    /** Phone number for pairing code authentication (required if useQR is false) */
    phoneNumber?: string;
    /** Force a new session, clearing any existing stored credentials */
    forceNewSession?: boolean;
}

/**
 * Connection response from BaileysConnectionPlan
 */
export interface ConnectResponse {
    success: boolean;
    /** Base64 encoded QR code (if useQR) */
    qrCode?: string;
    /** 8-digit pairing code (if !useQR) */
    pairingCode?: string;
    error?: string;
}

/**
 * Disconnect response
 */
export interface DisconnectResponse {
    success: boolean;
    error?: string;
}

/**
 * Status response
 */
export interface StatusResponse {
    connected: boolean;
    phoneNumber?: string;
}

/**
 * Send message request for BaileysMessagePlan
 */
export interface SendMessageRequest {
    /** ONE.core topic ID */
    topicId: string;
    /** Message text */
    text: string;
}

/**
 * Send message response
 */
export interface SendMessageResponse {
    success: boolean;
    /** WhatsApp message ID */
    messageId?: string;
    error?: string;
}

/**
 * Auth state for Baileys (simplified interface)
 */
export interface BaileysAuthState {
    creds: any;
    keys: any;
}

/**
 * Sync statistics for UI display
 */
export interface SyncStats {
    /** Number of contacts synced */
    contactsCount: number;
    /** Number of chats/topics synced */
    chatsCount: number;
    /** Number of messages processed */
    messagesCount: number;
    /** Earliest message timestamp (unix ms) */
    earliestMessage?: number;
    /** Latest message timestamp (unix ms) */
    latestMessage?: number;
}

/**
 * Re-export ConnectionState for convenience
 */
export type { ConnectionState };
