import type {SyncEvent, SyncEventType, SyncEventHandler, Unsubscribe} from '../types/sync-events.js';

export class SyncEventBus {
    private handlers = new Map<SyncEventType, Set<SyncEventHandler>>();

    on(type: SyncEventType, handler: SyncEventHandler): Unsubscribe {
        let set = this.handlers.get(type);
        if (!set) {
            set = new Set();
            this.handlers.set(type, set);
        }
        set.add(handler);
        return () => set!.delete(handler);
    }

    emit(event: SyncEvent): void {
        const set = this.handlers.get(event.type);
        if (!set) return;
        for (const handler of set) {
            try {
                handler(event);
            } catch (err) {
                console.error(`[SyncEventBus] Handler error for ${event.type}:`, err);
            }
        }
    }
}
