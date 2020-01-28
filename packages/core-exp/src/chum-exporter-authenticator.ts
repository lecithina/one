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
 * @typedef {Function} OnAuthenticatedFn
 */
type OnAuthenticatedFn = (idHash: SHA256IdHash<Person>) => void;

/**
 * Options for Chum's `createOnAuthenticatedFn` function which creates the function called after
 * the remote side has authenticated itself.
 * @typedef {object} ChumOnAuthenticatedOpts
 */
export interface ChumOnAuthenticatedOpts {
    WebsocketObj: WebsocketPromisifierAPI;
    exporterTracker: TrackingPromiseObj<void>;
    authenticationTracker: TrackingPromiseObj<SHA256IdHash<Person>>;
    findObjectsTracker: TrackingPromiseObj<void>;
    exporterStats: ExporterStats;
    logSentObject: (hash: SHA256Hash) => void;
    logSentBlob: (hash: SHA256Hash<BLOB | CLOB>) => void;
    logError: (error: Error) => void;
    localKeepRunningSetting: boolean;
}

import {AnyFunction, BLOB, CLOB, HashTypes, Person, SHA256Hash, SHA256IdHash} from '@OneCoreTypes';
import {MESSAGE_TYPES} from './chum-base';
import {ExporterStats} from './chum-exporter';
import {createFindAccessibleObjects} from './chum-exporter-find-objects';
import {
    createAcknowledgeFn,
    createRunFindAccessibleObjectsFn,
    createSendBlobFn,
    createSendObjectFn,
    createSendRecipeFn
} from './chum-exporter-service-functions';
import {createMessageBus} from './message-bus';
import {createNeverFailAsyncErrorWrapper, createRethrowingAsyncErrorWrapper} from './util/function';
import {TrackingPromiseObj} from './util/promise';
import {WebsocketPromisifierAPI} from './websocket-promisifier';

const MessageBus = createMessageBus('chum-exporter');

/**
 * @static
 * @function
 * @param {object} options - An object with options
 * @param {WebsocketPromisifierAPI} options.WebsocketObj
 * @param {TrackingPromiseObj} options.exporterTracker
 * @param {TrackingPromiseObj} options.authenticationTracker
 * @param {TrackingPromiseObj} options.findObjectsTracker
 * @param {ExporterStats} options.exporterStats
 * @param {function(SHA256Hash)} options.logSentObject
 * @param {function(SHA256Hash)} options.logSentBlob
 * @param {function(Error)} options.logError
 * @param {boolean} options.localKeepRunningSetting
 * @returns {function(SHA256IdHash)} Function that receives the Person ID hash used for
 * authentication and that then removes the authentication service and sets up the actual
 * exporter services
 */
export function createOnAuthenticatedFn({
    WebsocketObj,
    exporterTracker,
    authenticationTracker,
    findObjectsTracker,
    exporterStats,
    logSentObject,
    logSentBlob,
    logError,
    localKeepRunningSetting
}: ChumOnAuthenticatedOpts): OnAuthenticatedFn {
    return function OnAuthenticatedFn(remotePersonIdHash) {
        MessageBus.send('log', 'onAuthenticated: ' + remotePersonIdHash);

        // The remote instance gets only one chance to call the authentication service
        WebsocketObj.removeService(0, MESSAGE_TYPES.AUTHENTICATE);

        // TWO IN ONE (multi-purpose data structure)
        // Declared in this module because it is used by several functions (services). Keys are
        // object hashes, values are boolean, i.e. true or false.
        // 1. The key alone is for the actual core function, to determine if a given hash is
        // accessible (Map's map.has(hash) function is used).
        // 2. The boolean value is set to false initially and indicates whether the remote
        // instance acknowledged processing this hash.
        const accessibleHashes: Map<SHA256Hash<HashTypes>, boolean> = new Map();

        // Returns a boolean indicating whether or not the hash was added
        function addAccessible(hash: SHA256Hash<HashTypes>): boolean {
            // Duplicates are possible because the object graph iterator only prevents duplicates
            // within each graph, but a new iterator is created for each Access[Mutable] object, and
            // the object graphs they point to may overlap
            if (accessibleHashes.has(hash)) {
                return false; // Hash was not added
            }

            accessibleHashes.set(hash, false);
            exporterStats.nrOfAccessible += 1;
            return true; // Hash was added
        }

        function getAccessibleHashStatus(hash: SHA256Hash<HashTypes>): void | boolean {
            return accessibleHashes.get(hash);
        }

        function addUnacknowledged(hash: SHA256Hash<HashTypes>): void {
            exporterStats.sentWaitingForImporterAck.add(hash);
        }

        let iteratorDone = false;
        findObjectsTracker.promise
            .finally(() => {
                iteratorDone = true;
            })
            // findObjectsTracker promise failure is handled elsewhere, but we need to handle
            // rejections of the new Promise created by the finally() method
            .catch(ignore => undefined);

        // The chum-exporter-iterator function collecting accessible hashes and sending them to the
        // remote importer wants to know about acknowledgements and the resulting sizes of the two
        // structures for accessible hashes and for unacknowledged (files were actually sent)
        // hashes.
        const onAckSubscribers: Set<(a: number, b: number) => void> = new Set();

        function subscribeToOnAcknowledgeMsg(fn: (a: number, b: number) => void): void {
            onAckSubscribers.add(fn);
        }

        function onAcknowledgeMsg(hashesAcknowledgedByRemote: Array<SHA256Hash<HashTypes>>): void {
            MessageBus.send(
                'log',
                'onAcknowledgeMsg: [' + hashesAcknowledgedByRemote.join(',') + ']'
            );

            hashesAcknowledgedByRemote.forEach(hash => {
                exporterStats.sentWaitingForImporterAck.delete(hash);
                accessibleHashes.set(hash, true);

                exporterStats.nrOfAcknowledged += 1;

                // Inform subscribers about how many entries there still are
                onAckSubscribers.forEach(fn =>
                    fn(
                        exporterStats.nrOfAccessible - exporterStats.nrOfAcknowledged,
                        exporterStats.sentWaitingForImporterAck.size
                    )
                );
            });

            // End condition #3
            // 1. We stop when a full synchronization has been achieved (keepRunning is false)
            // 2. Storage iteration over all accessible root nodes is finished and all accessible
            //    hashes have been reported to the remote instance via events (iteratorDone)
            // 3. All accessible hashes sent to the remote importer (the hashes, not the files)
            //    were acknowledged by the remote instance (whether transferred or not needed)
            if (
                !localKeepRunningSetting &&
                iteratorDone &&
                exporterStats.nrOfAccessible === exporterStats.nrOfAcknowledged
            ) {
                exporterTracker.resolve();
            }
        }

        // End condition #3
        // Callback for all functions not called from here, but which are exporter functions. It is
        // like a human organisational structure where you are responsible for employees but the
        // work they do is for and controlled by somebody else. We give them this function to also
        // report any problems to us. In our context they work for the customer (the remote
        // instance sending requests to us), but we sure want to remain in control of them overall.
        function onServiceError(err: Error): void {
            // No logError() here because this happens at the end of the create() function which
            // "await"s the promise
            exporterTracker.reject(err);
        }

        // Create an exception-intercepting wrapper function for functions we manage but that
        // are invoked by the remote instance through the websocket-promisifier connection. The
        // actual caller only gets a generic error message, the place where the error must be
        // handled is here, however.
        const serviceFnErrorWrapper = createRethrowingAsyncErrorWrapper(onServiceError);

        function onIteratorError(err: Error): void {
            logError(err);
            // This also rejects the exporterTracker promise (set up in the parent create()
            // function), and since the iterator listens on exporterTracker promise it stops itself.
            findObjectsTracker.reject(err);
        }

        // A second error wrapper function that prevents exceptions from being thrown. This is
        // for fully detached functions started by service functions, whose exceptions would
        // result in "Uncaught error" or an "Unhandled promise rejection" Javascript runtime error.
        const iteratorErrorWrapper = createNeverFailAsyncErrorWrapper(onIteratorError);

        // The main part of the MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST event handler
        // runs decoupled from the actual event handler through setTimeout. Since that means the
        // service function loses control
        const detachedFindAccessibleObjFn = iteratorErrorWrapper(
            createFindAccessibleObjects(
                WebsocketObj,
                addAccessible,
                subscribeToOnAcknowledgeMsg,
                remotePersonIdHash,
                exporterTracker,
                findObjectsTracker,
                logError
            )
        );

        const services: Array<[number, AnyFunction]> = [
            [
                MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST,
                createRunFindAccessibleObjectsFn(
                    detachedFindAccessibleObjFn,
                    localKeepRunningSetting
                )
            ],
            [MESSAGE_TYPES.RECIPE, createSendRecipeFn(logSentObject)],
            [
                MESSAGE_TYPES.GET_OBJECT,
                createSendObjectFn(logSentObject, getAccessibleHashStatus, addUnacknowledged)
            ],
            [
                MESSAGE_TYPES.GET_BLOB,
                createSendBlobFn(logSentBlob, getAccessibleHashStatus, addUnacknowledged)
            ],
            [MESSAGE_TYPES.ACKNOWLEDGE, createAcknowledgeFn(onAcknowledgeMsg)]
        ];

        services.forEach(([id, fn]) => WebsocketObj.addService(0, id, serviceFnErrorWrapper(fn)));

        authenticationTracker.resolve(remotePersonIdHash);
    };
}
