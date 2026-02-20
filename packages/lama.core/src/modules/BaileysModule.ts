/**
 * BaileysModule - WhatsApp integration via Baileys
 *
 * Provides:
 * - BaileysConnectionPlan (connect, disconnect, auth)
 * - BaileysMessagePlan (send messages)
 * - BaileysClient (for advanced usage)
 *
 * Events are emitted via OEvent for platform-specific UI integration.
 */
import type { Module } from '@refinio/api';
import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';
import type ChannelManager from '@refinio/one.models-exp/lib/models/ChannelManager.js';
import type TopicModel from '@refinio/one.models-exp/lib/models/Chat/TopicModel.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Topic } from '@refinio/one.models-exp/lib/recipes/ChatRecipes.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';

// ONE.core storage imports
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { getObject, storeUnversionedObject } from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import { getInstanceOwnerIdHash } from '@refinio/one.core-exp/lib/instance.js';
import { OEvent } from '@refinio/one.models-exp/lib/misc/OEvent.js';
// chat.baileys imports
import { BaileysClient } from '@refinio/chat.baileys/services/BaileysClient.js';
import { BaileysAuthService, type AuthServiceDeps } from '@refinio/chat.baileys/services/BaileysAuthService.js';
import { BaileysContactMapper, type ContactMapperDeps } from '@refinio/chat.baileys/services/BaileysContactMapper.js';
import { BaileysMessageMapper, type MessageMapperDeps } from '@refinio/chat.baileys/services/BaileysMessageMapper.js';
import { WhatsAppStatusService, type StatusServiceDeps } from '@refinio/chat.baileys/services/WhatsAppStatusService.js';
import { WhatsAppChatPreferenceService, type ChatPreferenceServiceDeps } from '@refinio/chat.baileys/services/WhatsAppChatPreferenceService.js';
import { BaileysConnectionPlan } from '@refinio/chat.baileys/plans/BaileysConnectionPlan.js';
import { BaileysMessagePlan } from '@refinio/chat.baileys/plans/BaileysMessagePlan.js';
import { BulkImportOrchestrator } from '@refinio/chat.baileys/services/BulkImportOrchestrator.js';
import type { WhatsAppMessage } from '@refinio/chat.baileys/types/index.js';
import type { WhatsAppStatus } from '@refinio/chat.baileys/recipes/WhatsAppStatusRecipe.js';
import type { WhatsAppChatPreference } from '@refinio/chat.baileys/recipes/WhatsAppChatPreferenceRecipe.js';
import type { TopicDimension } from '../dimensions/TopicDimension.js';

/**
 * BaileysModule provides WhatsApp integration
 */
export class BaileysModule implements Module {
    readonly name = 'BaileysModule';

    static demands = [
        { targetType: 'LeuteModel', required: true },
        { targetType: 'ChannelManager', required: true },
        { targetType: 'TopicModel', required: true },
        { targetType: 'OneCore', required: true },
        { targetType: 'TopicDimension', required: false }
    ];

    static supplies = [
        { targetType: 'BaileysConnectionPlan' },
        { targetType: 'BaileysMessagePlan' },
        { targetType: 'BaileysClient' }
    ];

    private deps: {
        leuteModel?: LeuteModel;
        channelManager?: ChannelManager;
        topicModel?: TopicModel;
        oneCore?: any;
        topicDimension?: TopicDimension;
    } = {};

    // Instance ID for auth storage (can be overridden via setInstanceId)
    private instanceId = 'default';

    // Services
    private client!: BaileysClient;
    private authService!: BaileysAuthService;
    private statusService!: WhatsAppStatusService;
    private chatPreferenceService!: WhatsAppChatPreferenceService;
    private contactMapper!: BaileysContactMapper;
    private messageMapper!: BaileysMessageMapper;

    // Plans (public for IPC)
    public connectionPlan!: BaileysConnectionPlan;
    public messagePlan!: BaileysMessagePlan;

    // Bulk import orchestrator — O(n) history sync
    private orchestrator!: BulkImportOrchestrator;

    // Filter mode: when true, buffer messages but don't flush until user confirms
    private filterMode = false;

    // Import progress tracking
    private importState = {
        messagesImported: 0,
        messagesReceived: 0,
        chatsCreated: 0,
        activeBatches: 0,
        failed: 0,
        startedAt: 0
    };
    private importProgressTimer: ReturnType<typeof setTimeout> | null = null;

    // Discovered chats from WhatsApp (source of truth for import selection)
    private discoveredChats: Array<{ chatJid: string; chatName?: string; isGroup: boolean }> = [];

    // JID → display name from all contact sources (upsert, update, pushName)
    private contactNames = new Map<string, string>();

    // Chats discovered event (for UI when filter mode is active)
    public onChatsDiscovered = new OEvent<(chats: Array<{ chatJid: string; chatName?: string; isGroup: boolean }>) => void>();

    // UI Events (OEvent pattern)
    public onQRCode = new OEvent<(qr: string) => void>();
    public onQRCodeBase64 = new OEvent<(qrBase64: string) => void>();
    public onPairingCode = new OEvent<(code: string) => void>();
    public onConnectionChanged = new OEvent<(connected: boolean) => void>();
    public onMessageReceived = new OEvent<(topicId: string) => void>();
    public onNewTopic = new OEvent<(topicId: string) => void>();
    public onError = new OEvent<(error: Error) => void>();
    public onLog = new OEvent<(entry: { level: 'info' | 'warn' | 'error'; message: string; timestamp: number }) => void>();
    public onSyncStats = new OEvent<(stats: { contactsCount: number; chatsCount: number; messagesCount: number; earliestMessage?: number; latestMessage?: number }) => void>();
    public onImportProgress = new OEvent<(progress: {
        messagesImported: number;
        messagesReceived: number;
        chatsCreated: number;
        activeBatches: number;
        failed: number;
        elapsedMs: number;
    }) => void>();

    /**
     * Set custom instance ID for auth storage
     * Must be called BEFORE init()
     */
    setInstanceId(id: string): void {
        this.instanceId = id;
    }

    async init(): Promise<void> {
        if (!this.hasRequiredDeps()) {
            throw new Error('BaileysModule missing required dependencies');
        }

        console.log('[BaileysModule] Initializing...');

        // Get owner ID - use getInstanceOwnerIdHash() to avoid loading Person from storage on fresh installs
        const ownerId = getInstanceOwnerIdHash() ?? await this.deps.leuteModel!.myMainIdentity();

        // Create storage dependencies for services
        // NOTE: Contact creation audit trail now handled via Assembly architecture
        // (StoryFactory → AssemblyListener → AssemblyDimension)
        const storageDeps = {
            storeVersionedObject: storeVersionedObject as any,
            getObjectByIdHash: getObjectByIdHash as any,
            storeUnversionedObject: storeUnversionedObject as any,
            getObject: getObject as any,
            calculateIdHashOfObj: calculateIdHashOfObj as any
        };

        // ContactMapper deps (journalPlan is optional and now deprecated)
        const contactMapperDeps: ContactMapperDeps = storageDeps as ContactMapperDeps;

        // Create services
        this.client = new BaileysClient();
        this.authService = new BaileysAuthService(storageDeps, this.instanceId);
        this.statusService = new WhatsAppStatusService(storageDeps, this.instanceId);
        this.chatPreferenceService = new WhatsAppChatPreferenceService(storageDeps);

        // Load existing status and restore persisted filter mode.
        // Only the preference service needs filterMode=true — it gates shouldImport()
        // for unknown chats. The module-level filterMode stays false so history sync
        // batches auto-flush (with shouldImport filtering) instead of buffering forever.
        await this.statusService.loadStatus();
        const savedFilterMode = this.statusService.getFilterMode();
        if (savedFilterMode) {
            this.chatPreferenceService.setFilterMode(true);
            console.log('[BaileysModule] Restored filterMode=true on preference service from persisted status');
        }

        this.contactMapper = new BaileysContactMapper(
            this.deps.leuteModel!,
            contactMapperDeps,
            ownerId
        );
        // Wire chat preference service to contact mapper
        this.contactMapper.setChatPreferenceService(this.chatPreferenceService);

        this.messageMapper = new BaileysMessageMapper(
            this.deps.topicModel!,
            this.deps.channelManager!,
            this.contactMapper,
            storageDeps,
            ownerId
        );
        // Wire chat preference service to message mapper
        this.messageMapper.setChatPreferenceService(this.chatPreferenceService);

        // Wire up new topic callback to emit UI event
        this.messageMapper.onNewTopic = (topicId: string) => {
            this.importState.chatsCreated++;
            console.log(`[BaileysModule] New topic created: ${topicId} (total: ${this.importState.chatsCreated})`);
            this.onNewTopic.emit(topicId);
            this.emitImportProgress();
        };

        // Wire up contact name callback to update topic display names
        this.contactMapper.onContactNameLearned = (jid: string, displayName: string) => {
            // Fire and forget - don't block contact mapping
            this.messageMapper.updateTopicDisplayName(jid, displayName).catch(err => {
                console.error(`[BaileysModule] Failed to update topic name for ${jid}:`, err);
            });
        };

        // Create plans
        this.connectionPlan = new BaileysConnectionPlan(this.client, this.authService);
        this.messagePlan = new BaileysMessagePlan(
            this.client,
            this.messageMapper,
            this.contactMapper
        );

        // Create bulk import orchestrator — O(n) linked list build instead of O(n²) merge
        this.orchestrator = new BulkImportOrchestrator(
            this.deps.topicModel!,
            this.contactMapper,
            this.messageMapper,
            storageDeps,
            ownerId
        );

        // Wire TopicDimension for conversation ordering after bulk import
        if (this.deps.topicDimension) {
            const dim = this.deps.topicDimension;
            this.orchestrator.onTopicActivity = (topicIdHash, timestamp) => {
                dim.touchActivity(topicIdHash, timestamp);
            };
        }

        // Wire display name resolver for topic creation during bulk import
        this.orchestrator.resolveDisplayName = (chatJid: string) => {
            // Try discovered chats first, then contact names
            const chat = this.discoveredChats.find(c => c.chatJid === chatJid);
            return chat?.chatName ?? this.contactNames.get(chatJid);
        };

        // Wire up event forwarding
        this.setupEventForwarding();

        // Auto-connect if we have a saved session (check auth state, more reliable than status)
        try {
            const authState = await this.authService.loadAuthState();
            if (authState?.creds?.me) {
                const phoneNumber = authState.creds.me.id?.split(':')[0] || 'unknown';
                console.log('[BaileysModule] Found saved auth for +' + phoneNumber + ', auto-connecting...');
                // Don't await - let it connect in background
                this.connectionPlan.connect({ useQR: true }).catch((error) => {
                    console.error('[BaileysModule] Auto-connect failed:', error);
                });
            } else {
                console.log('[BaileysModule] No saved auth found, waiting for manual connect');
            }
        } catch (error) {
            console.log('[BaileysModule] Could not check auth state:', error);
        }

        console.log('[BaileysModule] Initialized');
    }

    /**
     * Emit import progress (throttled to avoid flooding UI)
     */
    private emitImportProgress(): void {
        if (this.importProgressTimer) return;
        this.importProgressTimer = setTimeout(() => {
            this.importProgressTimer = null;
            this.onImportProgress.emit({
                messagesImported: this.importState.messagesImported,
                messagesReceived: this.importState.messagesReceived,
                chatsCreated: this.importState.chatsCreated,
                activeBatches: this.importState.activeBatches,
                failed: this.importState.failed,
                elapsedMs: this.importState.startedAt ? Date.now() - this.importState.startedAt : 0
            });
        }, 500);
    }

    /**
     * Flush a batch of messages from the orchestrator to ONE.core.
     * Uses takeBatch() to atomically capture the buffer, avoiding race conditions.
     */
    private async flushOrchestrator(): Promise<void> {
        const batch = this.orchestrator.takeBatch();
        if (batch.totalMessages === 0) return;

        // Filter out messages from disabled chats
        for (const [chatJid] of batch.buffer) {
            const shouldImport = await this.chatPreferenceService.shouldImport(chatJid);
            if (!shouldImport) {
                batch.totalMessages -= (batch.buffer.get(chatJid)?.length ?? 0);
                batch.buffer.delete(chatJid);
            }
        }

        if (batch.totalMessages === 0) return;

        console.log(`[BaileysModule] Flushing orchestrator: ${batch.totalMessages} messages across ${batch.buffer.size} chats`);

        this.importState.activeBatches++;
        this.emitImportProgress();

        try {
            const written = await this.orchestrator.flush((progress) => {
                this.importState.messagesImported = progress.messagesWritten;
                this.importState.chatsCreated = progress.chatsProcessed;
                this.emitImportProgress();
            }, batch);
            this.importState.messagesImported = written;
            this.importState.activeBatches--;
            this.emitImportProgress();
            console.log(`[BaileysModule] Orchestrator flush complete: ${written} messages`);
        } catch (error) {
            this.importState.activeBatches--;
            this.emitImportProgress();
            console.error(`[BaileysModule] Orchestrator flush failed:`, error);
            this.onError.emit(error as Error);
        }
    }

    /**
     * Set up event forwarding from BaileysClient to module OEvents
     */
    private setupEventForwarding(): void {
        // QR code events
        this.client.onQRCode.listen((qr) => {
            this.onQRCode.emit(qr);
        });

        this.client.onQRCodeBase64.listen((qrBase64) => {
            this.onQRCodeBase64.emit(qrBase64);
        });

        // Pairing code events
        this.client.onPairingCode.listen((code) => {
            this.onPairingCode.emit(code);
        });

        // Connection events
        this.client.onConnected.listen(async () => {
            console.log('[BaileysModule] Client connected, emitting onConnectionChanged(true)');
            const phoneNumber = this.client.getPhoneNumber() ?? undefined;
            await this.statusService.setConnected(true, phoneNumber);
            this.onConnectionChanged.emit(true);
        });

        this.client.onDisconnected.listen(async (reason) => {
            console.log(`[BaileysModule] Disconnected: ${reason}`);
            await this.statusService.setConnected(false, undefined, reason);

            // If logged out (401), clear saved session so next startup shows QR
            if (reason === 'Logged out') {
                console.log('[BaileysModule] Session invalidated, clearing saved auth');
                await this.authService.clearSession();
            }

            this.onConnectionChanged.emit(false);
        });

        // Error events
        this.client.onError.listen((error) => {
            this.onError.emit(error);
        });

        // Message received events (real-time incoming messages)
        this.client.onMessageReceived.listen(async (waMessage) => {
            // In filter mode, buffer real-time messages just like history sync
            // — only import messages from chats the user has selected
            const shouldImport = await this.chatPreferenceService.shouldImport(waMessage.chatJid);
            if (!shouldImport) {
                this.orchestrator.addMessage(waMessage);
                this.importState.messagesReceived++;
                return;
            }

            try {
                // Map incoming message to ONE.core
                await this.messageMapper.mapIncomingMessage(waMessage);
                this.importState.messagesImported++;
                this.emitImportProgress();

                // Emit event with topic ID for UI update
                const topicId = await this.messageMapper.getTopicForJid(waMessage.chatJid);
                if (topicId) {
                    this.onMessageReceived.emit(topicId);
                }
            } catch (error) {
                this.importState.failed++;
                console.error('[BaileysModule] Failed to process incoming message:', error);
                this.onError.emit(error as Error);
            }
        });

        // Contact updates — build name map, enrich discovered chat names,
        // and update existing contacts/topics with real names.
        // Note: We do NOT create new contacts here. Contacts are created on-demand
        // when messages are imported via mapIncomingMessage → mapContact(contact, chatJid),
        // which respects chat preferences. But when a contact already exists and we
        // learn a better name, we update it immediately.
        this.client.onContactsUpdate.listen(async (contacts) => {
            for (const contact of contacts) {
                const displayName = contact.name || contact.notify;
                if (!displayName) continue;
                this.contactNames.set(contact.jid, displayName);
                const chat = this.discoveredChats.find(c => c.chatJid === contact.jid);
                if (chat && !chat.chatName) {
                    chat.chatName = displayName;
                }

                // If this contact already exists in our system, update their name
                // mapContact handles dedup (cache hit) and calls updateContactName + onContactNameLearned
                if (this.contactMapper.hasContact(contact.jid)) {
                    this.contactMapper.mapContact(contact).catch(() => {});
                }
            }
        });

        // Log events
        this.client.onLog.listen((entry) => {
            this.onLog.emit(entry);
        });

        // Sync stats events
        this.client.onSyncStats.listen(async (stats) => {
            this.importState.messagesReceived = stats.messagesCount;
            if (!this.importState.startedAt && stats.messagesCount > 0) {
                this.importState.startedAt = Date.now();
            }
            await this.statusService.updateSyncStats(stats);
            this.onSyncStats.emit(stats);
            this.emitImportProgress();
        });

        // Chat discovery events — store discovered chats, create preferences,
        // but only pre-create topics for chats that are enabled (not in filter mode).
        // In filter mode, topics are created on-demand when the user confirms import
        // (BulkImportOrchestrator.flush calls ensureTopicsExist for the flushed chats).
        this.client.onChatsDiscovered.listen(async (chats) => {
            console.log(`[BaileysModule] Discovered ${chats.length} chats (filterMode=${this.filterMode})`);

            // Store discovered chats (source of truth for import selection)
            const mapped = chats.map(c => ({
                chatJid: c.jid,
                chatName: c.name,
                isGroup: c.jid.endsWith('@g.us')
            }));
            this.discoveredChats = mapped;

            // Emit discovery event for UI immediately (before slow preference/topic creation)
            this.onChatsDiscovered.emit(mapped);

            // Ensure preferences exist for all discovered chats (background, for enabled/importContacts state)
            for (const chat of mapped) {
                await this.chatPreferenceService.ensurePreference(chat.chatJid, chat.chatName, chat.isGroup);
            }

            // In filter mode, skip topic pre-creation — topics will be created
            // by BulkImportOrchestrator when the user confirms import.
            if (this.filterMode) {
                console.log(`[BaileysModule] Filter mode: skipping topic pre-creation for ${chats.length} chats`);
                return;
            }

            // Non-filter mode: pre-create topics for enabled chats only
            const enabledChats: Array<{ jid: string; name?: string }> = [];
            for (const chat of chats) {
                const shouldImport = await this.chatPreferenceService.shouldImport(chat.jid);
                if (shouldImport) {
                    enabledChats.push(chat);
                }
            }

            if (enabledChats.length === 0) {
                console.log(`[BaileysModule] No enabled chats to pre-create topics for`);
                return;
            }

            // Suppress per-topic newTopic events during batch creation
            const originalCallback = this.messageMapper.onNewTopic;
            const newTopicIds: string[] = [];
            this.messageMapper.onNewTopic = (topicId: string) => newTopicIds.push(topicId);

            try {
                const created = await this.messageMapper.ensureTopicsExist(enabledChats);
                console.log(`[BaileysModule] Pre-created ${created} topics from ${enabledChats.length} enabled chats (${chats.length} total discovered)`);
            } catch (error) {
                console.error('[BaileysModule] Failed to pre-create topics:', error);
            }

            // Restore callback
            this.messageMapper.onNewTopic = originalCallback;

            // Emit single batch event for UI refresh
            if (newTopicIds.length > 0) {
                this.onNewTopic.emit(newTopicIds[newTopicIds.length - 1]);
            }
        });

        // History sync events — collect batch into orchestrator, flush immediately
        this.client.onHistorySync.listen(async (data) => {
            const { messages, progress, isLatest } = data;

            this.importState.messagesReceived += messages.length;
            if (!this.importState.startedAt && messages.length > 0) {
                this.importState.startedAt = Date.now();
            }
            console.log(`[BaileysModule] History sync: ${messages.length} messages, progress=${progress ?? '?'}%, isLatest=${isLatest ?? false}, total received: ${this.importState.messagesReceived}`);
            this.emitImportProgress();

            if (messages.length === 0) return;

            // Add messages to orchestrator buffer (safe even during concurrent flushes)
            for (const msg of messages) {
                this.orchestrator.addMessage(msg);
            }

            // In filter mode, buffer messages but don't flush until user confirms
            if (this.filterMode) {
                console.log(`[BaileysModule] Filter mode: buffered ${messages.length} messages, waiting for user confirmation`);
                return;
            }

            this.flushOrchestrator().catch(error => {
                console.error('[BaileysModule] Flush failed:', error);
                this.onError.emit(error as Error);
            });
        });
    }

    async shutdown(): Promise<void> {
        console.log('[BaileysModule] Shutting down...');

        // Disconnect from WhatsApp (preserves session for reconnect)
        if (this.client?.isConnected()) {
            await this.client.disconnect();
        }

        console.log('[BaileysModule] Shutdown complete');
    }

    setDependency(targetType: string, instance: any): void {
        const key = targetType.charAt(0).toLowerCase() + targetType.slice(1);
        this.deps[key as keyof typeof this.deps] = instance;
    }

    emitSupplies(registry: any): void {
        registry.supply('BaileysConnectionPlan', this.connectionPlan);
        registry.supply('BaileysMessagePlan', this.messagePlan);
        registry.supply('BaileysClient', this.client);
    }

    private hasRequiredDeps(): boolean {
        return !!(
            this.deps.leuteModel &&
            this.deps.channelManager &&
            this.deps.topicModel &&
            this.deps.oneCore
        );
    }

    /**
     * Get the BaileysClient instance for advanced usage
     */
    getClient(): BaileysClient {
        return this.client;
    }

    /**
     * Get the contact mapper for contact lookups
     */
    getContactMapper(): BaileysContactMapper {
        return this.contactMapper;
    }

    /**
     * Get the message mapper for topic/JID lookups
     */
    getMessageMapper(): BaileysMessageMapper {
        return this.messageMapper;
    }

    /**
     * Check if a topic is from WhatsApp
     */
    isWhatsAppTopic(topicIdHash: string): boolean {
        return this.messageMapper?.isWhatsAppTopic(topicIdHash as any) ?? false;
    }

    /**
     * Get all known WhatsApp topic IDs
     */
    getAllWhatsAppTopicIds(): SHA256IdHash<Topic>[] {
        return this.messageMapper?.getAllWhatsAppTopicIds() ?? [];
    }

    /**
     * Get current WhatsApp status (from storage)
     */
    getWhatsAppStatus(): WhatsAppStatus | null {
        return this.statusService?.getStatus() ?? null;
    }

    /**
     * Get the status service for direct access
     */
    getStatusService(): WhatsAppStatusService {
        return this.statusService;
    }

    /**
     * Get the chat preference service for direct access
     */
    getChatPreferenceService(): WhatsAppChatPreferenceService {
        return this.chatPreferenceService;
    }

    /**
     * Get all WhatsApp chats with their preferences
     * Combines topic mapping data with chat preferences
     */
    async getWhatsAppChats(): Promise<Array<{
        chatJid: string;
        chatName?: string;
        isGroup: boolean;
        importContacts: boolean;
        enabled: boolean;
    }>> {
        // Primary source: discovered chats from WhatsApp history sync
        // Enriched with preference data (enabled, importContacts)
        const preferences = this.chatPreferenceService.getAllPreferences();
        const prefMap = new Map(preferences.map((p: WhatsAppChatPreference) => [p.chatJid, p]));

        const result: Array<{
            chatJid: string;
            chatName?: string;
            isGroup: boolean;
            importContacts: boolean;
            enabled: boolean;
        }> = [];

        // Use discovered chats as base — these are the actual WhatsApp chats
        for (const chat of this.discoveredChats) {
            const pref = prefMap.get(chat.chatJid);
            result.push({
                chatJid: chat.chatJid,
                chatName: chat.chatName ?? this.contactNames.get(chat.chatJid) ?? pref?.chatName,
                isGroup: chat.isGroup,
                importContacts: pref?.importContacts ?? false,
                enabled: pref?.enabled ?? !this.filterMode
            });
        }

        // If no discovered chats yet, fall back to preferences cache
        if (result.length === 0) {
            for (const pref of preferences) {
                result.push({
                    chatJid: pref.chatJid,
                    chatName: pref.chatName,
                    isGroup: pref.isGroup,
                    importContacts: pref.importContacts,
                    enabled: pref.enabled ?? true
                });
            }
        }

        return result;
    }

    /**
     * Set chat preference for contact import
     */
    async setChatPreference(chatJid: string, importContacts: boolean): Promise<void> {
        await this.chatPreferenceService.setPreference(chatJid, importContacts);
    }

    /**
     * Set the enabled state for a chat (controls whether ANY content is imported).
     * Enabling a chat also enables contact import for its participants.
     */
    async setChatEnabled(chatJid: string, enabled: boolean): Promise<void> {
        await this.chatPreferenceService.setEnabled(chatJid, enabled);
        if (enabled) {
            await this.chatPreferenceService.setPreference(chatJid, true);
        }
    }

    /**
     * Enable filter mode — new chats default to enabled: false,
     * history sync messages are buffered until confirmImport() is called.
     */
    setFilterMode(enabled: boolean): void {
        this.filterMode = enabled;
        this.chatPreferenceService.setFilterMode(enabled);
        this.statusService.setFilterMode(enabled).catch(err => {
            console.error('[BaileysModule] Failed to persist filterMode:', err);
        });
        console.log(`[BaileysModule] Filter mode: ${enabled}`);
    }

    /**
     * Get current filter mode state.
     * Returns the preference service's filter mode — the actual gate for imports.
     * After confirmImport(), module.filterMode is false (so history sync auto-flushes)
     * but the preference service stays in filter mode (so new chats are rejected).
     */
    isFilterMode(): boolean {
        return this.chatPreferenceService.filterMode;
    }

    /**
     * Confirm import — called by UI when user has selected chats.
     * Flushes buffered history sync messages (filtering out disabled chats),
     * then disables filter mode so subsequent history sync batches auto-flush.
     */
    async confirmImport(): Promise<void> {
        console.log('[BaileysModule] User confirmed import, flushing buffered messages...');
        // Disable filterMode on the module so the history sync handler auto-flushes
        // subsequent batches instead of buffering forever. But keep the preference
        // service in filter mode so shouldImport() still rejects non-enabled chats.
        this.filterMode = false;
        await this.flushOrchestrator();
        console.log('[BaileysModule] Import complete, auto-flushing remaining sync batches');
    }
}
