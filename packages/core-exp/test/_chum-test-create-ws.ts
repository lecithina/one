/* eslint-disable no-console, arrow-parens, require-jsdoc, arrow-parens,
   @typescript-eslint/no-var-requires, @typescript-eslint/no-unsafe-call */

import type {BLOB, Person} from '../lib/recipes';
import type {FileCreation, WriteStorageApi} from '../lib/storage';
import {createFileWriteStream} from '../lib/system/storage-streams';
import type {SHA256IdHash} from '../lib/util/type-checks';
import type {WebsocketPromisifierAPI} from '../lib/websocket-promisifier';
import {createWebsocketPromisifier} from '../lib/websocket-promisifier';
import {CONFIGURATION} from './_chum-sync-common';
import {createTestConnection} from './_websocket-connection';

const fakeWritestorageApiObj = {
    createFileWriteStream: createFileWriteStream,
    storeArrayBufferAsBlob(arrayBuffer: ArrayBuffer): Promise<FileCreation<BLOB>> {
        const stream = createFileWriteStream();
        stream.write(arrayBuffer);
        return stream.end();
    }
} as WriteStorageApi;

/**
 * Create the "connection" property for the chum-sync modules {@link ChumSyncOptions} object.
 * @param {SHA256IdHash} localId
 * @param {SHA256IdHash} remoteId
 * @returns {Promise<WebsocketPromisifierAPI>}
 */
export async function createWsPromiObj(
    localId: SHA256IdHash<Person>,
    remoteId: SHA256IdHash<Person>
): Promise<WebsocketPromisifierAPI> {
    const encryptedConnection = await createTestConnection(
        `ws://${CONFIGURATION.testConnection.host}:${CONFIGURATION.testConnection.port}`,
        `${CONFIGURATION.alice.person.name}:${CONFIGURATION.bob.person.name}`,
        3000
    ).catch(err => {
        console.log(err);
        throw err;
    });

    const ws = createWebsocketPromisifier(fakeWritestorageApiObj, encryptedConnection);

    ws.remotePersonIdHash = remoteId;
    ws.localPersonIdHash = localId;

    return ws;
}
