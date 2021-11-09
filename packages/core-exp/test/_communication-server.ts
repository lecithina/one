#!/usr/bin/env node
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2020
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * node.js server app through which ONE app communication is forwarded between clients that
 * usually are not directly accessible
 *
 * ## Usage:
 *
 * ```
 *   node ./test/_communication-server.js [-h for help]
 * ```
 *
 * or just
 *
 * ```
 *   ./test/_communication-server.js [-h for help]
 * ```
 * @module
 */

/* eslint-disable no-console */

import {parse} from 'url';
import type {default as WebSocket} from 'ws';
import {Server as WebSocketServer} from 'ws';

import type {MsgResponseObject} from '../lib/websocket-promisifier';
import {CLOSE_CODES} from '../lib/websocket-promisifier';
import {isInteger, isObject, isString} from '../lib/util/type-checks-basic';

/**
 * @private
 * @typedef {object} RegistrationRequestMsg
 * @property {0} channel - Always 0
 * @property {number} requestId
 * @property {0} type - Always 0
 * @property {object[]} args
 */
interface RegistrationRequestMsg {
    channel: 0;
    requestId: number;
    type: 0;
    args: [
        {
            connectionPartnerKey: string;
            publicKey: string;
        }
    ];
}

/**
 * A shortcut for JSON.stringify with a type overlay that replaces and restricts the built-in
 * type for JSON.stringify. This lets us enforce the types of values allowed to be stringified
 * for Websocket transmission.
 * @private
 * @static
 * @param {MsgResponseObject} msg
 * @returns {Function}
 */
function stringifyResponseMsg(msg: MsgResponseObject): string {
    return JSON.stringify(msg);
}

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
function log(...args: unknown[]): void {
    if (!suppressLogs) {
        console.log(...args);
    }
}

/**
 * TODO Use createError() so that such errors can be caught by the error reporting infrastructure
 * @private
 * @param {string} msg
 * @returns {Error}
 */
function createRegistrationError(msg: string): Error {
    const err = new Error(msg);
    err.name = 'RegistrationError';
    return err;
}

/**
 * @private
 * @param {*} thing
 * @returns {RegistrationRequestMsg}
 * @throws {Error} Throws an error if the given thing is not an object of type
 * RegistrationRequestMsg
 */
function ensureRegistrationMsg(thing: unknown): RegistrationRequestMsg {
    if (!isObject(thing)) {
        throw createRegistrationError('Received data is not an object');
    }

    if (thing.channel !== 0) {
        throw createRegistrationError('Expected channel to be 0');
    }

    if (!isInteger(thing.requestId)) {
        throw createRegistrationError('Expected requestId to be a number');
    }

    if (thing.type !== 0) {
        throw createRegistrationError('Expected type to be 0 (registration request)');
    }

    if (
        !Array.isArray(thing.args) ||
        thing.args.length !== 1 ||
        // Comm.server group name
        !isObject(thing.args[0]) ||
        // Optional public encryption key for this connection, base 64 encoded
        (thing.args[1] !== undefined &&
            (!isString(thing.args[1]) || !/^[A-Za-z0-9+/]{43}=$/.test(thing.args[1])))
    ) {
        throw createRegistrationError('Expected args to be a one-string array with the group name');
    }

    return thing as unknown as RegistrationRequestMsg;
}

/**
 * @private
 * @param {WebSocket} ws
 * @param {*} msg
 * @returns {undefined|string} Returns the group name or undefined
 */
function registerNewClient(ws: WebSocket, msg: unknown): void | string {
    if (!isString(msg)) {
        log('Invalid message (expected a JSON string): ' + JSON.stringify(msg));
        return ws.close(
            CLOSE_CODES.COMM_SERVER_REGISTRATION_FAILED,
            'Invalid message (expected a JSON string)'
        );
    }

    let msgObj: RegistrationRequestMsg;

    try {
        msgObj = ensureRegistrationMsg(JSON.parse(msg));
    } catch (err) {
        log(`Closing connection because of invalid JSON: ${err.message}`);

        if (err.name === 'RegistrationError') {
            return ws.close(CLOSE_CODES.COMM_SERVER_REGISTRATION_FAILED, err.message);
        }

        if (err.name === 'SyntaxError') {
            return ws.close(CLOSE_CODES.COMM_SERVER_REGISTRATION_FAILED, 'Invalid JSON');
        }

        return ws.close(CLOSE_CODES.COMM_SERVER_REGISTRATION_FAILED, 'Registration failed');
    }

    // Saved in a const for static type analysis to accept that it is immutable
    const [{connectionPartnerKey, publicKey}] = msgObj.args;
    const groupName = [connectionPartnerKey, publicKey].sort().toString();

    const currentMembers: undefined | Set<WebSocket> = Groups.get(groupName);

    if (currentMembers === undefined) {
        Groups.set(groupName, new Set([ws]));
        // Still waiting for the 2nd group member
        return groupName;
    }

    if (currentMembers.size === 2) {
        // TODO long term security fixes
        //  - Authenticate new clients through the group owner (the 1st client)
        //  - Group opening client can set size restriction in its group-creating message
        log(`Group full: ${currentMembers.size}`);
        return ws.close(
            CLOSE_CODES.COMM_SERVER_REGISTRATION_FAILED,
            // https://developer.mozilla.org/en-US/docs/Web/API/WebSocket/close
            // A human-readable string explaining why the connection is closing. This string
            // must be no longer than 123 bytes of UTF-8 text (not characters).
            'Group full (2 members)'
        );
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
function broadcastMessageToGroup(
    groupName: string,
    message: string | ArrayBuffer,
    msgOriginWs?: WebSocket
): void {
    const allMemberWs: undefined | Set<WebSocket> = Groups.get(groupName);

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

/**
 * @private
 * @param {WebSocket.Data} message
 * @returns {boolean}
 * Returns true if the incoming message contains the property command
 */
function isCommandMessage(message: WebSocket.Data): boolean {
    if (isString(message)) {
        const objMessage = JSON.parse(message);
        // TODO no "!!"
        //   Be specific.
        //   Say what you check: hasOwnProperty()? Or isString() or isInteger()?
        return !!objMessage.command;
    }

    return false;
}

/**
 * @private
 * @param {WebSocket.Data} message
 * @returns {boolean}
 * Returns true if the incoming message contains the property payload
 */
function isResponseMessage(message: WebSocket.Data): boolean {
    if (isString(message)) {
        const objMessage = JSON.parse(message);
        // TODO no "!!"
        //   Be specific.
        //   Say what you check: hasOwnProperty()? Or isString() or isInteger()?
        return !!objMessage.payload;
    }

    return false;
}

let wss: undefined | WebSocket.Server = undefined;
let suppressLogs = false;
let server: WebSocket;
let client: WebSocket;

/**
 * @private
 * @param {WebSocket} ws
 * @returns {undefined}
 */
function onConnection(ws: WebSocket): void {
    log('A client connected.');

    // This variable is also used as "isConnected?" flag
    let groupName: void | string;

    let isAlive = true;

    const interval = setInterval(() => {
        if (isAlive) {
            isAlive = false;
            return ws.ping();
        }

        log(`Terminate a client in group ${groupName}.`);

        ws.terminate();
    }, 30000);

    ws.on('pong', (): void => {
        isAlive = true;
    });

    ws.onclose = () => {
        log(`Client in group "${isString(groupName) ? groupName : '[no group]'}" disconnected.`);

        clearInterval(interval);

        if (isString(groupName)) {
            const currentMembers: undefined | Set<WebSocket> = Groups.get(groupName);

            if (!currentMembers) {
                throw new Error(`No member Set object for group ${groupName}`);
            }

            currentMembers.delete(ws);

            // PARTNER_DISCONNECT, see src/websocket-promisifier.js
            currentMembers.forEach((websocket: WebSocket) =>
                websocket.close(CLOSE_CODES.PARTNER_DISCONNECT)
            );

            if (currentMembers.size === 0) {
                Groups.delete(groupName);
            }
        }
    };

    ws.onmessage = (ev: {data: WebSocket.Data; type: string; target: WebSocket}) => {
        const message = ev.data as any;

        log(message);

        if (message === 'server') {
            server = ws;
        } else if (isResponseMessage(message)) {
            client.send(message);
        } else if (isCommandMessage(message)) {
            client = ws;
            server.send(message);
        } else if (isString(groupName)) {
            broadcastMessageToGroup(groupName, message, ws);
        } else {
            groupName = registerNewClient(ws, message);
        }
    };

    ws.onerror = (ev: {error: any; message: string; type: string; target: WebSocket}): void => {
        console.error('Client error:', ev);
        ws.close(CLOSE_CODES.COMM_SERVER_ABNORMAL);
    };
}

/**
 * Start the communication server
 * @static
 * @param {object} [options]
 * @param {string} options.host
 * @param {number} options.port
 * @param {boolean} [options.silent= false]
 * @returns {undefined}
 */
export function start({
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
export function stop(): void {
    if (wss !== undefined) {
        log('Closed WebSocket server');
        wss.close();
        wss = undefined;
    }
}

const defaultServerUrl = 'ws://localhost:8000';

function printUsage(): void {
    console.log(`
Usage: node test/_communication-server.js  

Options:

  h | help | -h | --help    Show this usage text.    
  -url [URL]             Communication server url,   Default: ${defaultServerUrl}
  -verbose               Prints console messages, Default: false
    `);
}

if (require.main === module) {
    if (
        process.argv.includes('h') ||
        process.argv.includes('-h') ||
        process.argv.includes('help') ||
        process.argv.includes('--help')
    ) {
        printUsage();
        process.exit(0);
    }

    let commServerUrl;

    if (process.argv.includes('-url')) {
        commServerUrl = process.argv[process.argv.findIndex(arg => arg.startsWith('-url')) + 1];
    } else {
        commServerUrl = defaultServerUrl;
    }

    const silent = !process.argv.includes('-verbose');

    const urlObj = parse(commServerUrl);
    const {hostname, port} = urlObj;

    if (hostname && port) {
        start({host: hostname, port: parseInt(port, 10), silent});
    }
}
