/**
 * WhatsAppStatusService - Manages WhatsApp connection status in ONE.core
 *
 * Tracks connection state, sync progress, and provides status to UI
 * without exposing sensitive credentials.
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { WhatsAppStatus } from '../recipes/WhatsAppStatusRecipe.js';
import type { SyncStats } from '../types/index.js';

/**
 * Dependencies for ONE.core storage operations
 */
export interface StatusServiceDeps {
    /** Store a versioned object */
    storeVersionedObject: (obj: any) => Promise<{ hash: SHA256Hash<any>; idHash: SHA256IdHash<any> }>;
    /** Get object by ID hash */
    getObjectByIdHash: (idHash: SHA256IdHash<any>) => Promise<{ obj: any } | undefined>;
    /** Calculate ID hash for an object */
    calculateIdHashOfObj: (obj: any) => Promise<SHA256IdHash<any>>;
}

/**
 * WhatsAppStatusService manages connection status persistence
 */
export class WhatsAppStatusService {
    private deps: StatusServiceDeps;
    private instanceId: string;
    private statusIdHash: SHA256IdHash<WhatsAppStatus> | null = null;
    private currentStatus: WhatsAppStatus | null = null;

    constructor(deps: StatusServiceDeps, instanceId: string) {
        this.deps = deps;
        this.instanceId = instanceId;
    }

    /**
     * Load existing status from ONE.core
     */
    async loadStatus(): Promise<WhatsAppStatus | null> {
        try {
            // Calculate the ID hash for our status
            const statusObj: WhatsAppStatus = {
                $type$: 'WhatsAppStatus',
                instanceId: this.instanceId,
                connected: false,
                contactsCount: 0,
                chatsCount: 0,
                messagesCount: 0,
                updatedAt: 0
            };

            this.statusIdHash = await this.deps.calculateIdHashOfObj(statusObj);

            const result = await this.deps.getObjectByIdHash(this.statusIdHash);
            if (!result || !result.obj) {
                console.log('[WhatsAppStatusService] No existing status found');
                return null;
            }

            this.currentStatus = result.obj as WhatsAppStatus;
            console.log(`[WhatsAppStatusService] Loaded status: connected=${this.currentStatus.connected}, phone=${this.currentStatus.phoneNumber || 'unknown'}`);

            return this.currentStatus;
        } catch (error) {
            const msg = (error as Error).message || '';
            if (msg.includes('SB-READ2') || msg.includes('File not found') || msg.includes('not found')) {
                console.log('[WhatsAppStatusService] No saved status (first run or after clear)');
            } else {
                console.error('[WhatsAppStatusService] Failed to load status:', error);
            }
            return null;
        }
    }

    /**
     * Get current in-memory status (may not be persisted yet)
     */
    getStatus(): WhatsAppStatus | null {
        return this.currentStatus;
    }

    /**
     * Update connection status
     */
    async setConnected(connected: boolean, phoneNumber?: string, disconnectReason?: string): Promise<void> {
        const now = Date.now();

        // Merge with existing status or create new
        const status: WhatsAppStatus = {
            $type$: 'WhatsAppStatus',
            instanceId: this.instanceId,
            connected,
            phoneNumber: phoneNumber ?? this.currentStatus?.phoneNumber,
            lastConnectedAt: connected ? now : this.currentStatus?.lastConnectedAt,
            lastDisconnectedAt: connected ? this.currentStatus?.lastDisconnectedAt : now,
            disconnectReason: connected ? undefined : disconnectReason,
            contactsCount: this.currentStatus?.contactsCount ?? 0,
            chatsCount: this.currentStatus?.chatsCount ?? 0,
            messagesCount: this.currentStatus?.messagesCount ?? 0,
            earliestMessageAt: this.currentStatus?.earliestMessageAt,
            latestMessageAt: this.currentStatus?.latestMessageAt,
            filterMode: this.currentStatus?.filterMode,
            updatedAt: now
        };

        await this.saveStatus(status);
    }

    /**
     * Update sync statistics
     */
    async updateSyncStats(stats: SyncStats): Promise<void> {
        if (!this.currentStatus) {
            // Create initial status if none exists
            this.currentStatus = {
                $type$: 'WhatsAppStatus',
                instanceId: this.instanceId,
                connected: true,
                contactsCount: 0,
                chatsCount: 0,
                messagesCount: 0,
                updatedAt: Date.now()
            };
        }

        const status: WhatsAppStatus = {
            ...this.currentStatus,
            contactsCount: stats.contactsCount,
            chatsCount: stats.chatsCount,
            messagesCount: stats.messagesCount,
            earliestMessageAt: stats.earliestMessage,
            latestMessageAt: stats.latestMessage,
            updatedAt: Date.now()
        };

        await this.saveStatus(status);
    }

    /**
     * Persist filter mode setting so it survives app restarts
     */
    async setFilterMode(filterMode: boolean): Promise<void> {
        if (!this.currentStatus) {
            this.currentStatus = {
                $type$: 'WhatsAppStatus',
                instanceId: this.instanceId,
                connected: false,
                contactsCount: 0,
                chatsCount: 0,
                messagesCount: 0,
                updatedAt: Date.now()
            };
        }

        const status: WhatsAppStatus = {
            ...this.currentStatus,
            filterMode,
            updatedAt: Date.now()
        };

        await this.saveStatus(status);
    }

    /**
     * Get persisted filter mode (defaults to false if not set)
     */
    getFilterMode(): boolean {
        return this.currentStatus?.filterMode ?? false;
    }

    /**
     * Reset status (e.g., when clearing session)
     */
    async resetStatus(): Promise<void> {
        const status: WhatsAppStatus = {
            $type$: 'WhatsAppStatus',
            instanceId: this.instanceId,
            connected: false,
            phoneNumber: undefined,
            lastConnectedAt: this.currentStatus?.lastConnectedAt,
            lastDisconnectedAt: Date.now(),
            disconnectReason: 'Session cleared',
            contactsCount: 0,
            chatsCount: 0,
            messagesCount: 0,
            earliestMessageAt: undefined,
            latestMessageAt: undefined,
            updatedAt: Date.now()
        };

        await this.saveStatus(status);
    }

    /**
     * Save status to ONE.core
     */
    private async saveStatus(status: WhatsAppStatus): Promise<void> {
        try {
            await this.deps.storeVersionedObject(status);
            this.currentStatus = status;
            console.log(`[WhatsAppStatusService] Saved status: connected=${status.connected}`);
        } catch (error) {
            console.error('[WhatsAppStatusService] Failed to save status:', error);
            // Still update in-memory status even if persistence fails
            this.currentStatus = status;
        }
    }
}
