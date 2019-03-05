// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH & Maximilian Wisgickl 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * This modules connects two ONE instances and synchronizes (transfers) all objects accessible
 * by one instance to the other. The exchange is bidirectional. When the synchronization is
 * finished a {@link ChumObj|Chum object} is written by both sides with a log of the exchange.
 *
 * ## Limitations
 *
 * Changes to group memberships performed while a Chum is active are ignored. The Chum uses the
 * group memberships it finds when the exchange is initialized.
 *
 * Writes to storage while a synchronization is running may or may not influence it depending on
 * mode and on timing. For example, in mode "keepRunning = false" (see below) the list of all
 * {@link AccessObj|Access objects} accessible by the given person (by ID hash) are calculated
 * at the start. If an Access object is for an ID hash, i.e. for all versions of a versioned
 * object, any new versions written while the synchronization is running *may* be
 * transferred (or not) depending on if the object was written before that particular object
 * was transferred or after. In mode "keepRunning = true" it will be transferred for certain if
 * the write occurs before the synchronization is explicitly ended.
 *
 * ## keepRunning = false
 *
 * The Chum synchronizes all currently accessible objects and then exits.
 *
 * Note that there is no locking, the behavior if the application continues to write to storage
 * depends on what it writes and on timing, if it modifies access settings that would be
 * relevant to the currently connected remote ONE instance. We do not wish to disable (or queue)
 * all write requests while a synchronization is running, since this may take quite a long time.
 * We also don't want to incur the cost of checking if any writes are relevant. We think it is
 * easy (easier, cheaper) for the application to be programmed in such a way that continued
 * writing to ONE storage while an exchange is running has no undesirable consequences.
 *
 * ## keepRunning = true
 *
 * The Chum performs a full synchronization and then keeps the connection open and keeps
 * synchronizing any objects as they become available _and accessible_. Only when the
 * synchronization is explicitly ended are the final Chum log objects written by both sides. It
 * will not lose any relevant writes because immediately after the initial calculation of
 * accessible Access[Mutable] objects (which point to the accessible objects) the code starts
 * watching what ONE objects are written and, if relevant, adds them to the collection of
 * accessible hashes mixed with those found through the originally started full synchronization.
 *
 * While there is no sharp distinction between objects (hashes) found through the request for a
 * full synchronization and those found while watching new objects being written there is a "full
 * synchronization achieved" status. It is achieved when the objects reachable through all
 * {@link AccessObj|Access[Mutable] objects} found initially (not through monitoring ongoing
 * storage writes) have all been processed (hashes collected, sent to the remote instance,
 * processed and then acknowledged by the remote instance). It significant because there is a
 * timestamp given to the remote instance when it makes its request. "Full synchronization"
 * means that all objects accessible at that point have been processed. The timestamp can then
 * be used by the remote instance to only ask for objects created after that timestamp.
 *
 * @module
 */

import type {MessageBusObj} from './message-bus.js';
import type {VersionedObjectResult, WriteStorageApi} from './storage.js';
import type {ChumObj, ReferenceObj} from './core-types.js';
import type {WebsocketPromisifierAPI, WebsocketStatistics} from './websocket-promisifier.js';
import type {ExporterStats} from './chum-exporter.js';

/**
 * @typedef {Object} ChumSyncOptions
 * @property {string} commServerUrl - Websocket URL of the communication server
 * @property {string} commServerGroupName - Name of the group for the communication server
 * @property {number} [connectTimeout=120000] - Default:120 seconds
 * @property {string} chumName - Name of the Chum
 * @property {string} localInstanceName - Name of local instance
 * @property {string} remoteInstanceName - Name of remote instance
 * @property {SHA256Hash} personIdForAuthAtRemote - Person ID hash to use to authenticate to remote
 * @property {SHA256Hash} secretForAuthAtRemote - Secret to use to authenticate to remote
 * @property {boolean} [keepRunning=false] - The connection remains until stopped explicitly
 * @property {number} maxNotificationDelay - When `keepRunning` is true and the full
 * synchronization is over, what should be the maximum delay between new accessible objects
 * being created and notification events sent to us? The remote instance is going to collect all
 * new accessible hashes and only sends them after waiting this amount of milliseconds. If there
 * are a lot of new hashes, exceeding a hard-coded threshold, it sends them right away though.
 * If you require fast notifications about rare new-accessible-object events you can set the
 * delay low (*1 ms is the minimum*), if it is not urgent you can set the delay higher and let
 * the remote exporter accumulate more hashes. The delay does not have to be higher than a few
 * seconds, because it will make less and less of a difference very quickly with increasing values.
 * @property {function(function())} [getStopFunction] Obtain function to stop Chum synchronization
 * @property {boolean} [idObjectsLatestOnly=false] See {@link AccessibleObjectsRequestOptions}
 */
export type ChumSyncOptions = {|
    commServerUrl: string,
    commServerGroupName: string,
    connectTimeout?: number,
    chumName: string,
    localInstanceName: string,
    remoteInstanceName: string,
    personIdForAuthAtRemote: SHA256Hash,
    secretForAuthAtRemote: SHA256Hash,
    keepRunning?: boolean,
    maxNotificationDelay?: number,
    getStopFunction?: (() => void) => void,
    getStatisticsObj?: ($ReadOnly<WebsocketStatistics>) => void,
    idObjectsLatestOnly?: boolean
|};

import {createChumImporter} from './chum-importer.js';
import {createChumExporter} from './chum-exporter.js';
import {createMessageBus} from './message-bus.js';
import {getObjectByIdObj} from './storage-versioned-objects.js';
import {createWebsocketPromisifier} from './websocket-promisifier.js';

const MessageBus: MessageBusObj = createMessageBus('chum-sync');

/**
 * Creates a function that lets importer and exporter and their submodules log received and sent
 * ONE objects directly to the prepared Chum object. There only are regular references since ID
 * references in objects cause the transfer of the actual object versions. The transfers need to be
 * added as "Reference" links in order to get reverse maps written from the linked objects back to
 * the Chum object.
 * @private
 * @param {Array<ReferenceObj>} objects
 * @returns {function(SHA256Hash)}
 */
const createLogSentObjectFn = (
    objects: Array<ReferenceObj>
) => (
    hash: SHA256Hash
): void => {
    objects.push({
        type: 'Reference',
        hash
    });
};

/**
 * Creates a function that lets importer and exporter and their submodules log received and sent
 * BLOBs directly to the prepared Chum object.
 * @private
 * @param {Array<SHA256Hash>} hashes
 * @returns {function(SHA256Hash)}
 */
const createLogSentBlobFn = (
    hashes: Array<SHA256Hash>
) => (
    hash: SHA256Hash
): void => {
    hashes.push(hash);
};

/**
 * @private
 * @param {ChumObj} chumObj
 * @returns {number} Returns total number of transfers logged in the Chum object
 */
function nrOfTotalLoggedTransfers (chumObj: $ReadOnly<ChumObj>): number {
    return ['AtoBObjects', 'BtoAObjects', 'AtoBOther', 'BtoAOther'].reduce(
        (sum: number, prop: string): number => sum + chumObj[prop].length,
        0  // Initial value
    );
}

/**
 * **Must be called through a Plan.**
 *
 * This function executes a Chum synchronization between two ONE instances and when done stores
 * a new Chum object with a log of what was exchanged.
 * @static
 * @async
 * @param {WriteStorageApi} WriteStorage - Storage API object with write functions
 * @param {ChumSyncOptions} options
 * @returns {Promise<VersionedObjectResult>} Resolves with the result of storing the new Chum
 * object.
 */
async function createObjects (
    WriteStorage: WriteStorageApi,
    {
        commServerUrl,
        commServerGroupName,
        connectTimeout = 120000,
        chumName,
        localInstanceName,
        remoteInstanceName,
        personIdForAuthAtRemote,
        secretForAuthAtRemote,
        keepRunning = false,
        maxNotificationDelay,
        getStopFunction,
        getStatisticsObj,
        idObjectsLatestOnly = false
    }: ChumSyncOptions
): Promise<VersionedObjectResult<ChumObj>> {
    if (keepRunning && typeof getStopFunction !== 'function') {
        throw new Error('Missing parameter getStopFunction (required when keepRunning=true)');
    }

    MessageBus.send(
        'log',
        'CHUM SYNC START, local: ' + localInstanceName + ', remote: ' + remoteInstanceName
    );

    const chumObj: ChumObj = {
        type: 'Chum',
        name: chumName,
        instance: [localInstanceName, remoteInstanceName],
        person: [personIdForAuthAtRemote, undefined],
        highestRemoteTimestamp: 0,
        // The importer and exporter are configured below to add their transfers directly to
        // these arrays
        AtoBObjects: [],
        BtoAObjects: [],
        AtoBOther: [],
        BtoAOther: [],
        unacknowledged: undefined,
        statistics: undefined,
        errors: []
    };

    try {
        const {obj: prevChumObj}: VersionedObjectResult<ChumObj> =
            await getObjectByIdObj(chumObj);

        // In case we don't get a synchronization and therefore no new highest timestamp
        chumObj.highestRemoteTimestamp = prevChumObj.highestRemoteTimestamp;
    } catch (err) {
        if (err.name !== 'FileNotFoundError') {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    const websocketObj: WebsocketPromisifierAPI = createWebsocketPromisifier(WriteStorage);

    // TRICK: Allows exports from inside this module during its runtime to allow limited
    // interaction of the caller with this Plan-module. ONE object creating modules called
    // through a Plan usually only take parameters and then return their result.
    // This allows the caller of this module to control one of its stop conditions (when
    // keepRunning=true) and read-only access to continuously updated statistics.
    if (typeof getStopFunction === 'function') {
        getStopFunction(websocketObj.close);
    }

    if (typeof getStatisticsObj === 'function') {
        getStatisticsObj(websocketObj.stats);
    }

    // FOR FINDING CODE ISSUES: When the logError function is called and the Chum was already
    // written we lose the error.
    let chumEnded: boolean = false;

    // If any stored data was already exchanged letting the entire Chum object creation fail is
    // counterproductive since we would lose the log of the exchange entirely. That is why
    // errors are logged and the Chum object creation is allowed to go ahead in that case.
    const logError = (err: Error): void => {
        if (chumEnded) {
            // _Somebody_ should notice this asynchronously thrown uncaught error. This can only
            // mean there is a code logic error.
            return MessageBus.send('error', 'Received Error after Chum ended', err);
        }

        chumObj.errors.push(err);
    };

    // Result of the authentication service. The reason we want to get this right away instead
    // of letting the exporter return it at the end is in case of an error in the exporter
    // between now and then we already have that piece of data.
    const logRemotePersonIdHash = (idHash: SHA256Hash): void => {
        chumObj.person[1] = idHash;
    };

    // NO WAITING, just promise creation. This makes the authentication service available.
    // THIS NEEDS TO HAPPEN BEFORE WE CONNECT to guarantee that the authentication service is
    // available already without even the slightest delay.
    const exporterPromise: Promise<ExporterStats> = createChumExporter({
        WebsocketObj: websocketObj,
        logRemotePersonIdHash,
        logSentObject: createLogSentObjectFn(chumObj.BtoAObjects),
        logSentBlob: createLogSentBlobFn(chumObj.BtoAOther),
        logError,
        localKeepRunningSetting: keepRunning
    });

    try {
        // Waits until both ONE instances are connected to the communication server and ready to
        // talk to one another immediately. As long as we are the only one connected to the
        // communication server because the other party is not there yet the promise remains
        // unresolved.
        await websocketObj.connect(commServerUrl, commServerGroupName, connectTimeout);
    } catch (err) {
        err.stack += (new Error()).stack;
        chumObj.errors.push(err);
        throw err;
    }

    const importerPromise: Promise<number> = createChumImporter({
        WriteStorage,
        WebsocketObj: websocketObj,
        logSavedObject: createLogSentObjectFn(chumObj.AtoBObjects),
        logSavedBlob: createLogSentBlobFn(chumObj.AtoBOther),
        logError,
        personIdForAuthAtRemote,
        secretForAuthAtRemote,
        highestRemoteTimestamp: chumObj.highestRemoteTimestamp,
        keepRunning,
        idObjectsLatestOnly,
        maxNotificationDelay
    });

    // LONG WAIT: This is where we wait for the exchange of files to be over; end conditions are:
    // 1. Loss of connection ends both importer and exporter (error state does not matter)
    // 2. A full synchronization of both importer and exporter means there is nothing left to do
    //    if keepRunning === false
    // 3. Any error independently ends (only) importer or exporter (incl. errors in detached
    //    functions)
    try {
        const [exporterStats, highestRemoteTimestamp] = await Promise.all([
            exporterPromise,
            importerPromise
        ]);

        chumObj.highestRemoteTimestamp = highestRemoteTimestamp;
        chumObj.unacknowledged = exporterStats.sentWaitingForImporterAck;
    } catch (err) {
        // For callbacks called after this point by still running asynchronous code
        chumEnded = true;

        // POLICY DECISION
        // If nothing was transferred yet we don't bother writing a Chum object. As soon as
        // something was transferred we have to log it though, i.e. we write a Chum object and
        // log the error inside of it instead of throwing the error. After all, _some_ exchange
        // took place, that is not a total error.
        if (nrOfTotalLoggedTransfers(chumObj) === 0) {
            throw err;
        }
        // No logging of errors in the Chum object - importer and exporter already did that.
        // Logging here would only log the first error coming from either the importer or the
        // exporter but not both, if they both fail.
    } finally {
        MessageBus.send('log', 'ALMOST END of chum-sync, closing websocket');

        // If it is not closed yet, close it. We expect to need this for the case when
        // keepRunning is false and we complete a full synchronization on both sides, i.e. both
        // exporter and importer are done (their promises resolved but the websocket connection
        // still is there). This function is synchronous, its possibly asynchronous effect is
        // reflected by the websocket connection's tracking promise.
        websocketObj.close();

        try {
            chumObj.statistics = await websocketObj.promise;
        } catch (err) {
            // Websocket errors are websocket close codes other than CLOSE_CODES.NORMAL and
            // CLOSE_CODES.PARTNER_DISCONNECT (defined in websocket-promisifier.js). Both importer
            // and exporter ignore websocket error state, they only care about that the connection
            // was closed. That means we have to treat errors here (by logging them in the Chum
            // object). There is no action, we don't really care much why a connection was closed,
            // the synchronization attempts to do what it can and when it's over it's over. We
            // assume the connection _always_ is unreliable to begin with.
            chumObj.errors.push(err);
        }
    }

    try {
        MessageBus.send(
            'log', 'END of chum-sync, writing new Chum object: ' + JSON.stringify(chumObj)
        );

        chumEnded = true;

        // The "await" enables the try/catch for the promise
        return await WriteStorage.storeVersionedObject(chumObj);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
}

export {createObjects};
