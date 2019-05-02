#!/usr/bin/env node
'use strict';

/**
 * node.js server app through which ONE app communication is forwarded between clients that
 * usually are not directly accessible
 * @module
 */

/* eslint-disable no-console */

import {Server as WebSocketServer, default as WebSocket} from 'ws';

import {Undefined, Void} from '../core-types';
import {MsgResponseObject} from '../websocket-promisifier';
import {isNumber, isObject, isString} from '../util/type-checks';

/**
 * @private
 * @typedef {Object} RegistrationRequestMsg
 * @property {0} channel - Always 0
 * @property {number} requestId
 * @property {0} type - Always 0
 * @property {Array<string>} args
 */
interface RegistrationRequestMsg {
    channel: 0;
    requestId: number;
    type: 0;
    args: [string];
}

/**
 * A shortcut for JSON.stringify with a type overlay that replaces and restricts the built-in
 * type for JSON.stringify. This lets us enforce the types of values allowed to be stringified
 * for Websocket transmission.
 * @private
 * @type {Function}
 */
const stringifyResponseMsg: (msg: MsgResponseObject) => string = JSON.stringify;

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
function log (...args: Array<unknown>): void {
    if (!suppressLogs) {
        console.log(...args);
    }
}

/**
 * @private
 * @param {*} thing
 * @returns {RegistrationRequestMsg}
 * @throws {TypeError} Throws an error if the given thing is not an object of type
 * RegistrationRequestMsg
 */
function ensureRegistrationMsg (thing: unknown): RegistrationRequestMsg {
    if (!isObject(thing)) {
        throw new TypeError('Received data is not an object');
    }

    if (thing.channel !== 0) {
        throw new TypeError('Expected channel to be 0');
    }

    if (!isNumber(thing.requestId)) {
        throw new TypeError('Expected requestId to be a number');
    }

    if (thing.type !== 0) {
        throw new TypeError('Expected type to be 0 (registration request)');
    }

    if (!Array.isArray(thing.args) || thing.args.length !== 1 || !isString(thing.args[0])) {
        throw new TypeError('Expected args to be a one-string array with the group name');
    }

    return thing as RegistrationRequestMsg;
}

/**
 * @private
 * @param {WebSocket} ws
 * @param {*} msg
 * @returns {undefined|string} Returns the group name or undefined
 */
function registerNewClient (ws: WebSocket, msg: unknown): Void<string> {
    // NOTE: CLOSE CODES 4001, 4002
    // These magic numbers are used in ONE's websocket-promisifier module. No import() of the enum
    // used there because the comm.server may not have the ONE source code always available.

    if (!isString(msg)) {
        log('Invalid message (expected a JSON string): ' + JSON.stringify(msg));
        return ws.close(4001, 'Invalid message (expected a JSON string)');
    }

    let msgObj: RegistrationRequestMsg;

    try {
        msgObj = ensureRegistrationMsg(JSON.parse(msg));
    } catch (err) {
        log('Closing connection because of invalid JSON: ' + err.message);

        // JSON.parse throws SyntaxError, ensureRegistrationMsg throws TypeError, so we expect
        // TypeErrors to come from our own type check function and use its message strings
        if (err.name === 'TypeError') {
            return ws.close(4001, err.message);
        }

        return ws.close(4001, 'Invalid JSON');
    }

    // Saved in a const for static type analysis to accept that it is immutable
    const [groupName] = msgObj.args;

    const currentMembers: Undefined<Set<WebSocket>> = Groups.get(groupName);

    if (currentMembers === undefined) {
        Groups.set(groupName, new Set([ws]));
        // Still waiting for the 2nd group member
        return groupName;
    }

    if (currentMembers.size === 2) {
        // TODO long term security fixes
        //  - Authenticate new clients through the group owner (the 1st client)
        //  - Group opening client can set size restriction in its group-creating message
        log('Group full: ' + currentMembers.size);
        return ws.close(4001, 'Group is already full');
    }

    currentMembers.add(ws);

    // For ONE WebsocketPromisifierAPI that wraps websocket request/response type of
    // websocket traffic in promises:
    // Send a message back - to the group! - when the second client connects. Setting the
    // responseId to the requestId causes the promise opened by the request to resolve.
    broadcastMessageToGroup(
        groupName,
        stringifyResponseMsg({
            channel: 0,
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
 * @param {WebSocket} [msgOriginWs] - The WebSocket connection through which we received the
 * message, or undefined if we ourselves are the sender
 * @returns {undefined}
 */
function broadcastMessageToGroup (
    groupName: string,
    message: string | ArrayBuffer,
    msgOriginWs?: WebSocket
): void {
    const allMemberWs: Undefined<Set<WebSocket>> = Groups.get(groupName);

    if (!allMemberWs) {
        throw new Error(`No member Set object for group ${groupName}`);
    }

    for (const memberWs of allMemberWs.values()) {
        // Don't send the message to the client that sent it in the first place - unless
        // "excludeWs" is false, in which case the broadcast goes to all group members.
        if (memberWs !== msgOriginWs && memberWs.readyState === memberWs.OPEN) {
            memberWs.send(message);
        }
    }
}

let wss: Undefined<WebSocket.Server> = undefined;
let suppressLogs = false;

/**
 * @private
 * @param {WebSocket} ws
 * @returns {undefined}
 */
function onConnection (ws: WebSocket): void {
    log('A client connected.');

    // This variable is also used as "isConnected?" flag
    let groupName: Void<string>;

    let isAlive = true;

    const interval = setInterval(() => {
        if (isAlive) {
            isAlive = false;
            return ws.ping();
        }

        log(`Terminate a client in grou ${groupName}.`);

        ws.terminate();
    }, 30000);

    ws.on('pong', (): void => {
        isAlive = true;
    });

    ws.onclose = () => {
        log(`Client in group "${groupName}" disconnected.`);

        clearInterval(interval);

        if (typeof groupName === 'string') {
            const currentMembers: Undefined<Set<WebSocket>> = Groups.get(groupName);

            if (!currentMembers) {
                throw new Error(`No member Set object for group ${groupName}`);
            }

            currentMembers.delete(ws);

            // PARTNER_DISCONNECT, see src/websocket-promisifier.js
            currentMembers.forEach((websocket: WebSocket) => websocket.close(4011));

            if (currentMembers.size === 0) {
                Groups.delete(groupName);
            }
        }
    };

    ws.onmessage = (ev: {data: WebSocket.Data; type: string; target: WebSocket}) => {
        const message = ev.data as any;

        // log(message);

        if (typeof groupName === 'string') {
            broadcastMessageToGroup(groupName, message, ws);
        } else {
            groupName = registerNewClient(ws, message);
        }
    };

    ws.onerror = (ev: {error: any; message: string; type: string; target: WebSocket}): void => {
        console.error('Client error:', ev);
        // Magic number used in ONE's websocket-promisifier module. No import() of the enum used
        // there because the comm.server may not have the ONE source code always available.
        ws.close(4000);
    };
}

/**
 * Start the communication server
 * @static
 * @param {Object} [options]
 * @param {string} options.host
 * @param {number} options.port
 * @param {boolean} [options.silent= false]
 * @returns {undefined}
 */
export function start ({
    host = 'localhost',
    port = 8000,
    silent = false
}: {
    host?: string;
    port?: number;
    silent?: boolean;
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
