/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires,
  @typescript-eslint/explicit-function-return-type,@typescript-eslint/no-unsafe-call */

import {createWebSocket} from '../lib/system/websocket';
import type {EncryptedConnectionInterface} from '../lib/websocket-promisifier';
import {CLOSE_CODES} from '../lib/websocket-promisifier';

export async function createTestConnection(
    commServerUrl: string,
    connectionPartner: string,
    timeout: number = 120000
): Promise<EncryptedConnectionInterface> {
    let websocket: WebSocket | null = null;
    const subscribers: Set<(data: unknown) => void> = new Set();
    const enc = new TextEncoder();

    function on(id: 'message', cb: (data: unknown) => void) {
        if (id !== 'message') {
            throw new Error(`Expected id "message", got ${id}`);
        }

        subscribers.add(cb);
    }

    function close(reason?: string) {
        websocket?.close(CLOSE_CODES.NORMAL, reason);
    }

    async function sendMessage(data: string): Promise<void> {
        websocket?.send(enc.encode(data));
    }

    async function sendBinaryMessage(data: Uint8Array): Promise<void> {
        websocket?.send(data);
    }

    const API = {
        webSocketPB: {webSocket: null},
        switchToEvents: true,
        on,
        close,
        sendMessage,
        sendBinaryMessage
    } as EncryptedConnectionInterface;

    return new Promise((resolve, reject) => {
        websocket = createWebSocket(commServerUrl);

        const timeoutId = setTimeout(() => {
            websocket?.close(CLOSE_CODES.CONNECT_TIMEOUT, 'Connection timeout');

            const err = new Error('WSP-CTO Connection timeout') as Error & {code: number};
            err.name = 'WebsocketError';
            err.code = CLOSE_CODES.CONNECT_TIMEOUT;

            return reject(err);
        }, timeout);

        function wrappedReject(err: Error): void {
            clearTimeout(timeoutId);
            reject(err);
        }

        websocket.binaryType = 'arraybuffer';

        websocket.onopen = () => {
            websocket?.send(
                JSON.stringify({
                    self: 'self',
                    other: connectionPartner
                })
            );
        };

        websocket.onerror = (_ev: Event): void => {
            wrappedReject(new Error('Unspecified error'));
            websocket?.close(CLOSE_CODES.ERROR, 'WebSocket Error');
        };

        websocket.onmessage = (ev: MessageEvent) => {
            // Response to the registration message sent above
            if (ev.data === '{"connected":true,"groupSize":2}') {
                clearTimeout(timeoutId);
                API.webSocketPB.webSocket = websocket;
                resolve(API);
                return;
            }

            subscribers.forEach(cb => cb(new Uint8Array(ev.data)));
        };
    });
}
