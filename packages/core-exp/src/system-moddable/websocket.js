// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

// A moddable.com import
// eslint-disable-next-line import/no-unresolved
import {Client} from 'websocket';

/**
 * Create a WebSocket object.
 * Documentation:
 * {@link https://github.com/Moddable-OpenSource/moddable/blob/public/documentation/network/network.md#websocket-client}
 * @static
 * @param {string} url
 * @returns {WebSocket}
 */
export function createWebSocket (url: string): WebSocket {
    const ws: moddable$Client = new Client({host: '', port: 80});

    return (({
        CONNECTING: 0,
        OPEN: 1,
        CLOSING: 2,
        CLOSED: 3,
        protocol: ws.protocol,
        readyState: ws.state,
        bufferedAmount: 0,
        onopen: (_ev: Event) => undefined,
        extensions: '',
        onmessage: (_ev: MessageEvent) => undefined,
        onclose: (_ev: CloseEvent) => undefined,
        onerror: (_ev: Event) => undefined,
        binaryType: 'arraybuffer',
        url,
        send: (data: any) => ws.write(data),
        close: (_code?: number, _reason?: string) => {
            ws.close();
            // onclose();
        }
    }: any): WebSocket);
}
