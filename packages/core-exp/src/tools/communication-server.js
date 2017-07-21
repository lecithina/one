#!/usr/bin/env flow-node
// @flow
'use strict';

/* eslint-disable no-console */

const WebSocketServer = require('ws').Server;
const MESSAGE_TYPES = require('../chum-base-websocket.js').MESSAGE_TYPES;

/**
 * Keys are the names of the communication groups and values are their respective members'
 * WebSocket objects.
 * @type {Map.<string, Set.<WebSocket>>}
 */
const Groups: Map<string, Set<WebSocket>> = new Map();

/**
 * @private
 * @param {WebSocket} ws
 * @param {*} msg
 * @returns {?string} Returns the group name or undefined
 */
const registerNewClient = function (ws: WebSocket, msg: mixed): ?string {
    const sendErrorAndClose = (msg: string = 'Invalid request'): void => {
        ws.send(
            JSON.stringify({
                type: 'Error',
                msg
            })
        );

        ws.close();
    };

    if (typeof msg !== 'string') {
        return sendErrorAndClose();
    }

    let msgObj: Object;
    try {
        msgObj = JSON.parse(msg);
    } catch (err) {
        return sendErrorAndClose();
    }

    if (msgObj.type !== MESSAGE_TYPES.REGISTER) {
        return sendErrorAndClose();
    }

    const groupName: string = msgObj.data.chumName;

    if (typeof groupName !== 'string') {
        return sendErrorAndClose();
    }

    const currentMembers: ?Set<WebSocket> = Groups.get(groupName);

    if (currentMembers) {
        if (currentMembers.size === 2) {
            // TODO long term security fixes
            // - Authenticate new clients through the group owner (the 1st client)
            // - Group opening client can set size restriction in its group-creating message
            return sendErrorAndClose('Group is full');
        } else {
            currentMembers.add(ws);

            // For ONE WebsocketAbstractor that wraps websocket request/response type of
            // websocket traffic in promises:
            // Send a message back - to the group! - when the second client connects. Setting the
            // responseId to the requestId causes the promise opened by the request to resolve.
            broadcastMessageToGroup(ws, groupName, {
                responseId: msgObj.requestId,
                data: {
                    groupSize: currentMembers.size
                }
            }, false);
        }
    } else {
        Groups.set(groupName, new Set([ws]));
    }

    return groupName;
};

/**
 * @private
 * @param {WebSocket} ws
 * @param {string} groupName
 * @param {*} message
 * @param {boolean} [excludeWs=true] If true the "ws" websocket (first parameter) is excluded
 * from the broadcast. Purpose: Messages sent by the comm.server itself should go to all,
 * messages from a client to all other should exclude the sending client.
 * @returns {undefined}
 */
const broadcastMessageToGroup = function (
    ws: WebSocket,
    groupName: string,
    message: mixed,
    excludeWs: boolean = true
): void {
    const recipients: ?Set<WebSocket> = Groups.get(groupName);

    if (!recipients) {
        throw new Error(`No recipient Set object for group ${groupName}`);
    }

    // TODO THIS SHOULD BE REMOVED - instead see the TODO in new-client registration
    // At least the client sending this message should be in the group, but if there are no
    // others send a warning back to the sender.
    if (recipients.size <= 1) {
        return ws.send(
            JSON.stringify({
                type: 'Warn',
                msg: `Group "${groupName}" contains no communication partner(s)`
            })
        );
    }

    for (const memberWs: WebSocket of recipients.values()) {
        // Don't send the message to the client that sent it in the first place - unless
        // "excludeWs" is false, in which case the broadcast goes to all group members.
        if (memberWs !== ws || !excludeWs) {
            memberWs.send(message);
        }
    }
};

/**
 * Removes a recipient from a communication group sender.
 * @private
 * @param {WebSocket} memberWs
 * @param {string} groupName
 * @returns {undefined}
 */
const removeRecipient = (memberWs: WebSocket, groupName: string): void => {
    const allMemberWs: ?Set<WebSocket> = Groups.get(groupName);

    if (allMemberWs) {
        allMemberWs.delete(memberWs);
    }
};

console.log('Starting WebSocket server');

const wss = new WebSocketServer({host: 'localhost', port: 8000});

wss.on('connection', (ws: WebSocket): void => {
    console.log('A client connected.');

    // This variable is also used as "isConnected?" flag
    let groupName: ?string;

    ws.onclose = () => {
        if (groupName) {
            console.log(`Client in group "${groupName}" disconnected.`);
            removeRecipient(ws, groupName);
        }
    };

    ws.onmessage = (ev: MessageEvent) => {
        const message: mixed = ev.data;

        if (groupName) {
            broadcastMessageToGroup(ws, groupName, message);
        } else {
            groupName = registerNewClient(ws, message);
        }
    };

    ws.onerror = (ev: Event): void => {
        console.error('Client error:', ev);
        ws.close();
    };
});

// TODO Shut server down. This will probably be in an API object given to a caller.
// wss.close()
