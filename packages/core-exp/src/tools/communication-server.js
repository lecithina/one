#!/usr/bin/env node
// @flow
'use strict';

/**
 * node.js server app through which ONE app communication is forwarded between clients that
 * usually are not directly accessible
 * @module
 */

/* eslint-disable no-console */

import type {Void} from '../util/type-checks.js';
import type {MsgRequestObject} from '../websocket-promisifier.js';

import {Server as WebSocketServer} from 'ws';

/**
 * Keys are the names of the communication groups and values are their respective members'
 * WebSocket objects.
 * @private
 * @type {Map<string, Set<WebSocket>>}
 */
const Groups: Map<string, Set<WebSocket>> = new Map();

/**
 * @private
 * @param {...*} args
 * @returns {undefined}
 */
function log (...args: Array<mixed>): void {
    if (!suppressLogs) {
        console.log(...args);
    }
}

/**
 * @private
 * @param {WebSocket} ws
 * @param {*} msg
 * @returns {undefined|string} Returns the group name or undefined
 */
function registerNewClient (ws: WebSocket, msg: mixed): Void<string> {
    // NOTE: CLOSE CODES 4001, 4002
    // These magic numbers are used in ONE's websocket-promisifier module. No import() of the enum
    // used there because the comm.server may not have the ONE source code always available.

    if (typeof msg !== 'string') {
        return ws.close(4001, 'Invalid message');
    }

    let msgObj: MsgRequestObject;

    try {
        msgObj = JSON.parse(msg);
    } catch (err) {
        return ws.close(4001, 'Invalid JSON');
    }

    // By convention: type 0 is reserved for the initial registration request
    if (msgObj.type !== 0) {
        return ws.close(4001, 'Unexpected message type');
    }

    // Saved in a const for Flow's type analysis to accept that it is immutable
    const groupName: string = msgObj.args;

    if (typeof groupName !== 'string') {
        return ws.close(4001, 'Missing group name');
    }

    const currentMembers: Void<Set<WebSocket>> = Groups.get(groupName);

    if (currentMembers === undefined) {
        Groups.set(groupName, new Set([ws]));
        // Still waiting for the 2nd group member
        return groupName;
    }

    if (currentMembers.size === 2) {
        // TODO long term security fixes
        //  - Authenticate new clients through the group owner (the 1st client)
        //  - Group opening client can set size restriction in its group-creating message
        return ws.close(4001, 'Group is already full');
    }

    currentMembers.add(ws);

    // For ONE WebsocketPromisifierAPI that wraps websocket request/response type of
    // websocket traffic in promises:
    // Send a message back - to the group! - when the second client connects. Setting the
    // responseId to the requestId causes the promise opened by the request to resolve.
    broadcastMessageToGroup(
        groupName,
        JSON.stringify({
            responseId: msgObj.requestId,
            data: {
                groupSize: currentMembers.size
            }
        })
    );

    return groupName;
}

/**
 * @private
 * @param {string} groupName
 * @param {*} message
 * @param {WebSocket} [msgOriginWs] The WebSocket connection through which we received the
 * message, or undefined if we ourselves are the sender
 * @returns {undefined}
 */
function broadcastMessageToGroup (
    groupName: string,
    message: mixed,
    msgOriginWs?: WebSocket
): void {
    const allMemberWs: Void<Set<WebSocket>> = Groups.get(groupName);

    if (!allMemberWs) {
        throw new Error(`No member Set object for group ${groupName}`);
    }

    for (const memberWs: WebSocket of allMemberWs.values()) {
        // Don't send the message to the client that sent it in the first place - unless
        // "excludeWs" is false, in which case the broadcast goes to all group members.
        if (memberWs !== msgOriginWs && memberWs.readyState === memberWs.OPEN) {
            memberWs.send(message);
        }
    }
}

let wss = undefined;
let suppressLogs: boolean = true;

/**
 * @private
 * @param {WebSocket} ws
 * @returns {undefined}
 */
function onConnection (ws: WebSocket): void {
    log('A client connected.');

    // This variable is also used as "isConnected?" flag
    let groupName: Void<string>;

    ws.onclose = () => {
        if (typeof groupName === 'string') {
            log(`Client in group "${groupName}" disconnected.`);

            const currentMembers: Void<Set<WebSocket>> = Groups.get(groupName);

            if (!currentMembers) {
                throw new Error(`No member Set object for group ${groupName}`);
            }

            currentMembers.delete(ws);

            // PARTNER_DISCONNECT, see src/websocket-promisifier.js
            currentMembers.forEach((ws: WebSocket) => ws.close(4011));

            if (currentMembers.size === 0) {
                Groups.delete(groupName);
            }
        }
    };

    ws.onmessage = (ev: MessageEvent) => {
        const message: mixed = ev.data;

        // log(message);

        if (typeof groupName === 'string') {
            broadcastMessageToGroup(groupName, message, ws);
        } else {
            groupName = registerNewClient(ws, message);
        }
    };

    ws.onerror = (ev: Event): void => {
        console.error('Client error:', ev);
        // Magic number used in ONE's websocket-promisifier module. No import() of the enum used
        // there because the comm.server may not have the ONE source code always available.
        ws.close(4000);
    };
}

/**
 * Start the communication server
 * @static
 * @param {string} host
 * @param {number} port
 * @param {boolean} [silent= false]
 * @returns {undefined}
 */
export function start ({
    host = 'localhost',
    port = 8000,
    silent = false
}: {
    host: string,
    port: number,
    silent: boolean
} = {}): void {
    suppressLogs = silent;

    log(`Starting WebSocket server at ${host}:${port}`);

    wss = new WebSocketServer({host, port});

    wss.on('connection', onConnection);
}

/**
 * Stops the comm. server
 * @static
 * @returns {undefined}
 */
export function stop (): void {
    log('Closed WebSocket server');

    if (wss !== undefined) {
        wss.close();
        wss = undefined;
    }
}

if (require.main === module) {
    start();
}
