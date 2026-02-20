import type {SyncEvent} from '../types/sync-events.js';
import type {SyncEventBus} from './SyncEventBus.js';

/** Minimal Story shape — avoids hard dependency on assembly.core */
export interface StoryInput {
    planDomain: string;
    planMethod: string;
    product: string;
    metadata: Record<string, string | undefined>;
}

export class SyncStoryListener {
    constructor(private bus: SyncEventBus) {}

    handleStory(story: StoryInput): void {
        const event = this.toEvent(story);
        if (event) this.bus.emit(event);
    }

    private toEvent(story: StoryInput): SyncEvent | null {
        const {planDomain, planMethod, product, metadata} = story;

        if (planDomain === 'chat' && planMethod === 'sendMessage') {
            return {
                type: 'message',
                topicId: metadata.topicId ?? '',
                sender: metadata.sender ?? '',
                text: metadata.text ?? '',
                messageHash: product
            };
        }

        if (planDomain === 'chat' && planMethod === 'createTopic') {
            return {
                type: 'topic',
                topicId: metadata.topicId ?? product,
                action: 'created',
                name: metadata.name
            };
        }

        if (planDomain === 'identity') {
            return {
                type: 'contact',
                personId: metadata.personId ?? product,
                action: planMethod === 'addContact' ? 'discovered' : 'updated',
                name: metadata.name
            };
        }

        return null;
    }
}
