import type {TrustLevel} from '@refinio/trust.core/types/trust-types.js';
import type {
    ChannelEntry,
    ChumFilterFn,
    FilterFactory,
    ImportBatch,
    ImportBatchHook,
    SyncContext,
    SyncRule
} from '../types/sync-types.js';
import type {SyncEventBus} from './SyncEventBus.js';
import {defaultRules} from '../rules/default-rules.js';

const MAX_ON_IMPORTED_LOAD_ATTEMPTS = 20;
const ON_IMPORTED_RETRY_BASE_MS = 100;
const ON_IMPORTED_RETRY_MAX_MS = 1000;

export interface SyncFilterFactoryConfig {
    /** Resolve a peer's trust level */
    getPeerTrustLevel: (peerId: string) => Promise<TrustLevel>;
    /** Load an object from storage (for supply registration).
     *  CHUM passes content hashes for unversioned objects, idHashes for versioned.
     *  Implementations must use the type to determine the correct storage lookup. */
    loadObject?: (hash: string, type: string) => Promise<Record<string, unknown> | undefined>;
    /** Custom rules (merged with defaults) */
    rules?: Map<string, SyncRule>;
    /** Log filter decisions */
    log?: boolean;
    /** Event bus for domain event emission on import */
    eventBus?: SyncEventBus;
    /** Load existing channels from storage for demand checks.
     *  Without this, demand types are denied until ChannelInfo passes through the filter. */
    getExistingChannels?: () => Promise<Map<string, ChannelEntry>>;
    /**
     * If true, onImported handlers are not executed from importFilter.
     * Use createImportBatchHook() to run them once per importer cycle instead.
     */
    deferOnImportedToBatch?: boolean;
}

interface PeerSyncState {
    context: SyncContext;
    trustResolved: boolean;
    channelsLoaded: boolean;
}

export class SyncFilterFactory {
    private rules: Map<string, SyncRule>;
    private config: SyncFilterFactoryConfig;
    private peerStates = new Map<string, PeerSyncState>();

    constructor(config: SyncFilterFactoryConfig) {
        this.config = config;
        this.rules = new Map([...defaultRules, ...(config.rules ?? [])]);
    }

    private getPeerState(remotePersonId: string): PeerSyncState {
        const existing = this.peerStates.get(remotePersonId);
        if (existing) {
            return existing;
        }

        const created: PeerSyncState = {
            context: {
                peerTrustLevel: 'unknown',
                channels: new Map(),
                eventBus: this.config.eventBus
            },
            trustResolved: false,
            channelsLoaded: false
        };
        this.peerStates.set(remotePersonId, created);
        return created;
    }

    private async ensurePeerContextLoaded(remotePersonId: string, state: PeerSyncState): Promise<void> {
        // Lazy-resolve peer trust level
        if (!state.trustResolved) {
            state.context.peerTrustLevel = await this.config.getPeerTrustLevel(remotePersonId);
            state.trustResolved = true;
        }

        // Lazy-load existing channels from storage.
        // ChannelInfo objects imported in previous sessions won't pass through this
        // filter again (CHUM skips existing objects), so the onImported handler
        // never fires and context.channels stays empty. Pre-populate from storage.
        if (!state.channelsLoaded && this.config.getExistingChannels) {
            const existing = await this.config.getExistingChannels();
            for (const [key, entry] of existing) {
                state.context.channels.set(key, entry);
            }
            state.channelsLoaded = true;
            if (this.config.log) {
                console.log(`[SyncFilter:import] Pre-loaded ${existing.size} channels from storage`);
            }
        }
    }

    private runOnImportedWithRetries(
        hash: string,
        type: string,
        onImported: NonNullable<SyncRule['onImported']>,
        context: SyncContext
    ): void {
        const loadObject = this.config.loadObject;
        if (!loadObject) {
            return;
        }

        const logEnabled = this.config.log;
        (async () => {
            for (let attempt = 0; attempt < MAX_ON_IMPORTED_LOAD_ATTEMPTS; attempt++) {
                const obj = await loadObject(hash, type);
                if (obj) {
                    if (logEnabled) {
                        console.log(`[SyncFilter:onImported] ${type} ${hash.substring(0, 8)} loaded (attempt ${attempt + 1})`);
                    }
                    await onImported(hash, obj, context);
                    if (logEnabled) {
                        console.log(`[SyncFilter:onImported] ${type} ${hash.substring(0, 8)} handler completed`);
                    }
                    return;
                }
                if (logEnabled && attempt > 0) {
                    console.log(`[SyncFilter:onImported] ${type} ${hash.substring(0, 8)} retry ${attempt + 1}/${MAX_ON_IMPORTED_LOAD_ATTEMPTS}`);
                }
                const retryDelayMs = Math.min(
                    ON_IMPORTED_RETRY_BASE_MS * (attempt + 1),
                    ON_IMPORTED_RETRY_MAX_MS
                );
                await new Promise(r => setTimeout(r, retryDelayMs));
            }
            if (logEnabled) {
                console.log(`[SyncFilter:onImported] ${type} ${hash.substring(0, 8)} FAILED: object not found after ${MAX_ON_IMPORTED_LOAD_ATTEMPTS} attempts`);
            }
        })().catch((err) => {
            console.error(`[SyncFilter:onImported] ${type} ${hash.substring(0, 8)} ERROR:`, err);
        });
    }

    createImportFilter(remotePersonId: string): ChumFilterFn {
        const state = this.getPeerState(remotePersonId);

        return async (hash: string, type: string): Promise<boolean> => {
            // Version node types are internal ONE.core infrastructure required for
            // versioned object sync. Always allow — they are not application-level types.
            if (type === 'VersionNodeEdge' || type === 'VersionNodeChange' || type === 'VersionNodeMerge') {
                return true;
            }

            await this.ensurePeerContextLoaded(remotePersonId, state);

            const rule = this.rules.get(type);

            // No explicit rule: allow by default.
            // Only control-plane types (Access, IdAccess) and content types
            // (ChatMessage, etc.) have rules — everything else is data.
            if (!rule) {
                if (this.config.log) {
                    console.log(
                        `[SyncFilter:import] ALLOW ${type} ${hash.substring(0, 8)}: no rule (default allow)`
                    );
                }
                return true;
            }

            // Check demands
            if (!rule.canImport(state.context)) {
                if (this.config.log) {
                    console.log(
                        `[SyncFilter:import] DENY ${type} ${hash.substring(0, 8)}: demands not met`
                    );
                }
                return false;
            }

            if (this.config.log) {
                console.log(
                    `[SyncFilter:import] ALLOW ${type} ${hash.substring(0, 8)}`
                );
            }

            // Supply side: register context after import.
            // The filter runs BEFORE CHUM stores the object, so loadObject
            // may not find it immediately. Retry with backoff to allow
            // CHUM to complete the store.
            if (rule.onImported && this.config.loadObject && !this.config.deferOnImportedToBatch) {
                this.runOnImportedWithRetries(hash, type, rule.onImported, state.context);
            }

            return true;
        };
    }

    createImportBatchHook(remotePersonId: string): ImportBatchHook {
        const state = this.getPeerState(remotePersonId);

        return async (batch: ImportBatch): Promise<void> => {
            if (!this.config.loadObject) {
                return;
            }

            if (batch.imported.length === 0) {
                return;
            }

            await this.ensurePeerContextLoaded(remotePersonId, state);

            let hadEntryErrors = false;
            for (const entry of batch.imported) {
                const rule = this.rules.get(entry.type);
                if (!rule?.onImported) {
                    continue;
                }

                try {
                    const obj = await this.config.loadObject(entry.hash, entry.type);
                    if (!obj) {
                        if (this.config.log) {
                            console.log(
                                `[SyncFilter:batch] SKIP ${entry.type} ${entry.hash.substring(0, 8)}: object not found after cycle`
                            );
                        }
                        continue;
                    }

                    await rule.onImported(entry.hash, obj, state.context);
                    if (this.config.log) {
                        console.log(
                            `[SyncFilter:batch] onImported ${entry.type} ${entry.hash.substring(0, 8)} (${batch.startedAtMs} -> ${batch.completedAtMs})`
                        );
                    }
                } catch (err) {
                    hadEntryErrors = true;
                    console.error(
                        `[SyncFilter:batch] ERROR ${entry.type} ${entry.hash.substring(0, 8)}:`,
                        err
                    );
                }
            }

            if (hadEntryErrors && this.config.log) {
                console.log(`[SyncFilter:batch] Completed with entry errors for peer ${remotePersonId.substring(0, 8)}`);
            }
        };
    }

    createImportBatchHookFactory(): (remotePersonId: string) => ImportBatchHook {
        return (remotePersonId: string) => this.createImportBatchHook(remotePersonId);
    }

    clearPeerState(remotePersonId: string): void {
        this.peerStates.delete(remotePersonId);
    }

    clearAllPeerStates(): void {
        this.peerStates.clear();
    }

    /** Factory function compatible with ConnectionsModel.importFilterFactory */
    createImportFilterFactory(): FilterFactory {
        return (remotePersonId: string) => this.createImportFilter(remotePersonId);
    }
}
