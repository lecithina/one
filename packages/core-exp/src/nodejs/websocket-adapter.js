// @flow
'use strict';

/**
 * @module
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

const WebSocket = require('ws');

module.exports.create = function (host: string, port: number): Object {
    const ws = new WebSocket(`ws://${host}:${port}/One`);

    return {
        close: function (fn: Function): void {
            ws.on('close', fn);
        },

        connected: function (fn: Function): void {
            ws.on('open', fn);
        },

        onMessage: function (fn: Function): void {
            ws.on('message', fn);
        },

        sendMessage: function (data: string): void {
            ws.send(data);
        }
    };
};
