/* eslint-disable no-await-in-loop */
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

import {MESSAGE_TYPES} from './chum-base.js';
import {ExporterClient} from './chum-importer-exporterclient.js';
import {createMessageBus} from './message-bus.js';
import type {BLOB, CLOB, OneObjectTypes} from './recipes.js';
import {exists} from './system/storage-base.js';
import {parseAccessibleObjects} from './util/determine-accessible-hashes.js';
import type {ChildObject} from './util/determine-children.js';
import {wait} from './util/promise.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';
import type {WebsocketPromisifierAPI} from './websocket-promisifier.js';

/**
 * Options for the chum importer.
 *
 * @private
 * @typedef {object} ChumImporterOptions
 * @property {WebsocketPromisifierAPI} ws - Websocket-promisifier API-object
 * @property {boolean} [keepRunning=false] - If true, then the importer will wait for new data
 * after the initial sync
 * @property {number} [pollInterval=5000] - KeepRunning interval between polls (in ms)
 * @property {function(SHA256Hash):void} onBlobSaved - Emitted after a blob was imported
 * @property {function(SHA256Hash):void} onClobSaved - Emitted after a clob was imported
 * @property {function(SHA256IdHash):void} onIdObjectSaved - Emitted after an id-object was imported
 * @property {function(SHA256Hash):void} onObjectSaved  - Emitted after an object was imported
 * @property {function(Error):void} onError - Emitted on error. Importer does not necessarily
 *                                            terminate
 */
export interface ChumImporterOptions {
    ws: WebsocketPromisifierAPI;
    keepRunning?: boolean;
    pollInterval?: number;
    onFirstSync?: () => void;
    onObjectSaved: (hash: SHA256Hash) => void;
    onIdObjectSaved: (hash: SHA256IdHash) => void;
    onBlobSaved: (hash: SHA256Hash<BLOB>) => void;
    onClobSaved: (hash: SHA256Hash<CLOB>) => void;
    onError: (err: Error) => void;
}

const MessageBus = createMessageBus('chum-importer');

/**
 * Function that creates a ChumImporter instance.
 *
 * ## End conditions
 *
 * 1. Loss of connection (connection error state does not matter)
 * 2. A full synchronization means there is nothing left to do - if keepRunning === false
 * 3. Any error ends the importer (incl. errors in detached functions)
 *
 * @static
 * @async
 * @param {ChumImporterOptions} options - An object with options
 * @returns {Promise<number>} Returns the time on the remote instance as milliseconds since
 * 1/1/1970 timestamp before which we have all top level accessible objects
 */
export async function createChumImporter(options: ChumImporterOptions): Promise<void> {
    const {keepRunning, pollInterval, ws} = options;
    let onFirstSyncDone = false;

    const newAccessibleRoot = (): void => {
        // eslint-disable-next-line no-console
        console.log('IMPORTER: NEW DATA AVAILABLE');
    };

    const exporterClient = new ExporterClient(ws);
    exporterClient.onBlobStored = options.onBlobSaved;
    exporterClient.onClobStored = options.onClobSaved;
    exporterClient.onIdObjectStored = options.onIdObjectSaved;
    exporterClient.onObjectStored = options.onObjectSaved;
    exporterClient.onNewAccessibleRoot = newAccessibleRoot;
    exporterClient.start();

    MessageBus.send('log', `[${ws.connId}] EXPORTER STARTED`);

    let connected = true;

    ws.promise
        .finally(() => {
            connected = false;
        })
        .catch(() => null);

    // This tracking promise lets us wait for one of the end conditions
    try {
        while (connected) {
            const accessibleRootObjects = parseAccessibleObjects(
                await ws.send(MESSAGE_TYPES.GET_ACCESSIBLE_ROOTS)
            );

            MessageBus.send(
                'log',
                `[${ws.connId}] Received root hashes: ${JSON.stringify(accessibleRootObjects)}`
            );

            for (const rootObject of accessibleRootObjects) {
                MessageBus.send(
                    'debug',
                    `[${ws.connId}] Import root hash: ${JSON.stringify(rootObject)}`
                );

                try {
                    if (rootObject.type === 'unversioned') {
                        await fetchObjectWithChildren(exporterClient, rootObject.hash);
                    } else if (rootObject.type === 'versioned') {
                        await fetchIdObjectWithChildren(exporterClient, rootObject.idHash);
                        await fetchObjectWithChildren(exporterClient, rootObject.hash);
                    } else if (rootObject.type === 'id') {
                        await fetchIdObjectWithChildren(exporterClient, rootObject.idHash);
                    }
                } catch (e) {
                    // Do not stop the importer because the remote sent wrong hashes
                    if (
                        e.code !== undefined &&
                        (e.code === 'CIEC-FIDO4' || e.code === 'CIEC-FO4')
                    ) {
                        options.onError(e);
                    } else {
                        // noinspection ExceptionCaughtLocallyJS
                        throw e;
                    }
                }
            }

            if (!onFirstSyncDone) {
                options.onFirstSync && options.onFirstSync();
                onFirstSyncDone = true;
            }

            if (keepRunning) {
                await wait(pollInterval);
            } else {
                await exporterClient.sendFin();
                break;
            }
        }

        MessageBus.send('log', `[${ws.connId}] IMPORTER ENDED GRACEFULLY`);
    } catch (err) {
        MessageBus.send('log', `[${ws.connId}] IMPORTER ENDED WITH ERROR`, err);
        throw err;
    } finally {
        exporterClient.stop();
    }
}

// #### Private fetch functions ####

/**
 * Fetch the object and all its children from the remote exporter.
 *
 * This will query the list of children and then iterate all of them bottom-up and store each
 * non-existing object until it reaches the root. This means that no holes in the object tree will
 * exist at any time
 *
 * @param {ExporterClient} client
 * @param {SHA256IdHash} hash
 * @returns {Promise<void>}
 */
async function fetchObjectWithChildren(client: ExporterClient, hash: SHA256Hash): Promise<void> {
    if (await exists(hash)) {
        return;
    }

    MessageBus.send('log', `[${client.connId}] fetchObjectWithChildren: ${hash}`);

    const children = await client.getObjectChildren(hash);

    MessageBus.send(
        'debug',
        `[${client.connId}] children for ${hash}: ${JSON.stringify(children)}`
    );

    // Reverse the children list, so that the children deepest in the tree are fetched first. Then
    // append the root object, so that it is also fetched.
    children.reverse();
    children.push({type: 'object', hash});

    await fetchChildren(client, children);
}

/**
 * Fetch the id object and all its children from the remote exporter.
 *
 * This will query the list of children and then iterate all of them bottom-up and store each
 * non-existing object until it reaches the root. This means that no holes in the object tree will
 * exist at any time
 *
 * @param {ExporterClient} client
 * @param {SHA256IdHash} idHash
 * @returns {Promise<void>}
 */
async function fetchIdObjectWithChildren(
    client: ExporterClient,
    idHash: SHA256IdHash
): Promise<void> {
    if (await exists(idHash)) {
        return;
    }

    MessageBus.send('log', `[${client.connId}] fetchIdObjectWithChildren: ${idHash}`);

    const children = await client.getIdObjectChildren(idHash);

    MessageBus.send(
        'debug',
        `[${client.connId}] children for ${idHash}: ${JSON.stringify(children)}`
    );

    // Reverse the children list, so that the children deepest in the tree are fetched first. Then
    // append the root object, so that it is also fetched.
    children.reverse();
    children.push({type: 'id', hash: idHash});

    await fetchChildren(client, children);
}

/**
 * Fetch the list of children from the exporter in the list order.
 *
 * @param {ExporterClient} client
 * @param {ChildObject[]} children
 * @returns {Promise<void>}
 */
async function fetchChildren(client: ExporterClient, children: ChildObject[]): Promise<void> {
    for (let i = 0; i < children.length; ++i) {
        const child = children[i];

        if (await exists(child.hash)) {
            continue;
        }

        switch (child.type) {
            case 'blob':
                await client.fetchBLOB(child.hash);
                break;
            case 'clob':
                await client.fetchCLOB(child.hash);
                break;
            case 'id': {
                await client.fetchIdObject(
                    child.hash,
                    createCheckIfChildHashInRangeFunction(children, 0, i)
                );
                break;
            }
            case 'object': {
                await client.fetchObject(
                    child.hash,
                    createCheckIfChildHashInRangeFunction(children, 0, i)
                );
                break;
            }
        }
    }
}

/**
 * Returns a function that checks if the hash is part of the range in children array.
 *
 * This is used as quick way to see if the requested hash was part of the already requested
 * objects, because then it is at a position before the current element.
 *
 * @param {ChildObject[]} children
 * @param {number} start - inclusive
 * @param {number} end - exclusive
 * @returns {(hash: (SHA256Hash<BLOB | CLOB | OneObjectTypes> | SHA256IdHash)) => boolean}
 */
function createCheckIfChildHashInRangeFunction(
    children: ChildObject[],
    start: number,
    end: number
): (hash: SHA256Hash<BLOB | CLOB | OneObjectTypes> | SHA256IdHash) => boolean {
    return hash => {
        const foundIndex = children.findIndex(elem => hash === elem.hash);
        return foundIndex >= start && foundIndex < end;
    };
}
