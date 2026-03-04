import {describe, it, expect, vi} from 'vitest';
import {SyncFilterFactory} from '../services/SyncFilterFactory.js';
import type {TrustLevel} from '@refinio/trust.core/types/trust-types.js';
import type {SyncRule} from '../types/sync-types.js';

function createFactory(opts: {
    peerTrust?: TrustLevel;
    objects?: Map<string, Record<string, unknown>>;
    log?: boolean;
    rules?: Map<string, SyncRule>;
}) {
    const objectStore = opts.objects ?? new Map();
    return new SyncFilterFactory({
        getPeerTrustLevel: async () => opts.peerTrust ?? 'unknown',
        loadObject: async (hash) => objectStore.get(hash),
        log: opts.log ?? false,
        rules: opts.rules
    });
}

describe('SyncFilterFactory import filter', () => {
    describe('supply types', () => {
        it('allows ChannelInfo (supply type)', async () => {
            const factory = createFactory({peerTrust: 'unknown'});
            const filter = factory.createImportFilter('peer1');
            expect(await filter('hash1', 'ChannelInfo')).toBe(true);
        });

        it('allows Person (supply type)', async () => {
            const factory = createFactory({peerTrust: 'unknown'});
            const filter = factory.createImportFilter('peer1');
            expect(await filter('hash1', 'Person')).toBe(true);
        });

        it('allows Keys (supply type)', async () => {
            const factory = createFactory({peerTrust: 'unknown'});
            const filter = factory.createImportFilter('peer1');
            expect(await filter('hash1', 'Keys')).toBe(true);
        });

        it('allows all infrastructure supply types', async () => {
            const factory = createFactory({peerTrust: 'unknown'});
            const filter = factory.createImportFilter('peer1');
            const supplyTypes = [
                'Keys',
                'Person',
                'Instance',
                'CryptoApi',
                'SignKey',
                'EncryptionKey',
                'AccessCertificate',
                'Access',
                'IdAccess',
                'HashGroup',
                'ChannelInfo',
                'ChannelInit',
                'PersonName',
                'Topic'
            ];
            for (const type of supplyTypes) {
                expect(await filter(`hash_${type}`, type)).toBe(true);
            }
        });
    });

    describe('supply registration', () => {
        it('ChannelInfo registers channel in context', async () => {
            const objects = new Map<string, Record<string, unknown>>();
            objects.set('channelHash1', {
                $type$: 'ChannelInfo',
                demandsTrustLevel: 'none',
                discriminator: 'glue'
            });

            const factory = createFactory({
                peerTrust: 'unknown',
                objects
            });
            const filter = factory.createImportFilter('peer1');

            // ChannelInfo passes
            expect(await filter('channelHash1', 'ChannelInfo')).toBe(true);

            // Wait for async supply registration
            await new Promise((resolve) => setTimeout(resolve, 10));

            // Now ChatMessage should pass (channel demands 'none', peer is 'unknown')
            expect(await filter('msgHash1', 'ChatMessage')).toBe(true);
        });

        it('keeps retrying onImported long enough for delayed storage visibility', async () => {
            let loadAttempts = 0;
            const delayedObject = {ready: true};
            const onImported = vi.fn();
            const syncFactory = new SyncFilterFactory({
                getPeerTrustLevel: async () => 'trusted',
                loadObject: async () => {
                    loadAttempts += 1;
                    return loadAttempts >= 6 ? delayedObject : undefined;
                },
                rules: new Map([
                    ['DelayedType', {
                        canImport: () => true,
                        onImported
                    }]
                ])
            });

            const filter = syncFactory.createImportFilter('peer1');
            expect(await filter('delayed-hash', 'DelayedType')).toBe(true);

            await new Promise((resolve) => setTimeout(resolve, 2500));

            expect(onImported).toHaveBeenCalledOnce();
            expect(loadAttempts).toBeGreaterThanOrEqual(6);
        });

        it('defers onImported side effects when batch hook mode is enabled', async () => {
            let loadAttempts = 0;
            const onImported = vi.fn();
            const syncFactory = new SyncFilterFactory({
                getPeerTrustLevel: async () => 'trusted',
                loadObject: async () => {
                    loadAttempts += 1;
                    return {ready: true};
                },
                rules: new Map([
                    ['DelayedType', {
                        canImport: () => true,
                        onImported
                    }]
                ]),
                deferOnImportedToBatch: true
            });

            const filter = syncFactory.createImportFilter('peer1');
            expect(await filter('deferred-hash', 'DelayedType')).toBe(true);

            await new Promise((resolve) => setTimeout(resolve, 300));

            expect(onImported).not.toHaveBeenCalled();
            expect(loadAttempts).toBe(0);
        });

        it('runs onImported from a post-import batch hook', async () => {
            let loadAttempts = 0;
            const delayedObject = {ready: true};
            const onImported = vi.fn();
            const syncFactory = new SyncFilterFactory({
                getPeerTrustLevel: async () => 'trusted',
                loadObject: async () => {
                    loadAttempts += 1;
                    return delayedObject;
                },
                rules: new Map([
                    ['DelayedType', {
                        canImport: () => true,
                        onImported
                    }]
                ]),
                deferOnImportedToBatch: true
            });

            const runBatchHook = syncFactory.createImportBatchHook('peer1');
            await runBatchHook({
                startedAtMs: 10,
                completedAtMs: 20,
                imported: [
                    {
                        kind: 'object',
                        hash: 'batch-hash',
                        type: 'DelayedType'
                    }
                ]
            });

            expect(onImported).toHaveBeenCalledOnce();
            expect(loadAttempts).toBe(1);
        });

        it('continues batch processing after one onImported handler throws', async () => {
            const goodOnImported = vi.fn();
            const syncFactory = new SyncFilterFactory({
                getPeerTrustLevel: async () => 'trusted',
                loadObject: async () => ({ready: true}),
                rules: new Map([
                    ['BadType', {
                        canImport: () => true,
                        onImported: () => {
                            throw new Error('boom');
                        }
                    }],
                    ['GoodType', {
                        canImport: () => true,
                        onImported: goodOnImported
                    }]
                ]),
                deferOnImportedToBatch: true
            });

            const runBatchHook = syncFactory.createImportBatchHook('peer1');
            await expect(
                runBatchHook({
                    startedAtMs: 10,
                    completedAtMs: 20,
                    imported: [
                        {kind: 'object', hash: 'bad-hash', type: 'BadType'},
                        {kind: 'object', hash: 'good-hash', type: 'GoodType'}
                    ]
                })
            ).resolves.toBeUndefined();

            expect(goodOnImported).toHaveBeenCalledOnce();
        });
    });

    describe('demand types', () => {
        it('denies ChatMessage when no channels registered', async () => {
            const factory = createFactory({peerTrust: 'trusted'});
            const filter = factory.createImportFilter('peer1');
            expect(await filter('hash1', 'ChatMessage')).toBe(false);
        });

        it('denies ChatAttachment when no channels registered', async () => {
            const factory = createFactory({peerTrust: 'trusted'});
            const filter = factory.createImportFilter('peer1');
            expect(await filter('hash1', 'ChatAttachment')).toBe(false);
        });

        it('allows ChatMessage when channel demands none and peer is unknown', async () => {
            const objects = new Map<string, Record<string, unknown>>();
            objects.set('ch1', {demandsTrustLevel: 'none'});

            const factory = createFactory({peerTrust: 'unknown', objects});
            const filter = factory.createImportFilter('peer1');

            // Import ChannelInfo supply first
            await filter('ch1', 'ChannelInfo');
            await new Promise((resolve) => setTimeout(resolve, 10));

            // Content should pass
            expect(await filter('msg1', 'ChatMessage')).toBe(true);
        });

        it('denies ChatMessage when peer trust too low for channel', async () => {
            const objects = new Map<string, Record<string, unknown>>();
            objects.set('ch1', {demandsTrustLevel: 'medium'});

            const factory = createFactory({peerTrust: 'low', objects});
            const filter = factory.createImportFilter('peer1');

            // Import ChannelInfo supply
            await filter('ch1', 'ChannelInfo');
            await new Promise((resolve) => setTimeout(resolve, 10));

            // Content should fail — peer is 'low', channel demands 'medium' (→ 'trusted')
            expect(await filter('msg1', 'ChatMessage')).toBe(false);
        });

        it('allows when peer meets demand for at least one channel', async () => {
            const objects = new Map<string, Record<string, unknown>>();
            objects.set('ch-strict', {demandsTrustLevel: 'self'});
            objects.set('ch-open', {demandsTrustLevel: 'none'});

            const factory = createFactory({peerTrust: 'unknown', objects});
            const filter = factory.createImportFilter('peer1');

            // Import both channels
            await filter('ch-strict', 'ChannelInfo');
            await filter('ch-open', 'ChannelInfo');
            await new Promise((resolve) => setTimeout(resolve, 10));

            // Peer is 'unknown' but ch-open demands 'none' → passes
            expect(await filter('msg1', 'ChatMessage')).toBe(true);
        });
    });

    describe('unknown types', () => {
        it('denies unknown type (fail-safe)', async () => {
            const factory = createFactory({peerTrust: 'trusted'});
            const filter = factory.createImportFilter('peer1');
            expect(await filter('hash1', 'UnknownType')).toBe(false);
        });
    });

    describe('trickle sync', () => {
        it('new ChannelInfo supply unblocks subsequent content demands', async () => {
            const objects = new Map<string, Record<string, unknown>>();
            objects.set('ch1', {demandsTrustLevel: 'low'});

            const factory = createFactory({peerTrust: 'low', objects});
            const filter = factory.createImportFilter('peer1');

            // Initially no channels — content denied
            expect(await filter('msg1', 'ChatMessage')).toBe(false);

            // ChannelInfo trickles in
            await filter('ch1', 'ChannelInfo');
            await new Promise((resolve) => setTimeout(resolve, 10));

            // Now content passes
            expect(await filter('msg2', 'ChatMessage')).toBe(true);
        });
    });

    describe('lazy trust resolution', () => {
        it('resolves peer trust level only once', async () => {
            const getTrustLevel = vi.fn().mockResolvedValue('trusted' as TrustLevel);
            const syncFactory = new SyncFilterFactory({
                getPeerTrustLevel: getTrustLevel
            });
            const filter = syncFactory.createImportFilter('peer1');

            await filter('h1', 'Person');
            await filter('h2', 'Keys');
            await filter('h3', 'Instance');

            expect(getTrustLevel).toHaveBeenCalledTimes(1);
            expect(getTrustLevel).toHaveBeenCalledWith('peer1');
        });
    });

    describe('custom rules', () => {
        it('merges custom rules with defaults', async () => {
            const customRules = new Map([
                [
                    'CustomType',
                    {canImport: () => true}
                ]
            ]);

            const syncFactory = new SyncFilterFactory({
                getPeerTrustLevel: async () => 'unknown',
                rules: customRules
            });
            const filter = syncFactory.createImportFilter('peer1');

            // Custom type passes
            expect(await filter('h1', 'CustomType')).toBe(true);
            // Default supply type still passes
            expect(await filter('h2', 'Person')).toBe(true);
        });

        it('custom rules override defaults', async () => {
            const customRules = new Map([
                [
                    'Person',
                    {canImport: () => false}
                ]
            ]);

            const syncFactory = new SyncFilterFactory({
                getPeerTrustLevel: async () => 'trusted',
                rules: customRules
            });
            const filter = syncFactory.createImportFilter('peer1');

            // Person is now denied by custom rule
            expect(await filter('h1', 'Person')).toBe(false);
        });
    });

    describe('createImportFilterFactory', () => {
        it('returns a factory function', async () => {
            const objects = new Map<string, Record<string, unknown>>();
            objects.set('ch1', {demandsTrustLevel: 'none'});

            const syncFactory = createFactory({peerTrust: 'unknown', objects});
            const filterFactory = syncFactory.createImportFilterFactory();

            const filter = filterFactory('peer1');
            expect(typeof filter).toBe('function');

            // Should work like a normal filter
            expect(await filter('ch1', 'ChannelInfo')).toBe(true);
        });

        it('creates independent filters per peer', async () => {
            const objects = new Map<string, Record<string, unknown>>();
            objects.set('ch1', {demandsTrustLevel: 'none'});

            const trustLevels: Record<string, TrustLevel> = {
                peer1: 'trusted',
                peer2: 'unknown'
            };

            const syncFactory = new SyncFilterFactory({
                getPeerTrustLevel: async (id) => trustLevels[id] ?? 'unknown',
                loadObject: async (hash) => objects.get(hash)
            });
            const filterFactory = syncFactory.createImportFilterFactory();

            const filter1 = filterFactory('peer1');
            const filter2 = filterFactory('peer2');

            // Set up channel on filter1 only
            await filter1('ch1', 'ChannelInfo');
            await new Promise((resolve) => setTimeout(resolve, 10));

            // filter1 should allow content, filter2 should deny (no channel context)
            expect(await filter1('msg1', 'ChatMessage')).toBe(true);
            expect(await filter2('msg1', 'ChatMessage')).toBe(false);
        });

        it('clears cached peer state when requested', async () => {
            let trustCalls = 0;
            const syncFactory = new SyncFilterFactory({
                getPeerTrustLevel: async () => {
                    trustCalls += 1;
                    return 'trusted';
                }
            });

            const filter = syncFactory.createImportFilter('peer1');
            expect(await filter('hash1', 'Person')).toBe(true);
            expect(trustCalls).toBe(1);

            expect(await filter('hash2', 'Keys')).toBe(true);
            expect(trustCalls).toBe(1);

            syncFactory.clearPeerState('peer1');

            const filterAfterClear = syncFactory.createImportFilter('peer1');
            expect(await filterAfterClear('hash3', 'Person')).toBe(true);
            expect(trustCalls).toBe(2);
        });
    });

    describe('ChannelInfo default demandsTrustLevel', () => {
        it('defaults to high when demandsTrustLevel not set', async () => {
            const objects = new Map<string, Record<string, unknown>>();
            // ChannelInfo without demandsTrustLevel → defaults to 'high' (requires 'trusted')
            objects.set('ch1', {$type$: 'ChannelInfo'});

            const factory = createFactory({peerTrust: 'low', objects});
            const filter = factory.createImportFilter('peer1');

            await filter('ch1', 'ChannelInfo');
            await new Promise((resolve) => setTimeout(resolve, 10));

            // Peer is 'low', default demand is 'high' (→ requires 'trusted') → denied
            expect(await filter('msg1', 'ChatMessage')).toBe(false);
        });

        it('trusted peer passes default demand', async () => {
            const objects = new Map<string, Record<string, unknown>>();
            objects.set('ch1', {$type$: 'ChannelInfo'});

            const factory = createFactory({peerTrust: 'trusted', objects});
            const filter = factory.createImportFilter('peer1');

            await filter('ch1', 'ChannelInfo');
            await new Promise((resolve) => setTimeout(resolve, 10));

            expect(await filter('msg1', 'ChatMessage')).toBe(true);
        });
    });
});
