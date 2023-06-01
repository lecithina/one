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

// This leads to a @babel translation to CommonJS require() that is compatible with the original
// default export semantics of CommonJS used by the (node.js-only!) "ws" package. Anything else
// leads to @babel adding in its runtime helper _interopRequireDefault(). With this ES 2015
// import syntax _only_ do we get @babel to produce the same coe that we would get if we wrote
// this with CommonJS require() ourselves.
import * as WS from 'ws';

/**
 * Create a WebSocket object.
 * @static
 * @param {string} url
 * @returns {WebSocket}
 */
export function createWebSocket(url: string): WebSocket {
    return new (WS as any)(url) as WebSocket;
}
