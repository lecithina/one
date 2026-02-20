import {describe, it, expect, vi} from 'vitest';
import {SyncStoryListener} from '../services/SyncStoryListener.js';
import {SyncEventBus} from '../services/SyncEventBus.js';

describe('SyncStoryListener', () => {
    it('translates a chat message story into a message event', () => {
        const bus = new SyncEventBus();
        const handler = vi.fn();
        bus.on('message', handler);

        const listener = new SyncStoryListener(bus);
        listener.handleStory({
            planDomain: 'chat',
            planMethod: 'sendMessage',
            product: 'msg-hash-123',
            metadata: {
                topicId: 'topic-1',
                sender: 'person-1',
                text: 'Hello world'
            }
        });

        expect(handler).toHaveBeenCalledOnce();
        expect(handler.mock.calls[0][0]).toEqual({
            type: 'message',
            topicId: 'topic-1',
            sender: 'person-1',
            text: 'Hello world',
            messageHash: 'msg-hash-123'
        });
    });

    it('translates a topic creation story into a topic event', () => {
        const bus = new SyncEventBus();
        const handler = vi.fn();
        bus.on('topic', handler);

        const listener = new SyncStoryListener(bus);
        listener.handleStory({
            planDomain: 'chat',
            planMethod: 'createTopic',
            product: 'topic-hash-1',
            metadata: {
                topicId: 'topic-hash-1',
                name: 'General'
            }
        });

        expect(handler).toHaveBeenCalledOnce();
        expect(handler.mock.calls[0][0]).toMatchObject({
            type: 'topic',
            action: 'created',
            topicId: 'topic-hash-1',
            name: 'General'
        });
    });

    it('translates a contact story into a contact event', () => {
        const bus = new SyncEventBus();
        const handler = vi.fn();
        bus.on('contact', handler);

        const listener = new SyncStoryListener(bus);
        listener.handleStory({
            planDomain: 'identity',
            planMethod: 'addContact',
            product: 'person-hash-1',
            metadata: {
                personId: 'person-hash-1',
                name: 'Alice'
            }
        });

        expect(handler).toHaveBeenCalledOnce();
        expect(handler.mock.calls[0][0]).toMatchObject({
            type: 'contact',
            action: 'discovered',
            personId: 'person-hash-1'
        });
    });

    it('ignores stories with unknown plan domain', () => {
        const bus = new SyncEventBus();
        const handler = vi.fn();
        bus.on('message', handler);
        bus.on('topic', handler);
        bus.on('contact', handler);

        const listener = new SyncStoryListener(bus);
        listener.handleStory({
            planDomain: 'unknown-domain',
            planMethod: 'doThing',
            product: 'hash-1',
            metadata: {}
        });

        expect(handler).not.toHaveBeenCalled();
    });
});
