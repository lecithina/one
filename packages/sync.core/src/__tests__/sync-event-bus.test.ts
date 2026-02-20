import {describe, it, expect, vi} from 'vitest';
import {SyncEventBus} from '../services/SyncEventBus.js';
import type {SyncEvent, MessageEvent} from '../types/sync-events.js';

describe('SyncEventBus', () => {
    it('delivers events to matching handlers', () => {
        const bus = new SyncEventBus();
        const handler = vi.fn();

        bus.on('message', handler);
        bus.emit({
            type: 'message',
            topicId: 't1',
            sender: 's1',
            text: 'hello',
            messageHash: 'h1'
        });

        expect(handler).toHaveBeenCalledOnce();
        expect(handler.mock.calls[0][0].topicId).toBe('t1');
    });

    it('does not deliver events to non-matching handlers', () => {
        const bus = new SyncEventBus();
        const handler = vi.fn();

        bus.on('contact', handler);
        bus.emit({
            type: 'message',
            topicId: 't1',
            sender: 's1',
            text: 'hello',
            messageHash: 'h1'
        });

        expect(handler).not.toHaveBeenCalled();
    });

    it('supports multiple handlers for same event type', () => {
        const bus = new SyncEventBus();
        const h1 = vi.fn();
        const h2 = vi.fn();

        bus.on('message', h1);
        bus.on('message', h2);
        bus.emit({
            type: 'message',
            topicId: 't1',
            sender: 's1',
            text: 'hello',
            messageHash: 'h1'
        });

        expect(h1).toHaveBeenCalledOnce();
        expect(h2).toHaveBeenCalledOnce();
    });

    it('unsubscribes correctly', () => {
        const bus = new SyncEventBus();
        const handler = vi.fn();

        const unsub = bus.on('message', handler);
        unsub();
        bus.emit({
            type: 'message',
            topicId: 't1',
            sender: 's1',
            text: 'hello',
            messageHash: 'h1'
        });

        expect(handler).not.toHaveBeenCalled();
    });

    it('handles emit with no subscribers', () => {
        const bus = new SyncEventBus();
        // Should not throw
        bus.emit({
            type: 'message',
            topicId: 't1',
            sender: 's1',
            text: 'hello',
            messageHash: 'h1'
        });
    });

    it('handler errors do not prevent other handlers from running', () => {
        const bus = new SyncEventBus();
        const failing = vi.fn(() => { throw new Error('boom'); });
        const passing = vi.fn();

        bus.on('message', failing);
        bus.on('message', passing);
        bus.emit({
            type: 'message',
            topicId: 't1',
            sender: 's1',
            text: 'hello',
            messageHash: 'h1'
        });

        expect(failing).toHaveBeenCalledOnce();
        expect(passing).toHaveBeenCalledOnce();
    });
});
