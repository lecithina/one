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

import {ExporterService} from './chum-exporter-service.js';
import {createError} from './errors.js';
import {createMessageBus} from './message-bus.js';
import type {BLOB, CLOB, Person} from './recipes.js';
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
export async function createChumExporter(options: ChumExporterOptions): Promise<void> {
    const {WebsocketObj, remotePersonId} = options;

    if (remotePersonId === undefined) {
        throw createError('CE-CCE1');
    }

    const exporterService = new ExporterService(WebsocketObj, remotePersonId);
    exporterService.onError = options.logError;
    exporterService.onBlobSent = options.logSentBlob;
    exporterService.onClobSent = options.logSentClob;
    exporterService.onIdObjectSent = options.logSentIdObject;
    exporterService.onObjectSent = options.logSentObject;

    const finPromise = new Promise<void>(resolve => {
        exporterService.onFin = resolve;
    });

    exporterService.start();

    try {
        MessageBus.send('log', `[${WebsocketObj.connId}] EXPORTER STARTED`);

        const finReceived = await Promise.race([
            finPromise.then(() => true),
            WebsocketObj.promise.catch(ignore => undefined).then(() => false)
        ]);

        MessageBus.send(
            'log',
            `[${WebsocketObj.connId}] EXPORTER ENDED GRACEFULLY: ${finReceived ? 'FIN' : 'CLOSE'}`
        );
    } catch (err) {
        MessageBus.send('log', `[${WebsocketObj.connId}] EXPORTER ENDED WITH ERROR`, err);
    } finally {
        exporterService.stop();
    }
}
