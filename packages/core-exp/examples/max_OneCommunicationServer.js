//
'use strict';

/* eslint-disable */

const WebSocketServer = require('ws').Server;
/** @member {Object} Groups this contains all communication groups and ther participants ID's. */
const Groups = new Map();
/** @member {Object} ConnectedClients this contains all client ID's and their WebSocket objects. */
const ConnectedClients = new Map();

/**
 * This gets all participants of a communication group except the message sender.
 * @param sendertId
 * @param groupName
 * @returns {Array<string>} an array of clientId's to send messages to.
 */
const getReceivers = (sendertId        , groupName        )                => {
    const allMembers = Groups.get(groupName);
    let members = [];
    if (allMembers) {
        members = Array.from(allMembers); // clone array
        const senderIndex = members.indexOf(sendertId);
        if (senderIndex === -1) {
            console.log('Sender is not in the group anymore');
        } else {
            members.splice(senderIndex, 1);
        }
    }
    return members;
};
/**
 * Deals with messages arriving from wss clients.
 * @param ws A clients websocket object
 * @param state A clients state
 */
const getMessageFn = (ws           , state        ) => (ev              ) => {
    const message        = ev.data;

    if (state.loggedIn) {
        const receivers = getReceivers(state.clientId, state.groupName);
        if (receivers.length === 0) {
            const tmpMsg = {
                type: 'Warn',
                msg: `Group: ${state.groupName} is empty`
            };
            console.log(`send message ${tmpMsg}`);
            ws.send(JSON.stringify(tmpMsg));
        } else {
            console.log(ConnectedClients.keys());
            console.log(Groups);
            console.log(message);
            receivers.forEach(clientId => {
                console.log("send to receivers");
                console.log(clientId);
                const wsConnection = ConnectedClients.get(clientId);
                if (wsConnection) {
                    console.log(`send message ${message}`);
                    wsConnection.send(message);
                } else {
                    throw new Error('Something went wrong with saving the ws connection');
                }
            });
        }

    } else if (typeof message === 'string') {
        // extract groupname and client id from login message
        let msg;
        try {
            msg = JSON.parse(message);
        } catch (err) {
            console.log("expected JSON");
            ws.send("expected JSON");
            return;
        }
        //const msg = JSON.parse(message);
        console.log(msg);
        const groupName = msg.data.chumName;
        const clientId = msg.data.ownerPersonHash;

        // save client to connacted clients and adjust the state
        ConnectedClients.set(clientId, ws);
        state.clientId = clientId;
        state.groupName = groupName;
        state.loggedIn = true;

        if (Groups.get(groupName)) {
            // add to existing group
            const currentParticipants = Groups.get(groupName);
            if (currentParticipants) {
                currentParticipants.push(clientId);
                Groups.set(groupName, currentParticipants);
            } else {
              throw new Error('currentParticipants is empty that can not be.');
            }
        } else {
            // create new group
            Groups.set(groupName, [clientId]);
        }

    } else {
        state.invalidRequestsCount += 1;
        const tmpMsg = {
            type: 'Error',
            msg: 'invalid request'
        };
        ws.send(JSON.stringify(tmpMsg));
        if (state.invalidRequestsCount > 3) {
            // Enough is enough
            ws.close();
        }
    }
};
/**
 * Removes a receiver from a communication group sender.
 * @param memberId
 * @param groupName
 */
const removeReceiver = (memberId        , groupName        )       => {
    const allMembers = Groups.get(groupName);
    if (allMembers) {
        const senderIndex = allMembers.indexOf(memberId);
        if (senderIndex === -1) {
            console.log('Sender is not in the group anymore');
        } else {
            allMembers.splice(senderIndex, 1);
        }
    }
};
const run = async function (host         = '192.168.2.128', port         = 8080) {
    const wss = new WebSocketServer({host: host, port: port});

    // Just some statistics, in case the GUI wants to show this value. TODO We might want to add
    // WHO is actually connected. The user can then decide if they want to force-close a
    // connection, or if they want to shutdown the server depending on who and/or how many still
    // are connected.
    let connectionCount = 0;
    wss.on('connection', (ws           ) => {
        connectionCount += 1;
        console.log(`Client ${connectionCount} connected`);

        const state = {
            clientId: '', // will be supplyed in the first/connecting message
            groupName: '', // will be supplyed in the first/connecting message
            loggedIn: false
        };

        // WS: external, onmessage, onclose, onping, onpong, onopen, onerror,
        // OPEN, CLOSED, readyState, ping(), terminate(), send(), close()
        ws.onclose = () => {
            console.log(`Connection ${connectionCount} closed`);
            connectionCount -= 1;
            // remove from communication group
            removeReceiver(state.clientId, state.groupName);
            // remove from connected clients
            ConnectedClients.delete(state.clientId);
        };
        ws.onmessage = getMessageFn(ws, state);
        ws.onerror = (err       )       => {

            ws.close();
            console.error(err);
        };
    });

};

run().catch(err => console.log(err));
