// @flow
'use strict';

/**
 * @module
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

const WebSocket = require('ws');

/**
 * Create a WebSocket object.
 * @param {string} url
 * @returns {WebSocket}
 */
module.exports.create = function (url: string): WebSocket {
    return new WebSocket(url);
};
