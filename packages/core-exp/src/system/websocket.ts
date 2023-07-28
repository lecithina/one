/**
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/* eslint-disable @typescript-eslint/no-unused-vars, jsdoc/require-returns-check */

/**
 * @private
 * @module
 */

import {createError} from '../errors.js';

/**
 * Create a WebSocket object. On react-native and browser this is a native object, on node.js a
 * package like "ws" (or "uws") is needed.
 * @static
 * @param {string} url
 * @returns {WebSocket}
 */
export function createWebSocket(url: string): WebSocket {
    throw createError('DUMMY-ERROR');
}
