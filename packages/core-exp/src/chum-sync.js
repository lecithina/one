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
import type {ChumExporterValue} from './chum-exporter';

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

const ChumBase = require('./chum-base.js');
const ChumImporter = require('./chum-importer.js');
const ChumExporter = require('./chum-exporter.js');
const ChumExporterServiceFunctions = require('./chum-exporter-service-functions.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const WebsocketPromisifier = require('./websocket-promisifier.js');

const MESSAGE_TYPES = ChumBase.MESSAGE_TYPES;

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

    const ChumObj: ChumObj = {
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
        unacknowledged: null
    };

    try {
        const prevChumObj: ChumObj = await StorageVersionedObjects.getObjectByIdObj(ChumObj);
        // In case we don't get a synchronization and therefore no new highest timestamp
        ChumObj.highestRemoteTimestamp = prevChumObj.highestRemoteTimestamp;
    } catch (err) {
        if (err.name !== 'FileNotFoundError') {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    // These are the services we make available to remote ONE instances. Both importer and
    // exporter offer services.
    const services: Map<number, Function> = new Map();

    const getService = (id: number): ?Function => services.get(id);
    const addService = (id: number, fn: Function): void => void services.set(id, fn);
    const removeService = (id: number): void => void services.delete(id);

    let WebsocketObj: WebsocketPromisifierAPI;

    addService(
        MESSAGE_TYPES.AUTHENTICATE,
        serviceFnErrorWrapper(
            ChumExporterServiceFunctions.authenticate
        )
    );

    try {
        WebsocketObj = await WebsocketPromisifier.connectAndRegisterServices({
            WriteStorage,
            commServerUrl,
            commServerGroupName,
            getServiceById: getService
        });
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (typeof getStopFunction === 'function') {
        getStopFunction(WebsocketObj.close);
    }

    if (typeof getStatisticsObj === 'function') {
        getStatisticsObj(WebsocketObj.stats);
    }

    // The exporter is created first so that the authentication service is available
    // TODO Check if that fixes the issue in testing when no auth service exists
    const exporterPromise: Promise<ChumExporterValue> = ChumExporter.create({
        WebsocketObj,
        addService,
        removeService,
        logSentObject: createLogSentObjectFn(ChumObj.BtoAObjects),
        logSentBlob: createLogSentBlobFn(ChumObj.BtoAOther),
        websocketPromise: WebsocketObj.promise,
        localKeepRunningSetting: keepRunning
    });

    const importerPromise: Promise<number> = ChumImporter.create({
        WriteStorage,
        WebsocketObj,
        addService,
        removeService,
        logSavedObject: createLogSentObjectFn(ChumObj.AtoBObjects),
        logSavedBlob: createLogSentBlobFn(ChumObj.AtoBOther),
        websocketPromise: WebsocketObj.promise,
        personIdForAuthAtRemote,
        secretForAuthAtRemote,
        highestRemoteTimestamp: ChumObj.highestRemoteTimestamp,
        keepRunning,
        idObjectsLatestOnly
    });

    let newChumResult: VersionedObjectCreation<ChumObj>;

    // LONG WAIT: This is where we wait for the entire exchange of files to be over
    try {
        const highestRemoteTimestamp: number = await importerPromise;
        const {unacknowledged, personIdUsedByRemote}: ChumExporterValue = await exporterPromise;

        ChumObj.highestRemoteTimestamp = highestRemoteTimestamp;
        ChumObj.unacknowledged = unacknowledged;
        ChumObj.person[1] = personIdUsedByRemote;
    } catch (err) {
        // TODO We probably don't want to throw on all errors, maybe some errors should be
        // "expected" and part of Chum creation?
        err.stack += (new Error()).stack;
        throw err;
    } finally {
        // We want this written even if importer or exporter fail
        newChumResult = await WriteStorage.storeVersionedObject(ChumObj);
    }

    return newChumResult;
};
