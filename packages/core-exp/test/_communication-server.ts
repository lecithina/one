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

import {CLOSE_CODES} from '../lib/websocket-promisifier';
import {isObject, isString} from '../lib/util/type-checks-basic';

/**
 * @private
 * @typedef {object} RegistrationRequestMsg
 * @property {string} self - ID string for this side of the connection. The other side asks for
 * us as partner by using this string as "other".
 * @property {string} other - ID string of the desired communication partner. The other side
 * has to set this string as "self"
 */
interface RegistrationRequestMsg {
    self: string;
    other: string;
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

    if (!isString(thing.self)) {
        throw createRegistrationError('Expected "self" to be a string"');
    }

    if (!isString(thing.other)) {
        throw createRegistrationError('Expected "other" to be a string"');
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

    const groupName = [msgObj.other, msgObj.self].sort().toString();

    const currentMembers: undefined | Set<WebSocket> = Groups.get(groupName);

    if (currentMembers === undefined) {
        Groups.set(groupName, new Set([ws]));
        // Still waiting for the 2nd group member
        return groupName;
    }

    if (currentMembers.size === 2) {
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

    broadcastMessageToGroup(
        groupName,
        JSON.stringify({
            connected: true,
            groupSize: currentMembers.size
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

    log('Broadcast: ' + message);

    for (const memberWs of allMemberWs.values()) {
        // Don't send the message to the client that sent it in the first place - unless
        // "excludeWs" is false, in which case the broadcast goes to all group members.
        if (memberWs !== msgOriginWs && memberWs.readyState === memberWs.OPEN) {
            memberWs.send(message);
        }
    }
}

let wss: undefined | WebSocket.Server = undefined;
let suppressLogs = false;

/**
 * @private
 * @param {WebSocket} ws
 * @returns {undefined}
 */
function onConnection(ws: WebSocket): void {
    log('A client connected.');

    // This variable is also used as "isConnected?" (to another party) flag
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

        if (isString(groupName)) {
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
