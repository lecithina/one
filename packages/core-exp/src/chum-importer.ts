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
 * @property {WriteStorageApi} WriteStorage
 * @property {WebsocketPromisifierAPI} WebsocketObj
 * @property {function(SHA256Hash):void} logSavedObject
 * @property {function(SHA256Hash):void} logSavedBlob
 * @property {function(SHA256Hash):void} logError
 * @property {number} [highestRemoteTimestamp=0]
 * @property {boolean} [keepRunning=false]
 * {@link AccessibleObjectsRequestOptions} property of the same name
 * @property {number} [maxNotificationDelay]
 * @property {number} [initialRequestRetryDelay=300]
 * @property {number} [nrOfInitialRequestRetries=15]
 * @property {function(*):void} [eventNotifier] - A function can be supplied that is
 * called to pass events from inside the running chum-sync to the caller.
 */
export interface ChumimporterOptions {
    WriteStorage: WriteStorageApi;
    WebsocketObj: WebsocketPromisifierAPI;
    logSavedObject: (hash: SHA256Hash | SHA256IdHash) => void;
    logSavedBlob: (hash: SHA256Hash<BLOB | CLOB>) => void;
    logError: (err: Error) => void;
    highestRemoteTimestamp?: number;
    keepRunning?: boolean;
    maxNotificationDelay?: number;
    initialRequestRetryDelay?: number;
    nrOfInitialRequestRetries?: number;
    eventNotifier?: ChumSyncOptions['eventNotifier'];
}

/**
 * Type of the function called for incoming websocket "AccessibleObject" event messages
 * @typedef {function(*):Promise<undefined>} ProcessHashesFn
 */
type ProcessHashesFn = (data: unknown) => Promise<void>;

/**
 * Type of the function called for incoming websocket "ExporterEvent" event messages
 * @typedef {function(*):undefined} ProcessExporterEventsFn
 */
type ProcessExporterEventsFn = (data: unknown) => void;

import type {AccessibleObjectsEventData} from './chum-base';
import {isExporterEventObj, MESSAGE_TYPES} from './chum-base';
import type {ImporterRequestFunctions} from './chum-importer-request-functions';
import {createRequestFunctions} from './chum-importer-request-functions';
import type {ChumSyncOptions} from './chum-sync';
import {createError} from './errors';
import {registerRecipes} from './instance';
import {createMessageBus} from './message-bus';
import {BINARY, hasRecipe, UTF8} from './object-recipes';
import type {BLOB, CLOB, Recipe} from './recipes';
import type {WriteStorageApi} from './storage';
import {exists} from './system/storage-base';
import {createNeverFailAsyncErrorWrapper} from './util/function';
import {createTrackingPromise, retry, serializeWithType} from './util/promise';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks';
import {isHash} from './util/type-checks';
import {isFunction, isInteger, isObject, isString} from './util/type-checks-basic';
import type {WebsocketPromisifierAPI} from './websocket-promisifier';

const MessageBus = createMessageBus('chum-importer');

/**
 * Expected data format:
 *
 * ```
 * {
 *   list: [
 *     [hash | idHash, OneObjectTypeNames | 'BLOB' | 'CLOB' | 'ID'],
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
            item => Array.isArray(item) && item.length === 2 && isHash(item[0]) && isString(item[1])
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
 * @param {function(SHA256Hash=):void} onObjectSaved
 * @param {function(SHA256Hash):void} onBlobSaved
 * @returns {function(AccessibleObjectsEventData):Promise<undefined>} Returns a function that
 * returns a promise that never rejects
 */
function createProcessHashesFn(
    RequestFunctions: ImporterRequestFunctions,
    onTimestampReceived: (timestamp: number) => void,
    onObjectSaved: (hash: SHA256Hash | SHA256IdHash) => void,
    onBlobSaved: (hash: SHA256Hash<BLOB | CLOB>) => void
): ProcessHashesFn {
    return async function processHashes(data) {
        const {list, timestamp} = ensureAccessibleObjectsEventData(data);

        MessageBus.send('log', 'Process received hashes ' + JSON.stringify(data));

        // Results not needed because they are logged a) into the Chum object, b) by the Plan
        await Promise.all(
            list.map(async ([objHash, type]) => {
                if (await exists(objHash)) {
                    return;
                }

                if (type === 'ID') {
                    const {idHash} = await RequestFunctions.getIdObject(objHash as SHA256IdHash);
                    onObjectSaved(idHash);
                    return;
                }

                if (type === BINARY) {
                    const {hash} = await RequestFunctions.getBLOB(objHash as SHA256Hash<BLOB>);
                    onBlobSaved(hash);
                    return;
                }

                if (type === UTF8) {
                    const {hash} = await RequestFunctions.getCLOB(objHash as SHA256Hash<CLOB>);
                    onBlobSaved(hash);
                    return;
                }

                if (!hasRecipe(type)) {
                    throw createError('CI-PHFN1', {name: 'UnknownRecipeError', type});
                }

                const {hash} = await RequestFunctions.getObject(objHash as SHA256Hash);

                onObjectSaved(hash);
            })
        );

        // We send an acknowledgement to increase the quality of the data in the remote instance's
        // exporter section of its Chum object transfer log. With the importer's acknowledgement the
        // exporter can be sure files that it sent were successfully imported by the recipient.
        // The exporter knows if we requested the file. There is no need to differentiate between
        // "we already have that file" and real transfers.
        await RequestFunctions.sendAcknowledgement(list.map(([hash]) => hash));

        if (isInteger(timestamp)) {
            // There may still be new events when keepRunning===true, but the first one is received
            // when the initial full synchronization is done.
            onTimestampReceived(timestamp);
        }
    };
}

/**
 * The remote chum-exporter may send several events. For example, there is an event when the
 * initial full sync is complete for the remote side, it sent all accessible hashes it had at
 * the time the chum started to this chum-importer.
 * @private
 * @param {function(*):void} eventNotifier
 * @returns {undefined}
 */
function createExporterEventHandler(
    eventNotifier: NonNullable<ChumSyncOptions['eventNotifier']>
): ProcessExporterEventsFn {
    return (data: unknown): void => {
        if (isExporterEventObj(data)) {
            eventNotifier(data);
        }
    };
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
    WriteStorage,
    WebsocketObj,
    logSavedObject,
    logSavedBlob,
    logError,
    highestRemoteTimestamp = 0,
    keepRunning = false,
    maxNotificationDelay,
    initialRequestRetryDelay = 300,
    nrOfInitialRequestRetries = 15,
    eventNotifier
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
        if (!keepRunning && remoteTimestamp > 0) {
            importerTracker.resolve();
        }
    }

    // End condition #3
    function onDecoupledProcessingError(err: Error): void {
        // No logError() here because this happens at the end of this function
        importerTracker.reject(err);
    }

    const RequestFunctions = createRequestFunctions(WriteStorage, WebsocketObj.send);

    // When we need to retrieve a recipe from the remote it is only registered with the running
    // instance in memory. We collect all recipes and only at the end register them with the
    // Instance object in storage.
    const newRecipes: Recipe[] = [];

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
        createProcessHashesFn(RequestFunctions, onTimestampReceived, logSavedObject, logSavedBlob)
    );

    WebsocketObj.addService(0, MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT, (data: unknown): void => {
        // NETWORK DATA: Needs to be checked before use
        // DECOUPLE the actual processing so that the event handler returns right away. This
        // creates a response websocket message to the event-sending remote instance,
        // resolving its event promise. Our processing should be decoupled from the event.
        setTimeout(
            serializeWithType,
            0,
            // Using a fixed string serializes across all connections, if there is more
            // than one. That's probably desirable depending on the impact of system and
            // network load. For per-connection parallelism we need to add a
            // per-connection string.
            'ACCESSIBLE_OBJECTS_EVENT',
            (): Promise<void> => processHashesDETACHED(data)
        );
    });

    if (isFunction(eventNotifier)) {
        WebsocketObj.addService(
            0,
            MESSAGE_TYPES.EXPORTER_EVENT,
            createExporterEventHandler(eventNotifier)
        );
    }

    // Everything above is set up - the next line actually starts the importer. Tell the remote
    // instance's exporter to start sending us "accessible objects" events.
    MessageBus.send('debug', 'sendAccessibleObjectsEventsRequest');
    await retry(
        () =>
            RequestFunctions.sendAccessibleObjectsEventsRequest({
                createdAfter: highestRemoteTimestamp,
                keepRunning,
                maxNotificationDelay
            }),
        {delay: initialRequestRetryDelay, retries: nrOfInitialRequestRetries}
    );

    let importerError;

    // This tracking promise lets us wait for one of the end conditions
    try {
        MessageBus.send('log', 'AWAIT IMPORTER PROMISE');

        await Promise.race([
            // End condition #1 - This also is the end condition when keepRunning
            // Ignore websocket errors - the parent logs them
            WebsocketObj.promise.catch(ignore => undefined),
            importerTracker.promise
        ]);
    } catch (err) {
        // Logging is done here because the caller waits for both importer and exporter and could
        // log only one error if both fail
        logError(err);

        // We still make this a rejected promise because the parent decides whether to write a
        // Chum object based on what it knows from **both** importer and exporter.
        // HOWEVER, we don't want to throw the error yet because whatever recipes we got should
        // be saved first.
        importerError = err;
    } finally {
        MessageBus.send('log', 'AWAIT IMPORTER PROMISE - DONE');

        // Cleanup: Disable the event handler. This should not be necessary, but just in case there
        // is an error somewhere, and we continue to get accessible-objects events when we no longer
        // should, this causes an error (for the remote instance's exporter sending the event),
        // while the behavior if we leave the event handler attached is undefined (it would do
        // its normal job, but we don't want that).
        WebsocketObj.removeService(0, MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT);
    }

    try {
        await registerRecipes(newRecipes, WriteStorage);
    } catch (err) {
        // Logging is done here because the caller waits for both importer and exporter and could
        // log only one error if both fail
        logError(err);

        // In this "happy path" we can (re)throw errors happening here because there is no other
        // chum-importer error that takes priority
        throw err;
    }

    if (importerError) {
        // Received new recipes have been saved, now we can raise the error.
        throw importerError;
    }

    MessageBus.send('log', 'END OF IMPORTER, timestamp: ' + remoteTimestamp);

    return remoteTimestamp;
}
