import ConnectionPlugin from '../ConnectionPlugin.js';

/**
 * NetworkPlugin - Diagnostic plugin for network transport issues
 * 
 * Phase 1: Understand why edda → lama connections are stuck
 * - Track communication_request messages
 * - Monitor pairing flow
 * - Identify where the connection establishment breaks
 * 
 * Future: Support both CommServer (legacy) and QuicVC (future)
 */
export default class NetworkPlugin extends ConnectionPlugin {
    private connectionId: string;
    private messageCount = 0;
    private startTime = Date.now();

    constructor() {
        super('network');
        this.connectionId = `conn-${Math.random().toString(36).substr(2, 9)}`;
        console.log(`[NetworkPlugin] 🚀 NetworkPlugin constructor called - ID: ${this.connectionId}`);
    }

    attachedToConnection(eventCreationFunctions: any, id: number): void {
        super.attachedToConnection(eventCreationFunctions, id);
        console.log(`[NetworkPlugin] 🔌 Attached to connection ${this.connectionId} (internal id: ${id})`);
    }

    transformIncomingEvent(event: any): any {
        if (event.type === 'message') {
            this.diagnoseIncomingMessage(event.data);
        } else if (event.type === 'opened') {
            console.log(`[NetworkPlugin] 🟢 Connection ${this.connectionId} opened`);
        } else if (event.type === 'closed') {
            console.log(`[NetworkPlugin] 🔴 Connection ${this.connectionId} closed:`, event.reason);
        }
        return event;
    }

    transformOutgoingEvent(event: any): any {
        if (event.type === 'message') {
            this.diagnoseOutgoingMessage(event.data);
        } else if (event.type === 'close') {
            console.log(`[NetworkPlugin] 📤 Closing connection ${this.connectionId}:`, event.reason);
        }
        return event;
    }

    private diagnoseIncomingMessage(data: any): void {
        this.messageCount++;
        const elapsed = Date.now() - this.startTime;
        
        try {
            // Try to parse as JSON for protocol messages
            const message = JSON.parse(data);
            
            if (message.type === 'communication_request') {
                console.log(`[NetworkPlugin] 📨 RECV communication_request [${this.connectionId}] #${this.messageCount} (+${elapsed}ms):`, {
                    from: message.from,
                    to: message.to,
                    requestId: message.requestId,
                    fullMessage: message
                });
            } else if (message.type === 'pairing') {
                console.log(`[NetworkPlugin] 🤝 RECV pairing message [${this.connectionId}] #${this.messageCount}:`, message);
            } else if (message.type === 'chum') {
                console.log(`[NetworkPlugin] 🔄 RECV chum message [${this.connectionId}] #${this.messageCount}:`, message);
            } else if (message.type === 'response' || message.type === 'data') {
                console.log(`[NetworkPlugin] 📥 RECV ${message.type} [${this.connectionId}] #${this.messageCount}:`, {
                    responseId: message.responseId,
                    serviceId: message.serviceId,
                    type: message.type
                });
            } else {
                console.log(`[NetworkPlugin] 📥 RECV unknown JSON [${this.connectionId}] #${this.messageCount}:`, message);
            }
        } catch (e) {
            // Not JSON - could be binary data
            if (data instanceof ArrayBuffer || data instanceof Uint8Array) {
                const size = data instanceof ArrayBuffer ? data.byteLength : data.length;
                console.log(`[NetworkPlugin] 📥 RECV binary [${this.connectionId}] #${this.messageCount}: ${size} bytes`);
            } else {
                console.log(`[NetworkPlugin] 📥 RECV text [${this.connectionId}] #${this.messageCount}: "${data.substring(0, 100)}${data.length > 100 ? '...' : ''}"`);
            }
        }
    }

    private diagnoseOutgoingMessage(data: any): void {
        this.messageCount++;
        const elapsed = Date.now() - this.startTime;
        
        try {
            const message = JSON.parse(data);
            
            if (message.type === 'request') {
                console.log(`[NetworkPlugin] 📤 SEND request [${this.connectionId}] #${this.messageCount} (+${elapsed}ms):`, {
                    requestId: message.requestId,
                    serviceId: message.serviceId,
                    method: message.args?.[0], // Often the method name is first arg
                });
            } else if (message.type === 'response' || message.type === 'data') {
                console.log(`[NetworkPlugin] 📤 SEND ${message.type} [${this.connectionId}] #${this.messageCount}:`, {
                    responseId: message.responseId,
                    type: message.type
                });
            } else {
                console.log(`[NetworkPlugin] 📤 SEND JSON [${this.connectionId}] #${this.messageCount}:`, message);
            }
        } catch (e) {
            if (data instanceof ArrayBuffer || data instanceof Uint8Array) {
                const size = data instanceof ArrayBuffer ? data.byteLength : data.length;
                console.log(`[NetworkPlugin] 📤 SEND binary [${this.connectionId}] #${this.messageCount}: ${size} bytes`);
            } else {
                console.log(`[NetworkPlugin] 📤 SEND text [${this.connectionId}] #${this.messageCount}: "${data.substring(0, 100)}${data.length > 100 ? '...' : ''}"`);
            }
        }
    }
} 