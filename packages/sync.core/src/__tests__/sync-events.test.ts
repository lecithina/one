import {describe, it, expect} from 'vitest';
import type {SyncEvent, MessageEvent, TopicEvent, ContactEvent, SyncLifecycleEvent} from '../types/sync-events.js';

describe('SyncEvent types', () => {
    it('creates a message event', () => {
        const event: MessageEvent = {
            type: 'message',
            topicId: 'topic-hash',
            sender: 'person-hash',
            text: 'Hello',
            messageHash: 'msg-hash'
        };
        expect(event.type).toBe('message');
    });

    it('creates a topic event', () => {
        const event: TopicEvent = {
            type: 'topic',
            topicId: 'topic-hash',
            action: 'created',
            name: 'General'
        };
        expect(event.type).toBe('topic');
        expect(event.action).toBe('created');
    });

    it('creates a contact event', () => {
        const event: ContactEvent = {
            type: 'contact',
            personId: 'person-hash',
            action: 'discovered',
            name: 'Alice'
        };
        expect(event.type).toBe('contact');
    });

    it('creates a sync lifecycle event', () => {
        const event: SyncLifecycleEvent = {
            type: 'sync',
            peerId: 'peer-hash',
            action: 'connected'
        };
        expect(event.type).toBe('sync');
    });

    it('discriminates union by type field', () => {
        const event: SyncEvent = {
            type: 'message',
            topicId: 't',
            sender: 's',
            text: 'hi',
            messageHash: 'h'
        };
        if (event.type === 'message') {
            // TypeScript narrows to MessageEvent
            expect(event.topicId).toBe('t');
        }
    });
});
