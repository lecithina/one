import ConnectionPlugin from '../ConnectionPlugin.js';
import type {ConnectionIncomingEvent, ConnectionOutgoingEvent, EventCreationFunctions} from '../ConnectionPlugin.js';

/**
 * NetworkPlugin - Minimal diagnostic plugin for network transport
 * 
 * This plugin provides basic connection lifecycle logging without interfering
 * with the CommServer protocol handling done by one.models internal logic.
 */
export default class NetworkPlugin extends ConnectionPlugin {
    private connectionId: string;
    private messageCount = 0;

    constructor() {
        super('network');
        this.connectionId = `conn-${Math.random().toString(36).substr(2, 9)}`;
        console.log(`[NetworkPlugin] 🚀 NetworkPlugin constructor called - ID: ${this.connectionId}`);
    }

    attachedToConnection(eventCreationFunctions: EventCreationFunctions, id: number): void {
        super.attachedToConnection(eventCreationFunctions, id);
        console.log(`[NetworkPlugin] 🔌 Attached to connection ${this.connectionId} (internal id: ${id})`);
    }

    transformIncomingEvent(event: ConnectionIncomingEvent): ConnectionIncomingEvent | null {
        if (event.type === 'opened') {
            console.log(`[NetworkPlugin] 🟢 Connection ${this.connectionId} opened`);
        } else if (event.type === 'closed') {
            console.log(`[NetworkPlugin] 🔴 Connection ${this.connectionId} closed:`, event.reason);
            console.log(`[NetworkPlugin] 🔍 Close event details:`, {
                reason: event.reason,
                origin: event.origin,
                connectionId: this.connectionId,
                stackTrace: new Error().stack
            });
        }
        // Let one.models handle all message processing without interference
        return event;
    }

    transformOutgoingEvent(event: ConnectionOutgoingEvent): ConnectionOutgoingEvent | null {
        if (event.type === 'close') {
            console.log(`[NetworkPlugin] 📤 Closing connection ${this.connectionId}:`, event.reason);
        }
        // Let one.models handle all message processing without interference
        return event;
    }
} 