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

/**
 *
 * @param host
 * @param port
 *
 * @return a extended webSocket object.
 *
 */

module.exports.create = function (host: string, port: number): Object {
    //TODO do it properly and to be able to typ check and predefine the methods, it would have
    // to be a class... i think

    // this are the additional functions for now the names for them are hard to choose because each
    // webSocket library uses kind of their own but still very similar so that there are
    // overlapping names.
    /*
    const ws = new WebSocket(`ws://${host}:${port}/One`);
    ws.close = function (fn: Function): void {
        ws.onclose = fn;
    };
    ws.connected = function (fn: Function): void {
        ws.onopen = fn;
    };

    ws.onMessage = function (fn: Function): void {
        ws.on('message', fn);
    };
    ws.error = function (fn: Function): void {
        ws.onerror = fn;
    };

    ws.sendMessage = function (data: string): void {
        ws.send(data);
    };
    return ws;
    */
    throw new Error('dummy');
};
/*
module.exports.close = function (fn: Function): void {
    //dummy
};

module.exports.connected = function (fn: Function): void {
   //dummy
};

module.exports.error = function (fn: Function): void {
    //dummy
};

module.exports.onMessage = function (fn: Function): void {
    //dummy
};

module.exports.sendMessage = function (data: string): void {
    //Dummy
};
*/
