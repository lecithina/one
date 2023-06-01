/* eslint-disable no-console, arrow-parens, require-jsdoc, arrow-parens,
   @typescript-eslint/no-var-requires, @typescript-eslint/no-unsafe-call */

import type {WebsocketPromisifierAPI} from '../lib/websocket-promisifier.js';
import {createWebsocketPromisifier} from '../lib/websocket-promisifier.js';
import {CONFIGURATION} from './_chum-sync-common.js';
import {createTestConnection} from './_websocket-connection.js';

/**
 * Create the "connection" property for the chum-sync modules {@link ChumSyncOptions} object.
 * @returns {Promise<WebsocketPromisifierAPI>}
 */
export async function createWsPromiObj(): Promise<WebsocketPromisifierAPI> {
    const connection = await createTestConnection(
        `ws://${CONFIGURATION.testConnection.host}:${CONFIGURATION.testConnection.port}`,
        `${CONFIGURATION.alice.person.name}:${CONFIGURATION.bob.person.name}`,
        3000
    ).catch(err => {
        console.log(err);
        throw err;
    });

    return createWebsocketPromisifier(connection);
}
