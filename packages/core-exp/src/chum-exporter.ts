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
 * @typedef {object} ChumExporterOptions
 * @property {WebsocketPromisifierAPI} WebsocketObj - Websocket-promisifier API-object
 * @property {function((SHA256Hash)):void} logSentObject - Log ONE object transfers
 * @property {function((SHA256IdHash)):void} logSentIdObject - Log ONE ID object transfers
 * @property {function(SHA256Hash):void} logSentBlob - Log BLOB transfers
 * @property {function(SHA256Hash):void} logSentClob - Log CLOB transfers
 * @property {function(Error):void} logError - Log Errors
 * @property {boolean} localKeepRunningSetting - Keep updating even after a full sync. is done
 * @property {SHA256IdHash} remotePersonId - The ID hash of the owner of the remove instance the
 * chum is exchanging data with
 */
export interface ChumExporterOptions {
    WebsocketObj: WebsocketPromisifierAPI;
    logSentObject: (hash: SHA256Hash) => void;
    logSentIdObject: (hash: SHA256IdHash) => void;
    logSentBlob: (hash: SHA256Hash<BLOB>) => void;
    logSentClob: (hash: SHA256Hash<CLOB>) => void;
    logError: (error: Error) => void;
    localKeepRunningSetting: boolean;
    remotePersonId: SHA256IdHash<Person>;
}

/**
 * @private
 * @typedef {object} ExporterStats
 * @property {Set<SHA256Hash|SHA256IdHash>} sentWaitingForImporterAck - Collect hashes for files we
 * sent and when we get the importer's acknowledgement that they were successfully stored on the
 * remote instance remove them. This Set only contains hashes of objects actually requested by
 * and sent to the remote instance.
 * @property {number} nrOfAccessible - The total number of unique and concrete (i.e. non ID)
 * object hashes found while gathering the hashes of all objects accessible to the remote instance
 * @property {number} nrOfAcknowledged - The total number of hashes acknowledged as "processed" by
 * the remote instance. This should be the same as `nrOfAccessible` at the end of the exchange.
 */
export interface ExporterStats {
    sentWaitingForImporterAck: Set<SHA256Hash<HashTypes> | SHA256IdHash>;
    nrOfAccessible: number;
    nrOfAcknowledged: number;
}

import {
    getAccessibleRootHashes,
    getChildren,
    getChildrenForIdObject,
    isAccessibleBy,
    isIdAccessibleBy
} from './accessManager.js';
import {MESSAGE_TYPES} from './chum-base.js';
import {
    createFindAccessibleRootObjectsFn,
    createSendBlobFn,
    createSendCrdtMetaObjectFn,
    createSendIdObjectFn,
    createSendObjectFn
} from './chum-exporter-service-functions.js';
import {isCrdtTypeName} from './crdt-recipes.js';
import {getCrdtMetaObjectAsMicrodata} from './crdt.js';
import {createError} from './errors.js';
import {createMessageBus} from './message-bus.js';
import {parseHeader} from './microdata-to-object.js';
import type {OneCrdtObjectTypes} from './recipes.js';
import type {OneObjectTypes} from './recipes.js';
import type {BLOB, CLOB, HashTypes, Person} from './recipes.js';
import type {SimpleReadStream} from './storage-base-common.js';
import {readUTF8TextFile} from './system/storage-base.js';
import {createFileReadStream} from './system/storage-streams.js';
import type {AnyFunction} from './util/function.js';
import {createRethrowingAsyncErrorWrapper} from './util/function.js';
import {ID_OBJ_MICRODATA_START, MICRODATA_START} from './util/object.js';
import {createTrackingPromise} from './util/promise.js';
import {isObject} from './util/type-checks-basic.js';
import {ensureHash, ensureIdHash} from './util/type-checks.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';
import type {WebsocketPromisifierAPI} from './websocket-promisifier.js';

const MessageBus = createMessageBus('chum-exporter');

/**
 * Function that creates a Chum exporter instance.
 *
 * ## End conditions
 *
 * 1. Authentication failure
 * 2. Loss of connection (connection error state does not matter)
 * 3. A full synchronization means there is nothing left to do - if keepRunning === false
 * 4. Any error ends the exporter (incl. errors in detached functions)
 *
 * The exporter instance also needs to be aware of some decoupled functions:
 *
 * 1. **Service functions** called by websocket-promisifier. Their caller has only very limited
 *    error handling: All errors are caught and the remote instance only receives a generic
 *    error message. However, it is this module (chum-exporter) that ultimately controls the
 *    services, even if it is not involved in the actual service function invocation. If there
 *    is an error we probably want to stop the exporter since we are in an undefined state that
 *    should be fixed.
 *
 * 2. **Finding accessible hashes** is a service function run in response to a request from the
 *    remote instance, but it only checks the arguments received over the network and then spawns a
 *    decoupled function which runs independent of and for much longer than the service request
 *    function, and therefore has no parent that errors could bubble up to automatically. This
 *    function consists of two parts:
 *    - Find the directly accessible root-level objects, i.e. the ones where an
 *      {@link Access|Access object} exists that points to it granting access for a given
 *      user and/or group,
 *    - For each root-level object iterate over the graph created by its hash links.
 *
 * 3. **Sending accessible hashes events** to the remote instance's importer is another
 *    decoupled function decoupled from the one described above.
 *
 * @static
 * @async
 * @param {ChumExporterOptions} options
 * @returns {Promise<Set<SHA256Hash>>} Returns a promise that resolves with a Set object
 * containing the hashes of objects we sent but did not receive an acknowledgement for, so we
 * don't know if the recipient was able to successfully add them to their storage
 */
export async function createChumExporter(options: ChumExporterOptions): Promise<ExporterStats> {
    const {
        WebsocketObj,
        logSentObject,
        logSentIdObject,
        logSentBlob,
        logSentClob,
        logError,
        localKeepRunningSetting,
        remotePersonId
    } = options;

    if (remotePersonId === undefined) {
        throw createError('CE-CCE1');
    }

    const exporterStats: ExporterStats = {
        sentWaitingForImporterAck: new Set(),
        nrOfAccessible: 0,
        nrOfAcknowledged: 0
    };

    // End condition #3
    // Callback for all functions not called from here, but which are exporter functions. It is
    // like a human organisational structure where you are responsible for employees but the
    // work they do is for and controlled by somebody else. We give them this function to also
    // report any problems to us. In our context they work for the customer, i.e. the remote
    // instance sending requests to us. We want to remain in control of them overall.
    function onServiceError(err: Error): void {
        // ORIGINAL COMMENT
        // No logError() here because this happens at the end of the create() function which
        // "await"s the promise
        // NEW COMMENT
        // Erik proposes not to end the exporter. We have problems with missing transactions, so
        // that we may end up with an (CRDT-able) object written without its metadata object.
        // Current proposal: Let's just continue to run the chum.
        logError(err);
    }

    // Create an exception-intercepting wrapper function for functions we manage but that
    // are invoked by the remote instance through the websocket-promisifier connection. The
    // actual caller only gets a generic error message, the place where the error must be
    // handled is here, however.
    const serviceFnErrorWrapper = createRethrowingAsyncErrorWrapper(onServiceError);

    const services: Array<[number, AnyFunction]> = [
        [
            MESSAGE_TYPES.GET_ACCESSIBLE_ROOTS,
            async (): Promise<string> => {
                MessageBus.send('debug', `[${options.WebsocketObj.connId}] GET_ACCESSIBLE_ROOTS}`);
                return JSON.stringify(getAccessibleRootHashes(remotePersonId));
            }
        ],
        [
            MESSAGE_TYPES.GET_OBJECT_CHILDREN,
            async (hash): Promise<string> => {
                MessageBus.send('debug', `[${options.WebsocketObj.connId}] GET_OBJECT_CHILDREN}`);

                if (!(await isAccessibleBy(remotePersonId, hash))) {
                    throw createError('TBD-CODE4');
                }

                return JSON.stringify(await getChildren(hash));
            }
        ],
        [
            MESSAGE_TYPES.GET_ID_OBJECT_CHILDREN,
            async (idHash): Promise<string> => {
                MessageBus.send(
                    'debug',
                    `[${options.WebsocketObj.connId}] GET_ID_OBJECT_CHILDREN}`
                );

                if (!(await isIdAccessibleBy(remotePersonId, idHash))) {
                    throw createError('TBD-CODE5');
                }

                return JSON.stringify(await getChildrenForIdObject(idHash));
            }
        ],
        [
            MESSAGE_TYPES.GET_OBJECT,
            async (data): Promise<string> => {
                MessageBus.send(
                    'debug',
                    `[${options.WebsocketObj.connId}] SEND-OBJECT: ${JSON.stringify(data)}`
                );

                // RECEIVES NETWORK DATA (type enforced below)
                const hash = ensureHash<OneObjectTypes>(data);

                // TODO: check access
                if (!(await isAccessibleBy(remotePersonId, hash))) {
                    throw createError('CES-SENDO1', {hash});
                }

                const microdata = await readUTF8TextFile(hash);

                if (!microdata.startsWith(MICRODATA_START)) {
                    throw createError('CES-SENDO3', {hash});
                }

                logSentObject(hash);

                return microdata;
            }
        ],
        [
            MESSAGE_TYPES.GET_ID_OBJECT,
            async (data): Promise<string> => {
                MessageBus.send(
                    'debug',
                    `[${options.WebsocketObj.connId}] SEND-ID-OBJECT: ${JSON.stringify(data)}`
                );

                // RECEIVES NETWORK DATA (type enforced below)
                const idHash = ensureIdHash(data);

                // TODO: check access
                if (!(await isIdAccessibleBy(remotePersonId, idHash))) {
                    throw createError('CES-SENDIDO1', {idHash});
                }

                const microdata = await readUTF8TextFile(idHash);

                if (!microdata.startsWith(ID_OBJ_MICRODATA_START)) {
                    throw createError('CES-SENDIDO3');
                }

                logSentIdObject(idHash);

                return microdata;
            }
        ],
        [
            MESSAGE_TYPES.GET_BLOB,
            async (data, encoding): Promise<SimpleReadStream> => {
                MessageBus.send(
                    'debug',
                    `[${options.WebsocketObj.connId}] SEND-BLOB: ${JSON.stringify(data)}`
                );

                // TODO Prevent misuse - no sending of text files as BLOB, no sending of ONE object
                //  microdata (at all)

                // RECEIVES NETWORK DATA
                const hash = ensureHash<BLOB | CLOB>(data);

                // Requests for BLOBs: undefined (normal case)
                // Requests for CLOBs and ONE objects: utf8
                if (encoding !== 'utf8' && encoding !== undefined) {
                    throw createError('CES-SENDB1', {encoding});
                }

                if (!(await isAccessibleBy(remotePersonId, hash))) {
                    throw createError('CES-SENDB2', {hash});
                }

                const stream = createFileReadStream(hash, encoding);

                // This runs in parallel (no "await"): Ignore stream errors, we are only interested in the
                // success event. Stream errors are handled in websocket-request-handler's
                // readStreamHandler, which informs the recipient.
                stream.promise
                    .finally(() => {
                        encoding === 'utf8'
                            ? logSentClob(hash as SHA256Hash<CLOB>)
                            : logSentBlob(hash as SHA256Hash<BLOB>);
                    })
                    // stream promise failure is handled elsewhere, but we need to handle
                    // rejections of the new Promise created by the finally() method
                    .catch((_ignore: any) => undefined);

                return stream;
            }
        ],
        [
            MESSAGE_TYPES.GET_CRDT_META_OBJECT,
            async (data): Promise<string> => {
                MessageBus.send(
                    'debug',
                    `[${options.WebsocketObj.connId}] SEND-CRDT-META-OBJECT: ${JSON.stringify(
                        data
                    )}`
                );

                // RECEIVES NETWORK DATA (type enforced below)
                const hash = ensureHash<OneObjectTypes>(data);

                // TODO: check access
                if (!(await isAccessibleBy(remotePersonId, hash))) {
                    throw createError('CESCM-SENDO1', {hash});
                }

                // Get the type from the file of the crdt object and check that the object is a crdt object.
                const microdata = await readUTF8TextFile(hash);

                if (!microdata.startsWith(MICRODATA_START)) {
                    throw createError('CESCM-SENDO3');
                }

                const type = parseHeader(undefined, {
                    html: microdata,
                    isIdObj: false,
                    position: 0
                });

                if (!isCrdtTypeName(type)) {
                    throw createError('CESCM-SENDO4', {hash});
                }

                // Get the metadata end send it over
                const metadata = await getCrdtMetaObjectAsMicrodata(
                    hash as SHA256Hash<OneCrdtObjectTypes>,
                    type
                );

                logSentObject(metadata.hash);

                return metadata.microdata;
            }
        ]
    ];

    services.forEach(([id, fn]) => WebsocketObj.addService(id, serviceFnErrorWrapper(fn)));

    // STEP #2
    // This tracking promise lets us wait for one of the exporter's end conditions.
    // End conditions #3 and #4 - Success: full sync. done, Failure: Error
    try {
        MessageBus.send('log', `[${WebsocketObj.connId}] AWAIT EXPORTER PROMISE`);
        await WebsocketObj.promise.catch(ignore => undefined);
    } catch (err) {
        MessageBus.send('log', `[${WebsocketObj.connId}] EXPORTER - DONE WITH ERROR`, err);
    } finally {
        MessageBus.send('log', `[${WebsocketObj.connId}] AWAIT EXPORTER PROMISE - DONE`);

        [
            MESSAGE_TYPES.GET_ACCESSIBLE_ROOTS,
            MESSAGE_TYPES.GET_OBJECT,
            MESSAGE_TYPES.GET_BLOB,
            MESSAGE_TYPES.GET_CRDT_META_OBJECT
        ].forEach((id: number): void => WebsocketObj.removeService(id));
    }

    MessageBus.send(
        'debug',
        `[${WebsocketObj.connId}] ` +
            'END OF EXPORTER, statistics:\n' +
            '  nrOfAccessible: ' +
            exporterStats.nrOfAccessible +
            '\n' +
            '  nrOfAcknowledged: ' +
            exporterStats.nrOfAcknowledged +
            '\n' +
            '  sentWaitingForImporterAck: ' +
            JSON.stringify(Array.from(exporterStats.sentWaitingForImporterAck))
    );

    return exporterStats;
}
