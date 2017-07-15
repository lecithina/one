// @flow
'use strict';

/**
 * @module
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

module.exports.create = function (host: string, port: number): Object {
    const ws = new WebSocket(`ws://${host}:${port}/One`);

    return {
        close: function (fn: Function): void {
            ws.onclose = fn;
        },

        connected: function (fn: Function): void {
            ws.onopen = fn;
        },

        onMessage: function (fn: Function): void {
            ws.onmessage = fn;
        },

        error: function (fn: Function): void {
            ws.onerror = fn;
        },

        sendMessage: function (data: string): void {
            ws.send(data);
        }
    };
};
