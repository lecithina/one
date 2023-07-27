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

/**
 * Type of the function called for incoming websocket "AccessibleObject" event messages
 * @typedef {function(*):Promise<undefined>} ProcessHashesFn
 */
type ProcessHashesFn = (data: unknown) => Promise<void>;

import type {AccessibleObjectsEventData} from './chum-base.js';
import {MESSAGE_TYPES} from './chum-base.js';
import type {ImporterRequestFunctions} from './chum-importer-request-functions.js';
import {createRequestFunctions, isHashBeingTransfered} from './chum-importer-request-functions.js';
import {createError} from './errors.js';
import {createMessageBus} from './message-bus.js';
import type {BLOB, CLOB} from './recipes.js';
import {exists} from './system/storage-base.js';
import {createNeverFailAsyncErrorWrapper} from './util/function.js';
import {createTrackingPromise, retry} from './util/promise.js';
import {isInteger, isObject, isString} from './util/type-checks-basic.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';
import {ensureHash, isHash} from './util/type-checks.js';
import type {WebsocketPromisifierAPI} from './websocket-promisifier.js';

const MessageBus = createMessageBus('chum-importer');

/**
 * Expected data format:
 *
 * ```
 * {
 *   list: [
 *     [
 *         hash | idHash,
 *         OneObjectTypeNames | 'BLOB' | 'CLOB' | `[ID] ${OneVersionedObjectTypeNames}`
 *     ],
 *     ...
 *   ],
 *   timestamp: integer | undefined
 * }
 * ```
 *
 * NOTE: This function only checks that the type is a string. It does not check if we have a
 * recipe for the given type. Checking the type string further is up to the caller.
 *
 * @private
 * @param {*} data - Network data
 * @returns {AccessibleObjectsEventData} Returns the data but now checked and as type
 * {@link AccessibleObjectsEventData} and after ensuring the data has the correct structure
 * @throws {Error}
 */
function ensureAccessibleObjectsEventData(data: unknown): AccessibleObjectsEventData {
    if (
        isObject(data) &&
        (data.timestamp === undefined || isInteger(data.timestamp)) &&
        Array.isArray(data.list) &&
        data.list.every(
            item =>
                Array.isArray(item) &&
                item.length === 4 &&
                isHash(item[0]) &&
                isString(item[1]) &&
                isInteger(item[2]) &&
                isInteger(item[3])
        )
    ) {
        return data as unknown as AccessibleObjectsEventData;
    }

    throw createError('CI-EAOED1', {data});
}

/**
 * Detached function that obtains files from the remote instance and saves them. Since it is not
 * called by anyone it cannot return anything to a caller - that means it must handle all its
 * errors.
 * @private
 * @param {ImporterRequestFunctions} RequestFunctions
 * @param {function(number):void} onTimestampReceived
 * @param {function(SHA256Hash=):void} logSavedObject
 * @param {function(SHA256IdHash=):void} logSavedIdObject
 * @param {function(SHA256Hash):void} logSavedBlob
 * @param {function(SHA256Hash):void} logSavedClob
 * @param {function(number):void} logExists
 * @param {number} connId
 * @returns {function(AccessibleObjectsEventData):Promise<undefined>} Returns a function that
 * returns a promise that never rejects
 */
function createProcessHashesFn(
    RequestFunctions: ImporterRequestFunctions,
    onTimestampReceived: (timestamp: number) => void,
    logSavedObject: (hash: SHA256Hash) => void,
    logSavedIdObject: (hash: SHA256IdHash) => void,
    logSavedBlob: (hash: SHA256Hash<BLOB>) => void,
    logSavedClob: (hash: SHA256Hash<CLOB>) => void,
    logExists: (count: number) => void,
    connId: number
): ProcessHashesFn {
    return async function processHashes(data: unknown): Promise<void> {
        const {list, timestamp} = ensureAccessibleObjectsEventData(data);

        MessageBus.send(
            'log',
            `[${connId}] Process ${
                list.length
            } received hashes, timestamp: ${timestamp}, hashes: [${list.map(o => o[0])}]`
        );

        let existsCount = 0;

        const ackPromises: Array<Promise<void>> = [];

        while (list.length > 0) {
            const chunk = list.splice(0, 5);
            // eslint-disable-next-line no-await-in-loop
            await Promise.all(
                chunk.map(async ([objHash, type]) => {
                    if (await exists(objHash)) {
                        existsCount += 1;
                        return;
                    }

                    if (type === 'blob') {
                        const {hash} = await RequestFunctions.getBLOB(objHash as SHA256Hash<BLOB>);
                        logSavedBlob(hash);
                        return;
                    }

                    if (type === 'clob') {
                        const {hash} = await RequestFunctions.getCLOB(objHash as SHA256Hash<CLOB>);
                        logSavedClob(hash);
                        return;
                    }

                    if (type === 'id') {
                        const {idHash} = await RequestFunctions.getIdObject(
                            objHash as SHA256IdHash
                        );
                        logSavedIdObject(idHash);
                        return;
                    }

                    const {hash} = await RequestFunctions.getObject(objHash as SHA256Hash);

                    logSavedObject(hash);
                })
            );

            // We send an acknowledgement to increase the quality of the data in the remote instance's
            // exporter section of its Chum object transfer log. With the importer's acknowledgement the
            // exporter can be sure files that it sent were successfully imported by the recipient.
            // The exporter knows if we requested the file. There is no need to differentiate between
            // "we already have that file" and real transfers.
            // eslint-disable-next-line no-await-in-loop
            ackPromises.push(RequestFunctions.sendAcknowledgement(chunk.map(([hash]) => hash)));
        }

        MessageBus.send(
            'log',
            `[${connId}] Done processing received hashes: ${existsCount} hashes already existed`
        );

        logExists(existsCount);

        if (ackPromises.length === 0) {
            await RequestFunctions.sendAcknowledgement([]);
        } else {
            await Promise.all(ackPromises);
        }

        if (isInteger(timestamp)) {
            // There may still be new events when keepRunning===true, but the first one is received
            // when the initial full synchronization is done.
            onTimestampReceived(timestamp);
        }
    };
}

async function rootCheck(data: unknown): Promise<boolean[]> {
    if (!Array.isArray(data)) {
        throw createError('CI-RCHECK1');
    }

    const results: boolean[] = [];

    for (const item of data) {
        const hash = ensureHash(item);
        // eslint-disable-next-line no-await-in-loop
        results.push(isHashBeingTransfered(hash) || (await exists(hash)));
    }

    return results;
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
    WebsocketObj,
    logSavedObject,
    logSavedIdObject,
    logSavedBlob,
    logSavedClob,
    logExists,
    logError,
    highestRemoteTimestamp = 0,
    keepRunning = false,
    maxNotificationDelay
}: ChumimporterOptions): Promise<number> {
    // Used to wait for the end condition of the importer. It depends on the asynchronously running
    // processing function, which is an event handler and cannot be used directly for this "async"
    // (promise based) importer main function.
    // All stop conditions for the importer are realized through this promise:
    //   #1: Loss of connection ends the importer (connection error state does not matter)
    //   #2: A full synchronization means there is nothing left to do - if keepRunning === false
    //   #3: Any (importer) error ends the importer
    const importerTracker = createTrackingPromise<void>();

    // The remote instance sends a timestamp when it is certain to have sent all hashes created
    // before that time, and when keepRunning is enabled it may send more. Here we keep only the
    // latest and highest remote instance timestamp.
    // INITIALIZE with the value we already have from a previous chum-sync, in case we don't get
    // a new timestamp. This can happen if the exporter is interrupted before being able to
    // finish the full sync.
    let remoteTimestamp = highestRemoteTimestamp;

    // End condition #2 - The very first timestamp is sent after all hashes required for a full
    // synchronization have been sent by the remote. There may be more if keepRunning is true.
    function onTimestampReceived(timestamp: number): void {
        if (timestamp < remoteTimestamp) {
            // The remote has a timestamp problem, it went back in time! We got the previous
            // timestamp after a full sync, any new timestamp after a new full sync has to be
            // newer. Even if access was given to older objects, the timestamp is from the
            // Access objects themselves. Nothing the importer side can do but log it.
            logError(
                new Error(
                    `Remote timestamp is less than what we have: ${timestamp} < ${remoteTimestamp}`
                )
            );
        }

        remoteTimestamp = timestamp;

        // The 2nd condition merely avoids the tiny overhead of calling resolve() more than
        // once, even if that is okay. Micro-optimization...
        if (!keepRunning && timestamp > 0) {
            importerTracker.resolve();
        }
    }

    // End condition #3
    function onDecoupledProcessingError(err: Error): void {
        if (err.name === 'RemoteError') {
            logError(err);
        } else {
            // No logError() here because this happens at the end of this function
            importerTracker.reject(err);
        }
    }

    const RequestFunctions = createRequestFunctions(WebsocketObj.send, WebsocketObj.connId);

    // A second error wrapper function that prevents exceptions from being thrown. This is
    // for fully detached functions started by service functions, whose exceptions would
    // result in "Uncaught error" or an "Unhandled promise rejection" Javascript runtime error.
    const detachedFnErrorWrapper = createNeverFailAsyncErrorWrapper(onDecoupledProcessingError);

    // Create the function that does the actual work of requesting hashes obtained from
    // "accessible objects" events sent by the remote instance's exporter. We create it here for
    // the event handler to create it only once. Inside the event handler a new function would
    // be created each time. The function is run decoupled from the event handler (through
    // setTimeout(..., 0)).
    const processHashesDETACHED = detachedFnErrorWrapper(
        createProcessHashesFn(
            RequestFunctions,
            onTimestampReceived,
            logSavedObject,
            logSavedIdObject,
            logSavedBlob,
            logSavedClob,
            logExists,
            WebsocketObj.connId
        )
    );

    WebsocketObj.addService(MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT, (data: unknown): void => {
        // NETWORK DATA: Needs to be checked before use
        // DECOUPLE the actual processing so that the event handler returns right away. This
        // creates a response websocket message to the event-sending remote instance,
        // resolving its event promise. Our processing should be decoupled from the event.
        setTimeout((): Promise<void> => processHashesDETACHED(data), 0);
    });

    WebsocketObj.addService(MESSAGE_TYPES.ROOT_CHECK, rootCheck);

    // Everything above is set up - the next line actually starts the importer. Tell the remote
    // instance's exporter to start sending us "accessible objects" events.
    MessageBus.send('debug', `[${WebsocketObj.connId}] sendAccessibleRootsEventsRequest`);
    await retry(
        () =>
            RequestFunctions.sendAccessibleRootsEventsRequest({
                lastChumTimestamp: highestRemoteTimestamp,
                keepRunning,
                maxNotificationDelay
            }),
        {delay: 300, retries: 15}
    );

    let importerError: any;

    // This tracking promise lets us wait for one of the end conditions
    try {
        MessageBus.send('log', `[${WebsocketObj.connId}] AWAIT IMPORTER PROMISE`);

        await Promise.race([
            // End condition #1 - This also is the end condition when keepRunning
            // Ignore websocket errors - the parent logs them
            WebsocketObj.promise.then(
                () => {
                    if (importerError === undefined) {
                        logError(new Error('Importer ended because WebsocketObj resolved'));
                    }
                },
                err => {
                    if (importerError === undefined) {
                        logError(
                            new Error(
                                `Importer ended because WebsocketObj rejected: ${String(err)}`
                            )
                        );
                    }
                }
            ),
            importerTracker.promise
        ]);
    } catch (err) {
        // Logging is done here because the caller waits for both importer and exporter and could
        // log only one error if both fail
        logError(new Error(`Importer ended because importerTracker rejected: ${String(err)}`));

        // We still make this a rejected promise because the parent decides whether to write a
        // Chum object based on what it knows from **both** importer and exporter.
        // HOWEVER, we don't want to throw the error yet because whatever recipes we got should
        // be saved first.
        importerError = err;

        MessageBus.send('log', `[${WebsocketObj.connId}] IMPORTER - DONE WITH ERROR`, err);
    } finally {
        MessageBus.send('log', `[${WebsocketObj.connId}] AWAIT IMPORTER PROMISE - DONE`);

        // Cleanup: Disable the event handler. This should not be necessary, but just in case there
        // is an error somewhere, and we continue to get accessible-objects events when we no longer
        // should, this causes an error (for the remote instance's exporter sending the event),
        // while the behavior if we leave the event handler attached is undefined (it would do
        // its normal job, but we don't want that).
        WebsocketObj.removeService(MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT);
    }

    if (importerError) {
        // Received new recipes have been saved, now we can raise the error.
        throw importerError;
    }

    MessageBus.send(
        'log',
        `[${WebsocketObj.connId}] END OF IMPORTER, timestamp: ${remoteTimestamp}`
    );

    return remoteTimestamp;
}
