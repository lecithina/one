export interface MessageEvent {
    type: 'message';
    topicId: string;
    sender: string;
    text: string;
    messageHash: string;
}

export interface TopicEvent {
    type: 'topic';
    topicId: string;
    action: 'created' | 'updated';
    name?: string;
    participants?: string[];
}

export interface ContactEvent {
    type: 'contact';
    personId: string;
    action: 'discovered' | 'updated';
    name?: string;
}

export interface SyncLifecycleEvent {
    type: 'sync';
    peerId: string;
    action: 'connected' | 'synced' | 'disconnected';
}

export interface CredentialEvent {
    type: 'credential';
    personId: string;
    displayName?: string;
    vcHash?: string;
    deviceKeys?: string[];
    devices: Array<{ publicEncryptionKey: string; instanceId?: string }>;
}

export type SyncEvent = MessageEvent | TopicEvent | ContactEvent | SyncLifecycleEvent | CredentialEvent;

export type SyncEventType = SyncEvent['type'];

export type SyncEventHandler<T extends SyncEvent = SyncEvent> = (event: T) => void;

export type Unsubscribe = () => void;
