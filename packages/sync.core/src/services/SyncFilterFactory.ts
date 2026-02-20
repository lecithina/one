import type {TrustLevel} from '@refinio/trust.core/types/trust-types.js';
import type {ChumFilterFn, FilterFactory, SyncContext, SyncRule} from '../types/sync-types.js';
import type {SyncEventBus} from './SyncEventBus.js';
import {defaultRules} from '../rules/default-rules.js';

export interface SyncFilterFactoryConfig {
    /** Resolve a peer's trust level */
    getPeerTrustLevel: (peerId: string) => Promise<TrustLevel>;
    /** Load an object from storage (for supply registration) */
    loadObject?: (hash: string) => Promise<Record<string, unknown> | undefined>;
    /** Custom rules (merged with defaults) */
    rules?: Map<string, SyncRule>;
    /** Log filter decisions */
    log?: boolean;
    /** Event bus for domain event emission on import */
    eventBus?: SyncEventBus;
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

            const rule = this.rules.get(type);

            // Unknown type: deny (fail-safe)
            if (!rule) {
                if (this.config.log) {
                    console.log(
                        `[SyncFilter:import] DENY ${type} ${hash.substring(0, 8)}: unknown type`
                    );
                }
                return false;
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
                        const obj = await loadObject(hash);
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
