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

const WebSocket = require('ws');

let ws;
module.exports.create = function (host: string, port: number): WebSocket {
    ws = new WebSocket(`ws://${host}:${port}/One`);
    return ws;
};

module.exports.close = function (fn: Function): void {
    ws.on('close', fn);
};

module.exports.connected = function (fn: Function): void {
    ws.on('open', fn);
};

module.exports.onMessage = function (fn: Function): void {
    ws.on('message', fn);
};

module.exports.send = function (data: string): void {
    ws.send(data);
};
