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


module.exports.create = function (host: string, port: number): Promise<WebSocket> {
    return Promise.reject(new Error('dummy'));
};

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

module.exports.send = function (data: string): void {
    //Dummy
};
