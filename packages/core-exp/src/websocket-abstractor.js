// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license MIT License
 * @version 0.0.1
 */

/**
 * @global
 * @typedef {Object} WebsocketAbstractor
 * @property {Function} send Function to send requests to the communication
 * partner
 */
export type WebsocketAbstractor = {|
    send: (type: string, ...args: Array<mixed>) => Promise<any>
|};

const WebSocketfactory = require('./system/websocket');
const MessageBus = require('./message-bus.js').create('websocket-asbtractor');

/**
 *
 * @param {string} type
 * @param {...*} args
 * @returns {Promise.<*>} Returns a promise that resolves with the result when we receive one
 * from the communication partner. The promise rejects if there is a communication error.
 */
const send = function (type: string, ...args: Array<mixed>): Promise<any> {
    return Promise.reject(new Error('TODO'));
};

/**
 *
 * @param {string} url The URL of the WebSocket communication server that allows two WebSocket
 * clients to talk to each other.
 * @param {Object.<string,Function>} services List of service functions available to the
 * communication partner by sending requests for the given service type string (the keys in this
 * object). The registered services are used only for this particular connection, not globally. That
 * means it is possible to offer different services to different communication partners.
 * @returns {WebsocketAbstractor} Returns a {@link WebsocketAbstractor}
 */
module.exports.connectAndRegisterServices = function (
    url: string,
    services: {[string]: Function}
): WebsocketAbstractor {
    MessageBus.send('log', 'Connect to ' + url);

    const ws: WebSocket = new WebSocketfactory.create(url);

    // Without this we get a Buffer for binary messages from ws (always ArrayBuffer from uws)
    ws.binaryType = 'arraybuffer';

    ws.onopen = () => {};

    ws.onerror = () => {};

    ws.onclose = () => {};

    ws.onmessage = () => {};

    return {
        send
    };
};
