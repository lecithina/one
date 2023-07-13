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

import {isNode} from './platform.js';

type WsNode = typeof import('ws');

let NodeWebSocket: WsNode['WebSocket'];

// No catch() - let it fail and crash
const LoadP = isNode
    ? import('ws').then(exports => (NodeWebSocket = exports.WebSocket))
    : Promise.resolve();

/**
 * This function awaits the promise representing the loading of the nodejs or browser specific
 * websocket.js module. It is used in storage-base.js initStorage function to make sure
 * this module will have been loaded too when storage is declared as initialized.
 * This is necessary because the WebSocket creating function is synchronous, so we
 * cannot surreptitiously add waiting for the platform module to load into them, and it has to
 * be done somewhere else before any of these functions get called.
 * @returns {Promise<void>}
 */
export async function wsPlatformModuleLoading(): Promise<void> {
    await LoadP;
}

/**
 * Create a WebSocket object. On react-native and browser this is a native object, on node.js a
 * package like "ws" (or "uws") is needed.
 * @static
 * @param {string} url
 * @returns {WebSocket}
 */
export function createWebSocket(url: string): WebSocket {
    return isNode ? (new NodeWebSocket(url) as unknown as WebSocket) : new WebSocket(url);
}
