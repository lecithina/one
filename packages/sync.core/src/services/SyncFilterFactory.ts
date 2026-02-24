import type {TrustLevel} from '@refinio/trust.core/types/trust-types.js';
import type {ChannelEntry, ChumFilterFn, FilterFactory, SyncContext, SyncRule} from '../types/sync-types.js';
import type {SyncEventBus} from './SyncEventBus.js';
import {defaultRules} from '../rules/default-rules.js';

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
}

export class SyncFilterFactory {
    private rules: Map<string, SyncRule>;
    private config: SyncFilterFactoryConfig;

    constructor(config: SyncFilterFactoryConfig) {
        this.config = config;
        this.rules = new Map([...defaultRules, ...(config.rules ?? [])]);
    }

    createImportFilter(remotePersonId: string): ChumFilterFn {
        const context: SyncContext = {
            peerTrustLevel: 'unknown', // resolved lazily
            channels: new Map(),
            eventBus: this.config.eventBus
        };
        let trustResolved = false;
        let channelsLoaded = false;

        return async (hash: string, type: string): Promise<boolean> => {
            // Version node types are internal ONE.core infrastructure required for
            // versioned object sync. Always allow — they are not application-level types.
            if (type === 'VersionNodeEdge' || type === 'VersionNodeChange' || type === 'VersionNodeMerge') {
                return true;
            }

            // Lazy-resolve peer trust level
            if (!trustResolved) {
                context.peerTrustLevel = await this.config.getPeerTrustLevel(
                    remotePersonId
                );
                trustResolved = true;
            }

            // Lazy-load existing channels from storage.
            // ChannelInfo objects imported in previous sessions won't pass through this
            // filter again (CHUM skips existing objects), so the onImported handler
            // never fires and context.channels stays empty. Pre-populate from storage.
            if (!channelsLoaded && this.config.getExistingChannels) {
                const existing = await this.config.getExistingChannels();
                for (const [key, entry] of existing) {
                    context.channels.set(key, entry);
                }
                channelsLoaded = true;
                if (this.config.log) {
                    console.log(`[SyncFilter:import] Pre-loaded ${existing.size} channels from storage`);
                }
            }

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
            if (!rule.canImport(context)) {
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
            if (rule.onImported && this.config.loadObject) {
                const loadObject = this.config.loadObject;
                const onImported = rule.onImported;
                const logEnabled = this.config.log;
                (async () => {
                    for (let attempt = 0; attempt < 5; attempt++) {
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
                            console.log(`[SyncFilter:onImported] ${type} ${hash.substring(0, 8)} retry ${attempt + 1}/5`);
                        }
                        await new Promise(r => setTimeout(r, 100 * (attempt + 1)));
                    }
                    if (logEnabled) {
                        console.log(`[SyncFilter:onImported] ${type} ${hash.substring(0, 8)} FAILED: object not found after 5 attempts`);
                    }
                })().catch((err) => {
                    console.error(`[SyncFilter:onImported] ${type} ${hash.substring(0, 8)} ERROR:`, err);
                });
            }

            return true;
        };
    }

    /** Factory function compatible with ConnectionsModel.importFilterFactory */
    createImportFilterFactory(): FilterFactory {
        return (remotePersonId: string) => this.createImportFilter(remotePersonId);
    }
}
