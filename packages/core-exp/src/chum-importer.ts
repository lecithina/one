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
export interface ChumimporterOptions {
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
import type {ImporterRequestFunctions} from './chum-importer-request-functions.js';
import {createRequestFunctions} from './chum-importer-request-functions.js';
import {createError} from './errors.js';
import {createMessageBus} from './message-bus.js';
import type {BLOB, CLOB} from './recipes.js';
import {exists} from './system/storage-base.js';
import {parseAccessibleObjects} from './util/determineAccessibleHashes.js';
import type {ChildObject} from './util/determineChildren.js';
import {wait} from './util/promise.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';
import type {WebsocketPromisifierAPI} from './websocket-promisifier.js';

const MessageBus = createMessageBus('chum-importer');

async function fetchIdObjectWithChildren(
    req: ImporterRequestFunctions,
    idHash: SHA256IdHash,
    connId: number
): Promise<void> {
    if (await exists(idHash)) {
        return;
    }

    MessageBus.send('log', `fetchIdObjectWithChildren: ${idHash}`);

    const children = await req.getChildrenForIdObject(idHash);

    MessageBus.send('debug', `[${connId}] children for ${idHash}: ${JSON.stringify(children)}`);

    await fetchChildren(req, children.reverse());
    await req.fetchIdObject(idHash);
}

async function fetchObjectWithChildren(
    req: ImporterRequestFunctions,
    hash: SHA256Hash,
    connId: number
): Promise<void> {
    if (await exists(hash)) {
        return;
    }

    MessageBus.send('log', `[${connId}] fetchObjectWithChildren: ${hash}`);

    const children = await req.getChildren(hash);

    MessageBus.send('debug', `[${connId}] children for ${hash}: ${JSON.stringify(children)}`);

    await fetchChildren(req, children.reverse());
    await req.fetchObject(hash);
}

async function fetchChildren(
    req: ImporterRequestFunctions,
    children: ChildObject[]
): Promise<void> {
    for (const child of children) {
        if (await exists(child.hash)) {
            continue;
        }

        switch (child.type) {
            case 'blob':
                await req.fetchBLOB(child.hash);
                break;
            case 'clob':
                await req.fetchCLOB(child.hash);
                break;
            case 'id':
                await req.fetchIdObject(child.hash);
                break;
            case 'object':
                await req.fetchObject(child.hash);
                break;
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
export async function createChumImporter({
    WebsocketObj /* ,
    logSavedObject,
    logSavedIdObject,
    logSavedBlob,
    logSavedClob,
    logExists,
    logError,
    highestRemoteTimestamp = 0,
    keepRunning = false,
    maxNotificationDelay*/
}: ChumimporterOptions): Promise<number> {
    const connId = WebsocketObj.connId;

    WebsocketObj.addService(MESSAGE_TYPES.NEW_ACCESSIBLE_ROOT_EVENT, (data: unknown): void => {
        console.log('IMPORTER: NEW DATA AVAILABLE', data);
    });

    const exporterClient = createRequestFunctions(WebsocketObj.send, connId);

    // This tracking promise lets us wait for one of the end conditions
    try {
        while (true) {
            const accessibleRootObjects = parseAccessibleObjects(
                await WebsocketObj.send(MESSAGE_TYPES.GET_ACCESSIBLE_ROOTS)
            );

            MessageBus.send(
                'log',
                `[${connId}] Received root hashes: ${JSON.stringify(accessibleRootObjects)}`
            );

            for (const rootObject of accessibleRootObjects) {
                MessageBus.send(
                    'debug',
                    `[${connId}] Import root hash: ${JSON.stringify(rootObject)}`
                );

                if (rootObject.type === 'unversioned') {
                    await fetchObjectWithChildren(exporterClient, rootObject.hash, connId);
                } else if (rootObject.type === 'versioned') {
                    await fetchIdObjectWithChildren(exporterClient, rootObject.idHash, connId);
                    await fetchObjectWithChildren(exporterClient, rootObject.hash, connId);
                } else if (rootObject.type === 'id') {
                    await fetchIdObjectWithChildren(exporterClient, rootObject.idHash, connId);
                } else {
                    throw createError('TBD-CODE3');
                }
            }

            await wait(5000);
        }
    } catch (e) {
        MessageBus.send('log', `[${connId}] END OF IMPORTER WITH ERRORS`, e);
        throw e;
    } finally {
        // Cleanup: Disable the event handler. This should not be necessary, but just in case there
        // is an error somewhere, and we continue to get accessible-objects events when we no longer
        // should, this causes an error (for the remote instance's exporter sending the event),
        // while the behavior if we leave the event handler attached is undefined (it would do
        // its normal job, but we don't want that).
        WebsocketObj.removeService(MESSAGE_TYPES.NEW_ACCESSIBLE_ROOT_EVENT);
    }

    /* MessageBus.send('log', `[${connId}] END OF IMPORTER`);

    return 0;*/
}
