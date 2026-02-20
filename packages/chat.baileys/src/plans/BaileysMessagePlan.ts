/**
 * BaileysMessagePlan - Message sending operations
 *
 * Handles sending messages via WhatsApp. Receives topic-based requests
 * and translates them to WhatsApp JIDs for delivery.
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Topic } from '@refinio/one.models-exp/lib/recipes/ChatRecipes.js';
import type { BaileysClient } from '../services/BaileysClient.js';
import type { BaileysMessageMapper } from '../services/BaileysMessageMapper.js';
import type { BaileysContactMapper } from '../services/BaileysContactMapper.js';
import type { SendMessageRequest, SendMessageResponse } from '../types/index.js';

/**
 * BaileysMessagePlan handles message sending
 */
export class BaileysMessagePlan {
    static get planId(): string { return 'baileys-message'; }
    static get planName(): string { return 'Baileys Message'; }
    static get description(): string { return 'Send messages via WhatsApp'; }
    static get version(): string { return '1.0.0'; }

    private client: BaileysClient;
    private messageMapper: BaileysMessageMapper;
    private contactMapper: BaileysContactMapper;

    constructor(
        client: BaileysClient,
        messageMapper: BaileysMessageMapper,
        contactMapper: BaileysContactMapper
    ) {
        this.client = client;
        this.messageMapper = messageMapper;
        this.contactMapper = contactMapper;
    }

    /**
     * Send a text message via WhatsApp
     *
     * Takes a topic ID and text, translates to WhatsApp JID, and sends.
     */
    async sendMessage(request: SendMessageRequest): Promise<SendMessageResponse> {
        try {
            // Check connection
            if (!this.client.isConnected()) {
                return {
                    success: false,
                    error: 'Not connected to WhatsApp'
                };
            }

            const { topicId, text } = request;

            if (!text || text.trim().length === 0) {
                return {
                    success: false,
                    error: 'Message text is required'
                };
            }

            // Get the WhatsApp JID for this topic
            const jid = await this.messageMapper.getJidForTopic(topicId as SHA256IdHash<Topic>);

            if (!jid) {
                return {
                    success: false,
                    error: `No WhatsApp chat found for topic ${topicId.substring(0, 8)}...`
                };
            }

            // Send the message
            const messageId = await this.client.sendTextMessage(jid, text);

            console.log(`[BaileysMessagePlan] Sent message to ${jid.substring(0, 12)}..., id: ${messageId.substring(0, 8)}...`);

            return {
                success: true,
                messageId
            };

        } catch (error) {
            console.error('[BaileysMessagePlan] Failed to send message:', error);
            return {
                success: false,
                error: (error as Error).message
            };
        }
    }

    /**
     * Send a message directly to a WhatsApp JID
     *
     * Useful for sending to a specific contact without topic lookup.
     */
    async sendMessageToJid(jid: string, text: string): Promise<SendMessageResponse> {
        try {
            if (!this.client.isConnected()) {
                return {
                    success: false,
                    error: 'Not connected to WhatsApp'
                };
            }

            if (!text || text.trim().length === 0) {
                return {
                    success: false,
                    error: 'Message text is required'
                };
            }

            const messageId = await this.client.sendTextMessage(jid, text);

            return {
                success: true,
                messageId
            };

        } catch (error) {
            return {
                success: false,
                error: (error as Error).message
            };
        }
    }

    /**
     * Send a message to a contact by their person ID
     *
     * Looks up the WhatsApp JID from the person ID and sends.
     */
    async sendMessageToPerson(personId: string, text: string): Promise<SendMessageResponse> {
        try {
            if (!this.client.isConnected()) {
                return {
                    success: false,
                    error: 'Not connected to WhatsApp'
                };
            }

            // Get WhatsApp JID for this person
            const jid = await this.contactMapper.getJidForPerson(personId as any);

            if (!jid) {
                return {
                    success: false,
                    error: `No WhatsApp contact found for person ${personId.substring(0, 8)}...`
                };
            }

            const messageId = await this.client.sendTextMessage(jid, text);

            return {
                success: true,
                messageId
            };

        } catch (error) {
            return {
                success: false,
                error: (error as Error).message
            };
        }
    }
}
