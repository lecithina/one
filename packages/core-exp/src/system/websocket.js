// @flow
'use strict';

/**
 * @module
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * Create a WebSocket object. On react-native and browser this is a native object, on node.js a
 * package like "ws" (or "uws") is needed.
 * @param {string} url
 * @returns {WebSocket}
 */
module.exports.create = function (url: string): WebSocket {
    throw new Error('dummy');
};
