// @flow
'use strict';
/**
 * @module
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @license {@link http://creativecommons.org/licenses/by-nc-sa/2.5/}
 * All content on this website (including text, images, source code and any other original
 * works), unless otherwise noted, is licensed under a Creative Commons License.
 * @version 0.0.1
 */
//ONE types
import type {SHA256Hash, LinkObj} from './object-recipes';
import type {WriteStorageApiObj} from './storage';
//Chum types
import type {WsMessage} from './chum-server-websocket';

const WebSocket = require('./system/websocket-adapter');
const ChumServer = require('./chum-server-websocket');
const MESSAGE_TYPES = require('./chum-server-websocket').MESSAGE_TYPES;
const STATUS_CODES = require('./chum-server-websocket').STATUS_CODES;
const instanceInformation = {};
let wsConnection;
/**
 * if the login is successful the accessList will be requested
 * @param wsMsg
 * @returns {Promise.<void>}
 */
const loginResFn = async (wsMsg: WsMessage) => {
    console.log('loginResFn');
    if (wsMsg.msg === STATUS_CODES.OK) {
        instanceInformation.loggedIn = true;
        const reqAccessList = {
            type: MESSAGE_TYPES.ACCESS_LIST_REQ
        };
        wsConnection.send(JSON.stringify(reqAccessList));

    } else if (wsMsg.msg === STATUS_CODES.NOT_FOUND) {
        //Todo identity exchange.
    }
};
/**
 * if the accessList isn't empty the received hash need to be checked or requested from the server.
 * @param wsMsg
 * @returns {Promise.<void>}
 */
const accessListResFn = async (wsMsg: WsMessage) => {
    console.log('accessListResFn');
    if (wsMsg.msg !== undefined) {
        if (wsMsg.msg.length !== 0) {
            wsMsg.msg.forEach((objHash: SHA256Hash) => {
                //ToDo try to get obj from One store if not found request the object
                //ToDo from communication partner.
                const reqGetObj = {
                    type: MESSAGE_TYPES.GET_OBJECT_REQ,
                    msg: objHash
                };
                wsConnection.send(JSON.stringify(reqGetObj));
            });
        } else {
            //no accessible objects.
        }
    }
};
const getObjResFn = async (wsMsg: WsMessage) => {
    console.log('getObjResFn');
    //ToDo check validity of the object, save it?
    //ToDo check for containing links
    //ToDo if it contains reference objects request them  and build the access path.
    //if there aren't any more objects to request say that you are done and create the link obj
    // list.
    const reqDone = {
        type: MESSAGE_TYPES.DONE_REQ
    };
    wsConnection.send(JSON.stringify(reqDone));
};
/**
 * gets webSocket messages and does the client part.
 * @param data a webSocket message
 * @returns {Promise.<void>}
 */
const ClientMessageProcessing = async (data: string) => {
    try {
        const wsMsg: WsMessage = JSON.parse(data);
        console.log(wsMsg.type);

        switch (wsMsg.type) {
            case MESSAGE_TYPES.LOGIN_RES: {
                loginResFn(wsMsg);
                break;
            }
            case MESSAGE_TYPES.ACCESS_LIST_REQ: {
                /** if this instance initiated the connection and there was no partner to
                 *  request a login to the communication would be one sided.
                 *  when this instance receives a ACCES_LIST_REQ it can be sure that there is a
                 *  partner and that he was successfully authenticated. therefore send your
                 *  login request again.
                 *  todo just process messages if the authentication was successful.
                 */
                if (!instanceInformation.loggedIn) {
                    const loginMsg:WsMessage = {
                        type: MESSAGE_TYPES.LOGIN_REQ,
                        msg: {
                            personHash: instanceInformation.personHash,
                            personPassword: instanceInformation.ownerPassword
                        }
                    };
                    wsConnection.send(JSON.stringify(loginMsg));
                }
                break;
            }
            case MESSAGE_TYPES.ACCESS_LIST_RES: {
                accessListResFn(wsMsg);
                break;

            }
            case MESSAGE_TYPES.GET_OBJECT_RES: {
                getObjResFn(wsMsg);
                break;
            }
            default: {
                //console.log('Unknows message type');
            }
        }
    } catch (err) {
        const errorMsg = {
            type: MESSAGE_TYPES.ERROR,
            msg: err
        };
        wsConnection.send(JSON.stringify(errorMsg));
    }
};

module.exports.runChumClient = async function (
    WriteStorageApiObj: WriteStorageApiObj,
    host: string,
    port: number,
    ownerPersonHash: SHA256Hash,
    ownerPassword: string,
    instanceName: string,
    chumName: string
): Promise<Array<LinkObj>> {
    instanceInformation.chumName = chumName;
    instanceInformation.instanceName = instanceName;
    instanceInformation.personHash = ownerPersonHash;
    instanceInformation.personPassword = ownerPassword;
    instanceInformation.loggedIn = false;
    console.log('I am' + JSON.stringify(instanceInformation));
    WebSocket.create(host, port);
    //const ws = new WebSocket(`ws://${host}:${port}/One`);
    WebSocket.connected(() => {
        console.log('WebSocket Client Connected');
        wsConnection = WebSocket;

        //register at communication server
        const registerMsg = {
            data: {
                chumName: chumName,
                ownerPersonHash: ownerPersonHash
            }
        };
        WebSocket.send(JSON.stringify(registerMsg));

        ChumServer.startChumServer(wsConnection, instanceInformation);

        const loginMsg:WsMessage = {
            type: MESSAGE_TYPES.LOGIN_REQ,
            msg: {
                personHash: ownerPersonHash,
                personPassword: ownerPassword
            }
        };
        wsConnection.send(JSON.stringify(loginMsg));
    });

    /*ws.on('open', () => {
        console.log('WebSocket Client Connected');
        wsConnection = ws;

        //register at communication server
        const registerMsg = {
            data: {
                chumName: chumName,
                ownerPersonHash: ownerPersonHash
            }
        };
        wsConnection.send(JSON.stringify(registerMsg));

        ChumServer.startChumServer(wsConnection, instanceInformation);

        const loginMsg:WsMessage = {
            type: MESSAGE_TYPES.LOGIN_REQ,
            msg: {
                personHash: ownerPersonHash,
                personPassword: ownerPassword
            }
        };
        wsConnection.send(JSON.stringify(loginMsg));
    });
    */
    WebSocket.close(() => {
        console.log('disconnected');
    });

    WebSocket.onMessage(ClientMessageProcessing);
    //ws.on('message', ClientMessageProcessing);

    //i have to return a promise here but what?
    //because the chum sync waits for the communication result.
    return [];
};
