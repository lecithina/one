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

/**
 * The {@link chum-exporter.module:ts.create|Chum exporter module's create function} accepts a
 * single options object parameter of this type
 * @private
 * @typedef {object} ChumImporterOptions
 * @property {WebsocketPromisifierAPI} WebsocketObj
 * @property {function(SHA256Hash):void} logSavedObject
 * @property {function(SHA256IdHash):void} logSavedIdObject
 * @property {function(SHA256Hash):void} logSavedBlob
 * @property {function(SHA256Hash):void} logSavedClob
 * @property {function(SHA256Hash):void} logError
 * @property {number} [highestRemoteTimestamp=0]
 * @property {boolean} [keepRunning=false]
 * {@link AccessibleRootsRequestOptions} property of the same name
 * @property {number} [maxNotificationDelay]
 */
export interface ChumImporterOptions {
    WebsocketObj: WebsocketPromisifierAPI;
    logSavedObject: (hash: SHA256Hash) => void;
    logSavedIdObject: (hash: SHA256IdHash) => void;
    logSavedBlob: (hash: SHA256Hash<BLOB>) => void;
    logSavedClob: (hash: SHA256Hash<CLOB>) => void;
    logExists: (count: number) => void;
    logError: (err: Error) => void;
    highestRemoteTimestamp?: number;
    keepRunning?: boolean;
    maxNotificationDelay?: number;
}

import {MESSAGE_TYPES} from './chum-base.js';
import {ExporterClient} from './chum-importer-exporterclient.js';
import {createError} from './errors.js';
import {createMessageBus} from './message-bus.js';
import type {BLOB, CLOB, OneObjectTypes} from './recipes.js';
import {exists} from './system/storage-base.js';
import {parseAccessibleObjects} from './util/determineAccessibleHashes.js';
import type {ChildObject} from './util/determineChildren.js';
import {wait} from './util/promise.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';
import type {WebsocketPromisifierAPI} from './websocket-promisifier.js';

const MessageBus = createMessageBus('chum-importer');

async function fetchIdObjectWithChildren(
    client: ExporterClient,
    idHash: SHA256IdHash,
    connId: number
): Promise<void> {
    if (await exists(idHash)) {
        return;
    }

    MessageBus.send('log', `fetchIdObjectWithChildren: ${idHash}`);

    const children = await client.getIdObjectChildren(idHash);

    MessageBus.send('debug', `[${connId}] children for ${idHash}: ${JSON.stringify(children)}`);

    await fetchChildren(client, children.reverse());
    await client.fetchIdObject(
        idHash,
        createCheckIfChildHashInRangeFunction(children, 0, children.length)
    );
}

async function fetchObjectWithChildren(
    client: ExporterClient,
    hash: SHA256Hash,
    connId: number
): Promise<void> {
    if (await exists(hash)) {
        return;
    }

    MessageBus.send('log', `[${connId}] fetchObjectWithChildren: ${hash}`);

    const children = await client.getObjectChildren(hash);

    MessageBus.send('debug', `[${connId}] children for ${hash}: ${JSON.stringify(children)}`);

    await fetchChildren(client, children.reverse());
    await client.fetchObject(
        hash,
        createCheckIfChildHashInRangeFunction(children, 0, children.length)
    );
}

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
            default:
                throw createError('TBD-CODE2');
        }
    }
}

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
    const {WebsocketObj: ws} = options;

    const newAccessibleRoot = (): void => {
        // eslint-disable-next-line no-console
        console.log('IMPORTER: NEW DATA AVAILABLE');
    };

    const exporterClient = new ExporterClient(ws);
    exporterClient.onBlobStored = options.logSavedBlob;
    exporterClient.onClobStored = options.logSavedClob;
    exporterClient.onIdObjectStored = options.logSavedIdObject;
    exporterClient.onObjectStored = options.logSavedObject;
    exporterClient.onNewAccessibleRoot = newAccessibleRoot;
    exporterClient.start();

    MessageBus.send('log', `[${ws.connId}] EXPORTER STARTED`);

    // This tracking promise lets us wait for one of the end conditions
    try {
        while (true) {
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

                if (rootObject.type === 'unversioned') {
                    await fetchObjectWithChildren(exporterClient, rootObject.hash, ws.connId);
                } else if (rootObject.type === 'versioned') {
                    await fetchIdObjectWithChildren(exporterClient, rootObject.idHash, ws.connId);
                    await fetchObjectWithChildren(exporterClient, rootObject.hash, ws.connId);
                } else if (rootObject.type === 'id') {
                    await fetchIdObjectWithChildren(exporterClient, rootObject.idHash, ws.connId);
                } else {
                    // noinspection ExceptionCaughtLocallyJS
                    throw createError('TBD-CODE3');
                }
            }

            if (options.keepRunning) {
                await wait(5000);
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

/**
 * Returns a function that checks if the hash is part od the range in children array.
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
