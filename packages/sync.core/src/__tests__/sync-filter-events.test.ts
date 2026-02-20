import {describe, it, expect, vi} from 'vitest';
import {SyncFilterFactory} from '../services/SyncFilterFactory.js';
import {SyncEventBus} from '../services/SyncEventBus.js';
import type {TrustLevel} from '@refinio/trust.core/types/trust-types.js';
import type {SyncEvent} from '../types/sync-events.js';

function createFactory(opts: {
    peerTrust?: TrustLevel;
    objects?: Map<string, Record<string, unknown>>;
    eventBus?: SyncEventBus;
}) {
    const objectStore = opts.objects ?? new Map();
    return new SyncFilterFactory({
        getPeerTrustLevel: async () => opts.peerTrust ?? 'trusted',
        loadObject: async (hash) => objectStore.get(hash),
        eventBus: opts.eventBus
    });
}

describe('SyncFilterFactory event emission', () => {
    it('passes eventBus to SyncContext', async () => {
        const bus = new SyncEventBus();
        const channelObj: Record<string, unknown> = {
            demandsTrustLevel: 'low',
            discriminator: 'disc-1'
        };
        const objects = new Map([['ch-hash', channelObj]]);
        const factory = createFactory({peerTrust: 'trusted', objects, eventBus: bus});
        const filter = factory.createImportFilter('peer1');

        // Allow ChannelInfo — supply registers context
        await filter('ch-hash', 'ChannelInfo');
        // Wait for async onImported
        await new Promise(r => setTimeout(r, 200));

        // Now ChatMessage should be allowed — and context has the channel
        const allowed = await filter('msg-hash', 'ChatMessage');
        expect(allowed).toBe(true);
    });

    it('emits message event when ChatMessage is imported with eventBus', async () => {
        const bus = new SyncEventBus();
        const handler = vi.fn();
        bus.on('message', handler);

        const channelObj: Record<string, unknown> = {
            demandsTrustLevel: 'low',
            discriminator: 'disc-1'
        };
        const msgObj: Record<string, unknown> = {
            $type$: 'ChatMessage',
            text: 'hello from peer',
            sender: 'sender-hash'
        };
        const objects = new Map([
            ['ch-hash', channelObj],
            ['msg-hash', msgObj]
        ]);

        const factory = createFactory({peerTrust: 'trusted', objects, eventBus: bus});
        const filter = factory.createImportFilter('peer1');

        // Register channel context
        await filter('ch-hash', 'ChannelInfo');
        await new Promise(r => setTimeout(r, 200));

        // Import message — should emit event
        await filter('msg-hash', 'ChatMessage');
        await new Promise(r => setTimeout(r, 200));

        expect(handler).toHaveBeenCalledOnce();
        expect(handler.mock.calls[0][0]).toMatchObject({
            type: 'message',
            messageHash: 'msg-hash',
            sender: 'sender-hash',
            text: 'hello from peer'
        });
    });

    it('does not emit when no eventBus configured', async () => {
        // No eventBus — should work without errors
        const channelObj: Record<string, unknown> = {
            demandsTrustLevel: 'low'
        };
        const objects = new Map([['ch-hash', channelObj]]);
        const factory = createFactory({peerTrust: 'trusted', objects});
        const filter = factory.createImportFilter('peer1');

        await filter('ch-hash', 'ChannelInfo');
        await new Promise(r => setTimeout(r, 200));
        const allowed = await filter('msg-hash', 'ChatMessage');
        expect(allowed).toBe(true);
    });
});
