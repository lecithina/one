/**
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/* eslint-disable @typescript-eslint/no-unsafe-call */

/**
 * @private
 * @module
 */

import * as ws from 'ws';

/**
 * Create a WebSocket object.
 * @static
 * @param {string} url
 * @returns {WebSocket}
 */
export function createWebSocket(url: string): WebSocket {
    return new ws.WebSocket(url) as unknown as WebSocket;
}
