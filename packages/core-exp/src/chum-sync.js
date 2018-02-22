// @flow
'use strict';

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
 * object, any new versions written while the synchronization is running <i>may</i> be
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
 * synchronizing any objects as they become available <i>and accessible</i>. Only when the
 * synchronization is explicitly ended are the final Chum log objects written by both sides. It
 * will not lose any relevant writes because immediately after the initial calculation of
 * accessible Access objects (which point to the accessible objects) the code starts watching
 * what ONE objects are written and, if relevant, adds them to the transfer list and also
 * informs the synchronizing ONE instance.
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH & Maximilian Wisgickl 2018
 * @license MIT License
 * @version 0.0.1
 */

import type {VersionedObjectCreation, WriteStorageApi} from './storage';
import type {
    ChumObj,
    SHA256Hash,
    UnversionedReferenceObj,
    VersionedReferenceObj
} from './object-recipes';
import type {WebsocketPromisifierAPI, WebsocketStatistics} from './websocket-promisifier';

/**
 * @global
 * @typedef {Object} ChumSyncOptions
 * @property {string} commServerUrl Websocket URL of the communication server
 * @property {string} commServerGroupName Name of the group for the communication server
 * @property {string} chumName Name of the Chum
 * @property {string} localInstanceName Name of local instance
 * @property {string} remoteInstanceName Name of remote instance
 * @property {SHA256Hash} personIdForAuthAtRemote Person ID hash to use to authenticate to remote
 * @property {SHA256Hash} secretForAuthAtRemote Secret to use to authenticate to remote
 * @property {boolean} [keepRunning=false] The connection remains until stopped explicitly
 * @property {function(function())} [getStopFunction] Obtain function to stop Chum synchronization
 * @property {boolean} [idObjectsLatestOnly=false] See {@link AccessibleObjectsRequestOptions}
 */
export type ChumSyncOptions = {|
    commServerUrl: string,
    commServerGroupName: string,
    chumName: string,
    localInstanceName: string,
    remoteInstanceName: string,
    personIdForAuthAtRemote: SHA256Hash,
    secretForAuthAtRemote: SHA256Hash,
    keepRunning?: boolean,
    getStopFunction?: (() => void) => void,
    getStatisticsObj?: ($ReadOnly<WebsocketStatistics>) => void,
    idObjectsLatestOnly?: boolean
|};

// const MessageBus = require('./message-bus.js').create('chum-sync');

const ChumImporter = require('./chum-importer.js');
const ChumExporter = require('./chum-exporter.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const TypeChecks = require('./type-checks.js');
const WebsocketPromisifier = require('./websocket-promisifier.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isHash = TypeChecks.isHash;

/**
 * @private
 * @param {Array.<UnversionedReferenceObj|VersionedReferenceObj>} objects
 * @returns {function(SHA256Hash,?SHA256Hash)}
 */
const createLogSentObjectFn = (
    objects: Array<UnversionedReferenceObj | VersionedReferenceObj>
) => (
    hash: SHA256Hash,
    id: ?SHA256Hash
): void => {
    objects.push(({
        type: 'Reference',
        hash,
        id
    }: any));
};

/**
 * @private
 * @param {Array.<SHA256Hash>} hashes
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
const nrOfTotalLoggedTransfers = (chumObj: ChumObj): number => {
    return [
        'AtoBObjects',
        'BtoAObjects',
        'AtoBOther',
        'BtoAOther'
    ].reduce(
        (sum: number, prop: string): number => sum + chumObj[prop].length,
        0  // Initial value
    );
};

/**
 * This function executes a Chum synchronization between two ONE instances and when done stores
 * a new Chum object with a log of what was exchanged.
 * @param {WriteStorageApi} WriteStorage Storage API object with write functions
 * @param {ChumSyncOptions} options
 * @returns {Promise.<VersionedObjectCreation>} Resolves with the result of storing the new Chum
 * object.
 */
module.exports.createObjects = async function (
    WriteStorage: WriteStorageApi,
    {
        commServerUrl,
        commServerGroupName,
        chumName,
        localInstanceName,
        remoteInstanceName,
        personIdForAuthAtRemote,
        secretForAuthAtRemote,
        keepRunning = false,
        getStopFunction,
        getStatisticsObj,
        idObjectsLatestOnly = false
    }: ChumSyncOptions
): Promise<VersionedObjectCreation<ChumObj>> {
    if (keepRunning && typeof getStopFunction !== 'function') {
        throw new Error('Missing parameter getStopFunction (required when keepRunning=true)');
    }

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
        const prevChumObj: ChumObj = await StorageVersionedObjects.getObjectByIdObj(chumObj);
        // In case we don't get a synchronization and therefore no new highest timestamp
        chumObj.highestRemoteTimestamp = prevChumObj.highestRemoteTimestamp;
    } catch (err) {
        if (err.name !== 'FileNotFoundError') {
            err.stack += (new Error()).stack;
            chumObj.errors.push(err);
            throw err;
        }
    }

    // These are the services we make available to remote ONE instances. Both importer and
    // exporter offer services.
    const services: Map<number, Function> = new Map();

    const getService = (id: number): ?Function => services.get(id);
    const addService = (id: number, fn: Function): void => void services.set(id, fn);
    const removeService = (id: number): void => void services.delete(id);

    let websocketObj: WebsocketPromisifierAPI;

    try {
        // The authentication service should be made available even before the connection to
        // eliminate any delay between connection (the websocket-promisifier promise resolves
        // when we are connected to the remote instance) and the remote instance attempting
        // authentication (in testing we only have a tiny delay and we want to close that hole
        // altogether even if it should not have practical significance due to the real world
        // always having a delay). AUTH SERVICE FUNCTION CREATION AND REGISTRATION IS
        // SYNCHRONOUS during creation of the promise for this value, so it will be done before
        // the next step.
        const authenticationPromise: Promise<SHA256Hash> = ChumExporter.authentication(addService);

        websocketObj = await WebsocketPromisifier.connectAndRegisterServices({
            WriteStorage,
            commServerUrl,
            commServerGroupName,
            getServiceById: getService
        });

        chumObj.person[1] = await authenticationPromise;
    } catch (err) {
        err.stack += (new Error()).stack;
        chumObj.errors.push(err);
        throw err;
    }

    if (typeof getStopFunction === 'function') {
        getStopFunction(websocketObj.close);
    }

    if (typeof getStatisticsObj === 'function') {
        getStatisticsObj(websocketObj.stats);
    }

    // LONG WAIT: This is where we wait for the entire exchange of files to be over, end conditions:
    // 1. Loss of connection ends both importer and exporter (error state does not matter)
    // 2. A full synchronization means there is nothing left to do - if keepRunning === false
    // 3. Any error ends the exporter (incl. errors in detached functions)
    try {
        const [unacknowledged, highestRemoteTimestamp] = await Promise.all([
            isHash(chumObj.person[1]) ?
                ChumExporter.create({
                    WebsocketObj: websocketObj,
                    remotePersonIdHash: chumObj.person[1],
                    addService,
                    removeService,
                    logSentObject: createLogSentObjectFn(chumObj.BtoAObjects),
                    logSentBlob: createLogSentBlobFn(chumObj.BtoAOther),
                    logError: chumObj.errors.push,
                    localKeepRunningSetting: keepRunning
                }) :
                Promise.reject(
                    new Error('Authorization did not provide a Person ID hash, exporter disabled')
                ),

            ChumImporter.create({
                WriteStorage,
                WebsocketObj: websocketObj,
                addService,
                removeService,
                logSavedObject: createLogSentObjectFn(chumObj.AtoBObjects),
                logSavedBlob: createLogSentBlobFn(chumObj.AtoBOther),
                logError: chumObj.errors.push,
                personIdForAuthAtRemote,
                secretForAuthAtRemote,
                highestRemoteTimestamp: chumObj.highestRemoteTimestamp,
                keepRunning,
                idObjectsLatestOnly
            })
        ]);

        chumObj.highestRemoteTimestamp = highestRemoteTimestamp;
        chumObj.unacknowledged = unacknowledged;
    } catch (err) {
        // DESIGN DECISION
        // If nothing was transferred yet we don't bother writing a Chum object. As soon as
        // something was transferred we have to log it though, i.e. we write a Chum object and
        // log the error inside of it instead of throwing the error. After all, _some_ exchange
        // took place, that is not a total error.
        if (nrOfTotalLoggedTransfers(chumObj) === 0) {
            throw err;
        } else {
            chumObj.errors.push(err);
        }
    }

    // If it is not close yet, close it. We expect to need this for the case when keepRunning is
    // false and we complete a full synchronization on both sides, i.e. both exporter and
    // importer are done (their promises resolved but the websocket connection still is there).
    // This function is synchronous, its possibly asynchronous effect is reflected by the
    // websocket connection's tracking promise.
    websocketObj.close();

    try {
        chumObj.statistics = await websocketObj.promise;
    } catch (err) {
        // Websocket errors are websocket close codes other than CLOSE_EVENT.NORMAL and
        // CLOSE_EVENT.PARTNER_DISCONNECT (defined in websocket-promisifier.js). Both importer and
        // exporter ignore websocket error state, they only care about that the connection was
        // closed. That means we have to treat errors here (by logging them in the Chum object).
        // There is no action, we don't really care much why a connection was closed, the
        // synchronization attempts to do what it can and when it's over it's over. We assume the
        // connection _always_ is unreliable to begin with.
        chumObj.errors.push(err);
    }

    try {
        // The silly-looking "await" enables the try/catch for the promise
        return await WriteStorage.storeVersionedObject(chumObj);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};
