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
 * Type of the function called for incoming websocket "AccessibleObject" event messages
 * @typedef {Function} ProcessHashesFn
 */
type ProcessHashesFn = (data: unknown) => Promise<void>;

import {
    BLOB,
    CLOB,
    HashTypes,
    OneVersionedObjectTypes,
    Person,
    Recipe,
    SHA256Hash,
    SHA256IdHash
} from '@OneCoreTypes';
import {AccessibleObjectsEventData, MESSAGE_TYPES} from './chum-base';
import {createRequestFunctions, ImporterRequestFunctions} from './chum-importer-request-functions';
import {createError} from './errors';
import {registerRecipes} from './instance';
import {createMessageBus} from './message-bus';
import {BINARY, hasRecipe, UTF8} from './object-recipes';
import {WriteStorageApi} from './storage';
import {exists} from './system/storage-base';
import {createNeverFailAsyncErrorWrapper} from './util/function';
import {createTrackingPromise, serializeWithType} from './util/promise';
import {ensureArrayOfSHA256Hash, isHash} from './util/type-checks';
import {isNumber, isObject, isString} from './util/type-checks-basic';
import {WebsocketPromisifierAPI} from './websocket-promisifier';

const MessageBus = createMessageBus('chum-importer');

/**
 * @private
 * @type {number}
 */
const MAX_SIMULTANEOUS_REQUESTS = 10;

/**
 * @private
 * @param {*} data - Network data
 * @returns {AccessibleObjectsEventData} Returns the data but now checked and as type
 * {@link AccessibleObjectsEventData} and after ensuring the data has the correct structure
 * @throws {Error}
 */
function ensureAccessibleObjectsEventData(data: unknown): AccessibleObjectsEventData {
    if (
        isObject(data) &&
        (data.timestamp === undefined || isNumber(data.timestamp)) &&
        Array.isArray(data.list) &&
        data.list.every(
            item =>
                Array.isArray(item) &&
                item.length === 3 &&
                isHash(item[0]) &&
                isString(item[1]) &&
                ((item[1] === BINARY && item[2] === null) ||
                    (item[1] === UTF8 && item[2] === null) ||
                    Array.isArray(ensureArrayOfSHA256Hash(item[2])))
        )
    ) {
        return (data as unknown) as AccessibleObjectsEventData;
    }

    throw createError('CI-EAOED1', {data});
}

/**
 * Detached function that obtains files from the remote instance and saves them. Since it is not
 * called by anyone it cannot return anything to a caller - that means it must handle all its
 * errors.
 * @private
 * @param {ImporterRequestFunctions} RequestFunctions
 * @param {function(number)} onTimestampReceived
 * @param {function(SHA256Hash=):undefined} onObjectSaved
 * @param {function(SHA256Hash):undefined} onBlobSaved
 * @param {function(Recipe):undefined} onNewRecipe
 * @returns {function(AccessibleObjectsEventData):Promise<undefined>} Returns a function that
 * returns a promise that never rejects
 */
function createProcessHashesFn(
    RequestFunctions: ImporterRequestFunctions,
    onTimestampReceived: (timestamp: number) => void,
    onObjectSaved: (hash: SHA256Hash) => void,
    onBlobSaved: (hash: SHA256Hash<BLOB | CLOB>) => void,
    onNewRecipe: (recipe: Recipe) => void
): ProcessHashesFn {
    async function fn(data: unknown): Promise<void> {
        const {list, timestamp} = ensureAccessibleObjectsEventData(data);

        MessageBus.send('log', 'Process received hashes ' + JSON.stringify(data));

        const processedHashes: Array<SHA256Hash<HashTypes>> = [];

        while (list.length > 0) {
            // Results not needed because they are logged a) into the Chum object, b) by the Plan
            // SERIAL EXECUTION in constant small steps - no use issuing too much I/O
            processedHashes.push(
                // eslint-disable-next-line no-await-in-loop
                ...(await Promise.all(
                    list
                        .splice(-MAX_SIMULTANEOUS_REQUESTS)
                        .map(async ([objHash, type, idRefDependencies]) => {
                            if (await exists(objHash)) {
                                return objHash;
                            }

                            if (type === BINARY) {
                                const {hash} = await RequestFunctions.getBLOB(
                                    objHash as SHA256Hash<BLOB>
                                );
                                onBlobSaved(hash);
                                return hash;
                            }

                            if (type === UTF8) {
                                const {hash} = await RequestFunctions.getCLOB(
                                    objHash as SHA256Hash<CLOB>
                                );
                                onBlobSaved(hash);
                                return hash;
                            }

                            if (!hasRecipe(type)) {
                                const {obj, hash} = await RequestFunctions.getRecipe(type);
                                onObjectSaved(hash);
                                onNewRecipe(obj);
                            }

                            // "idRefDependencies" cannot be null, ensureAccessibleObjectsEventData()
                            // ensures null is only allowed when type is BINARY or UTF8
                            const {hash} = await RequestFunctions.getObject(
                                objHash as SHA256Hash,
                                idRefDependencies as Array<SHA256Hash<OneVersionedObjectTypes>>
                            );

                            onObjectSaved(hash);

                            return hash;
                        })
                ))
            );
        }

        // We send an acknowledgement to increase the quality of the data in the remote instance's
        // exporter section of its Chum object transfer log. With the importer's acknowledgement the
        // exporter can be sure files that it sent were successfully imported by the recipient.
        // The exporter knows if we requested the file. There is no need to differentiate between
        // "we already have that file" and real transfers.
        await RequestFunctions.sendAcknowledgement(processedHashes);

        if (isNumber(timestamp)) {
            // There may still be new events when keepRunning===true, but the first one is received
            // when the initial full synchronization is done.
            onTimestampReceived(timestamp);
        }
    }

    return function ProcessHashesFn(data) {
        return serializeWithType('ChumImporterProcessHashes', () => fn(data));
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
 * @param {object} options - An object with options
 * @param {WriteStorageApi} options.WriteStorage
 * @param {WebsocketPromisifierAPI} options.WebsocketObj
 * @param {function(SHA256Hash)} options.logSavedObject
 * @param {function(SHA256Hash)} options.logSavedBlob
 * @param {function(SHA256Hash)} options.logError
 * @param {SHA256Hash} options.personForAuthAtRemote
 * @param {number} [options.highestRemoteTimestamp=0]
 * @param {boolean} [options.keepRunning=false]
 * @param {boolean} [options.idObjectsLatestOnly=false] - See
 * {@link AccessibleObjectsRequestOptions} property of the same name
 * @param {number} [options.maxNotificationDelay]
 * @returns {Promise<number>} Returns the time on the remote instance as milliseconds since
 * 1/1/1970 timestamp before which we have all top level accessible objects
 */
export async function createChumImporter({
    WriteStorage,
    WebsocketObj,
    logSavedObject,
    logSavedBlob,
    logError,
    personForAuthAtRemote,
    secretForAuthAtRemote,
    highestRemoteTimestamp = 0,
    keepRunning = false,
    idObjectsLatestOnly = false,
    maxNotificationDelay
}: {
    WriteStorage: WriteStorageApi;
    WebsocketObj: WebsocketPromisifierAPI;
    logSavedObject: (hash: SHA256Hash) => void;
    logSavedBlob: (hash: SHA256Hash<BLOB | CLOB>) => void;
    logError: (err: Error) => void;
    personForAuthAtRemote: SHA256IdHash<Person>;
    secretForAuthAtRemote: SHA256Hash<any>;
    highestRemoteTimestamp?: number;
    keepRunning?: boolean;
    idObjectsLatestOnly?: boolean;
    maxNotificationDelay?: number;
}): Promise<number> {
    // Used to wait for the end condition of the importer. It depends on the asynchronously running
    // processing function, which is an event handler and cannot be used directly for this "async"
    // (promise based) importer main function.
    // All stop conditions for the importer are realized through this promise:
    //   #1: Loss of connection ends the importer (connection error state does not matter)
    //   #2: A full synchronization means there is nothing left to do - if keepRunning === false
    //   #3: Any (importer) error ends the importer
    const importerTracker = createTrackingPromise<void>();

    // The remote instance sends a timestamp when it is sure to have sent all hashes created
    // before that time, and when keepRunning is enabled it may send more over time. Here we
    // keep only the latest and highest remote instance timestamp.
    let remoteTimestamp = 0;

    // End condition #2 - The very first timestamp is sent after all hashes required for a full
    // synchronization have been sent by the remote. There may be more if keepRunning is true.
    function onTimestampReceived(timestamp: number): void {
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

    MessageBus.send(
        'log',
        `SENT: Authenticate as ${personForAuthAtRemote} with ${secretForAuthAtRemote}`
    );

    // This throws an error if authentication fails (we don't get an exact reason)
    await RequestFunctions.sendAuthenticationRequest(personForAuthAtRemote, secretForAuthAtRemote);

    MessageBus.send('log', 'DONE: Authenticate as ' + personForAuthAtRemote);

    // When we need to retrieve a recipe from the remote it is only registered with the running
    // instance in memory. We collect all recipes and only at the end register them with the
    // Instance object in storage.
    const newRecipes: Recipe[] = [];

    function logNewRecipe(newRecipe: Recipe): void {
        // Transfers are memoized, so we don't get duplicate network transfers, but we may still
        // get duplicate results here. It's probably not worth adding a separate Set() structure
        // with just the recipe.name strings for faster checks - duplicates can only occur
        // until the recipe has been added to the runtime, i.e. while waiting for the first
        // transfer.
        if (!newRecipes.some((recipe: Recipe): boolean => recipe.name === newRecipe.name)) {
            newRecipes.push(newRecipe);
        }
    }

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
            logSavedBlob,
            logNewRecipe
        )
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

    // Everything above is setup - the next line actually starts the importer. Tell the remote
    // instance's exporter to start sending us "accessible objects" events.
    await RequestFunctions.sendAccessibleObjectsEventsRequest({
        createdAfter: highestRemoteTimestamp,
        idObjectsLatestOnly,
        keepRunning,
        maxNotificationDelay
    });

    let importerError;

    // This tracking promise lets us wait for one of the end conditions
    try {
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

        // We still make this a rejected promise because the parent decides whether or not to
        // write a Chum object based on what it knows from **both** importer and exporter.
        // HOWEVER, we don't want to throw the error yet because whatever recipes we got should
        // be saved first.
        importerError = err;
    } finally {
        // Cleanup: Disable the event handler. This should not be necessary, but just in case there
        // is an error somewhere and we continue to get accessible-objects events when we no longer
        // should, this causes an error (for the remote instance's exporter sending the event),
        // while the behavior if we leave the event handler attached is undefined (it would do
        // its normal job but we don't want that).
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
