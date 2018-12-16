// @flow
'use strict';

/**
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import {default as WebSocket} from 'ws';

/**
 * Create a WebSocket object.
 * @param {string} url
 * @returns {WebSocket}
 */
export function create (url: string): WebSocket {
    return new WebSocket(url);
}
