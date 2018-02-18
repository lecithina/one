#!/usr/bin/env flow-node
// @flow
'use strict';

/* eslint-disable no-console */

const WebSocketServer = require('ws').Server;

/**
 * Keys are the names of the communication groups and values are their respective members'
 * WebSocket objects.
 * @private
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
    // NOTE: CLOSE CODES 4001, 4002
    // These magic numbers are used in ONE's websocket-promisifier module. No import() of the enum
    // used there because the comm.server may not have the ONE source code always available.

    if (typeof msg !== 'string') {
        return ws.close(4001, 'Invalid message');
    }

    let msgObj: Object;

    try {
        msgObj = JSON.parse(msg);
    } catch (err) {
        return ws.close(4001, 'Invalid JSON');
    }

    if (msgObj.type !== 'REGISTER') {
        return ws.close(4001, 'Unexpected message type');
    }

    // Saved in a const for Flow's type analysis to accept that it is immutable
    const groupName: string = msgObj.groupName;

    if (typeof groupName !== 'string') {
        return ws.close(4001, 'Missing group name');
    }

    const currentMembers: ?Set<WebSocket> = Groups.get(groupName);

    if (currentMembers) {
        if (currentMembers.size === 2) {
            // TODO long term security fixes
            // - Authenticate new clients through the group owner (the 1st client)
            // - Group opening client can set size restriction in its group-creating message
            return ws.close(4001, 'Group is already full');
        } else {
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
        }
    } else {
        Groups.set(groupName, new Set([ws]));
    }

    return groupName;
};

/**
 * @private
 * @param {string} groupName
 * @param {*} message
 * @param {WebSocket} [msgOriginWs] The WebSocket connection through which we received the
 * message, or undefined if we ourselves are the sender
 * @returns {undefined}
 */
const broadcastMessageToGroup = function (
    groupName: string,
    message: mixed,
    msgOriginWs?: WebSocket
): void {
    const allMemberWs: ?Set<WebSocket> = Groups.get(groupName);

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
};

/**
 * Removes a member from a communication group.
 * @private
 * @param {WebSocket} memberWs
 * @param {string} groupName
 * @returns {number} Returns the number of members remaining in the group
 */
const removeRecipient = (memberWs: WebSocket, groupName: string): number => {
    const allMemberWs: ?Set<WebSocket> = Groups.get(groupName);

    if (!allMemberWs) {
        throw new Error(`No member Set object for group ${groupName}`);
    }

    allMemberWs.delete(memberWs);

    return allMemberWs.size;
};


let wss;

module.exports.start = (host: string = 'localhost', port: number = 8000) => {
    console.log(`Starting WebSocket server at ${host}:${port}`);
    wss = new WebSocketServer({host, port});

    wss.on('connection', (ws: WebSocket): void => {
        console.log('A client connected.');

        // This variable is also used as "isConnected?" flag
        let groupName: ?string;

        ws.onclose = () => {
            if (typeof groupName === 'string') {
                console.log(`Client in group "${groupName}" disconnected.`);

                const nr: number = removeRecipient(ws, groupName);

                // Inform the remaining clients, if any
                broadcastMessageToGroup(
                    groupName,
                    JSON.stringify({
                        commServerMsg: 'DISCONNECT',
                        groupSize: nr
                    })
                );
            }
        };

        ws.onmessage = (ev: MessageEvent) => {
            const message: mixed = ev.data;
            // console.log(message);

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
    });

};

module.exports.stop = () => {
    console.log('Closed WebSocket server');
    wss.close();
};

module.exports.resetGroups = () => {
    console.log('Groups where resetted');
    Groups.clear();
};

// TODO create a CLI interface to prevent problems with when to start stop the server depending on the usage import or from shell.

// Starts the sever on require but makes it possible to use it as a standalone script.
// If the users wants another port he will have to require and stop the server.
// Then he can start the server on a desired host/port.
module.exports.start();
