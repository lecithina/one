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

import type {VersionedObjectCreation, WriteStorageApiObj} from './storage';
import type {
    ChumObj,
    SHA256Hash,
    UnversionedReferenceObj,
    VersionedReferenceObj
} from './object-recipes';
import type {WebsocketPromisifierAPI} from './websocket-promisifier';
import type {ChumProgressReport, TypedWebSocketFunctions} from './chum-base';

// const MessageBus = require('./message-bus.js').create('chum-sync');

const ChumBase = require('./chum-base.js');
const ChumImporter = require('./chum-importer.js');
const ChumExporter = require('./chum-exporter.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const WebsocketPromisifier = require('./websocket-promisifier.js');

/**
 * @private
 * @param {Array.<UnversionedReferenceObj|VersionedReferenceObj>} objects
 * @returns {function(SHA256Hash,SHA256Hash=)}
 */
const createLogSentObjectFn = (
    objects: Array<UnversionedReferenceObj | VersionedReferenceObj>
) => (
    hash: SHA256Hash,
    id?: SHA256Hash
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
 * This function executes a Chum synchronization between two ONE instances and when done stores
 * a new Chum object with a log of what was exchanged.
 * @param {WriteStorageApiObj} WriteStorage Storage API object with write functions
 * @param {Object} options
 * @param {function(ChumProgressReport)} options.reportProgress Callback function to progress
 * reports to caller
 * @param {string} options.commServerUrl The WebSocket URL to connect to the communication server
 * @param {string} options.commServerGroupName The communication server group name
 * @param {string} options.localInstanceName The name of the local ONE instance
 * @param {string} options.remoteInstanceName The name of the remote ONE instance
 * @param {SHA256Hash} options.localPersonIdHash
 * @param {string} options.localPersonSecret
 * @param {SHA256Hash} options.remotePersonIdHash
 * @param {string} options.remotePersonSecret
 * @param {boolean} [options.keepRunning=false] If `true` the Chum importer will tell the other
 * instance's Chum exporter to watch the storage system for new accessible objects and send
 * events back to the importer whenever there are any. In this case both side's importer and
 * exporter will be kept running until stopped explicitly.
 * @param {function(Function):Promise.<undefined>} [options.getStopFunction] Only used (and
 * required!) when `keepRunning=true`. "Ping-pong" function to get the stop() function that can
 * be used to stop non-ending Chum synchronizations from the outside. it's "ping-pong" because
 * we give a function to get a function back (preferable over using a mutable function parameter).
 * @param {boolean} [options.idObjectsLatestOnly=false] See {@link AccessibleObjectsRequestOptions}
 * property of the same name
 * @returns {Promise.<VersionedObjectCreation>} Resolves with the result of storing the new Chum
 * object.
 */
module.exports.createObjects = async function (
    WriteStorage: WriteStorageApiObj,
    {
        reportProgress,
        commServerUrl,
        commServerGroupName,
        chumName,
        localInstanceName,
        remoteInstanceName,
        localPersonIdHash,
        localPersonSecret,
        remotePersonIdHash,
        remotePersonSecret,
        keepRunning = false,
        getStopFunction,
        idObjectsLatestOnly = false
    }: {
        reportProgress: (o: ChumProgressReport) => void,
        commServerUrl: string,
        commServerGroupName: string,
        chumName: string,
        localInstanceName: string,
        remoteInstanceName: string,
        localPersonIdHash: SHA256Hash,
        localPersonSecret: string,
        remotePersonIdHash: SHA256Hash,
        remotePersonSecret: SHA256Hash,
        keepRunning?: boolean,
        getStopFunction?: (() => void) => void,
        idObjectsLatestOnly?: boolean
    }
): Promise<VersionedObjectCreation<ChumObj>> {
    if (keepRunning && typeof getStopFunction !== 'function') {
        throw new Error('Missing parameter getStopFunction (required when keepRunning=true)');
    }

    const ChumObj: ChumObj = {
        type: 'Chum',
        name: chumName,
        instance: [localInstanceName, remoteInstanceName],
        person: [localPersonIdHash, remotePersonIdHash],
        password: [localPersonSecret, remotePersonSecret],
        highestRemoteTimestamp: 0,
        // The importer and exporter are configured below to add their transfers directly to
        // these arrays
        AtoBObjects: [],
        BtoAObjects: [],
        AtoBOther: [],
        BtoAOther: [],
        unacknowledged: null
    };

    try {
        const prevChumObj: ChumObj = await StorageVersionedObjects.getObjectByIdObj(ChumObj);
        // In case we don't get a synchronization and therefore no new highest timestamp
        ChumObj.highestRemoteTimestamp = prevChumObj.highestRemoteTimestamp;
        reportProgress('Found a previous Chum object');
    } catch (err) {
        if (err.name !== 'FileNotFoundError') {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    // These are the services we make available to remote ONE instances. Both importer and
    // exporter offer services.
    const services: Map<number, Function> = new Map();

    let WebsocketObj: WebsocketPromisifierAPI;

    try {
        WebsocketObj = await WebsocketPromisifier.connectAndRegisterServices(
            commServerUrl, commServerGroupName, services.get
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    reportProgress('Connected to instance "' + remoteInstanceName + '"');

    if (typeof getStopFunction === 'function') {
        getStopFunction(WebsocketObj.close);
    }

    const TypedWsApi: TypedWebSocketFunctions = ChumBase.createTypedWebsocketFunctions(WebsocketObj);

    const importerPromise: Promise<number> = ChumImporter.create({
        WriteStorageApiObj: WriteStorage,
        TypedWsApi,
        reportProgress,
        addService: services.set,
        removeService: services.delete,
        logSavedObject: createLogSentObjectFn(ChumObj.AtoBObjects),
        logSavedBlob: createLogSentBlobFn(ChumObj.AtoBOther),
        websocketPromise: WebsocketObj.promise,
        personIdHash: remotePersonIdHash,
        personPasswordHash: remotePersonSecret,
        keepRunning,
        idObjectsLatestOnly
    });

    const exporterPromise: Promise<Set<SHA256Hash>> = ChumExporter.create({
        TypedWsApi,
        reportProgress,
        addService: services.set,
        removeService: services.delete,
        logSentObject: createLogSentObjectFn(ChumObj.BtoAObjects),
        logSentBlob: createLogSentBlobFn(ChumObj.BtoAOther),
        websocketPromise: WebsocketObj.promise,
        localKeepRunningSetting: keepRunning,
        remotePersonId: remotePersonIdHash
    });

    let newChumResult: VersionedObjectCreation<ChumObj>;

    // LONG WAIT: This is where we wait for the entire exchange of files to be over
    try {
        ChumObj.highestRemoteTimestamp = await importerPromise;
        ChumObj.unacknowledged = await exporterPromise;

        newChumResult = await WriteStorage.storeVersionedObject(ChumObj);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    return newChumResult;
};
