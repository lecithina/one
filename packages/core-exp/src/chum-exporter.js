// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license MIT License
 * @version 0.0.1
 */

import type {PersonObj, SHA256Hash} from './object-recipes';
import type {SimpleReadStream} from './storage-base-common';
import type {ChumListOfTransfers} from './chum-base';

/**
 * @typedef {Object} ChumExporterApi
 * @property {function():Promise.<ChumListOfTransfers>} onFinish
 * @property {function():undefined} stop
 */
export type ChumExporterApi = {|
    onFinish: () => Promise<ChumListOfTransfers>,
    stop: () => void
|};

// const MessageBus = require('./message-bus.js').create('chum-exporter');

const MicrodataToObject = require('./microdata-to-object.js');
const StorageBase = require('./system/storage-base.js');
const PromiseHelpers = require('./promise-helpers');
const StorageBaseCommon = require('./storage-base-common.js');
const StorageAccess = require('./storage-access.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const StorageStreams = require('./system/storage-streams.js');
const ObjectHelpers = require('./object-helpers.js');
const ObjectGraphIterator = require('./object-graph-iterator.js');
const ObjectRecipes = require('./object-recipes.js');
const TypeChecks = require('./type-checks.js');
const CryptoHelpers = require('./system/crypto-helpers.js');
const ObjectToMicrodata = require('./object-to-microdata.js');
const Iterator = require('./chum-exporter-iterator.js');

const MESSAGE_TYPES = require('./chum-base.js').MESSAGE_TYPES;

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isHash = TypeChecks.isHash;

// NOTE: ALL PARAMETERS ARE OF TYPE "mixed" - the data comes from the network and needs to be
// checked!

/**
 * This function handles the authentication request of the remote Chum importer instance. If it
 * cannot successfully complete the authentication it returns a rejected promise. Note that as
 * for all exceptions the error message actually sent to the other instance is replaced by a
 * generic one, but on our side we log the real error (message-bus "log" service).
 * @param {function():undefined} onAuthenticated
 * @returns {function(SHA256Hash,SHA256Hash):Promise.<undefined>} Returns a function to handle
 * authentication of the remote Chum importer
 */
const createAuthenticateFn = (
    onAuthenticated: () => void
) => async (
    data: mixed,  // expecting SHA256Hash (Person ID hash)
    passwordHash: mixed  // expecting SHA256Hash (of a password string)
): Promise<void> => {
    // RECEIVES NETWORK DATA
    if (!isHash(data) || !isHash(passwordHash)) {
        throw new TypeError('Bad request: Invalid personIdHash and/or personSecret parameter');
    }

    // For Flow, which does not understand that the above is a type refinement check
    const personIdHash: SHA256Hash = ((data: any): SHA256Hash);

    // Raises an error on failure which we deliberately don't catch here
    const storedPerson: PersonObj = await StorageVersionedObjects.getObjectByIdHash(
        personIdHash, 'Person'
    );

    if (passwordHash !== storedPerson.secret) {
        throw new Error('Cannot authenticate ' + personIdHash);
    }

    onAuthenticated();
};

/**
 * If parameter "keepRunning" is set to true during the lifetime of the websocket
 * connection the Chum exporter will send `ACCESSIBLE_OBJECTS_EVENT` events whenever new objects
 * are created by this instance that are accessible to the connected instance.
 * @private
 * @param {function(SHA256Hash)} addAccessibleHash
 * @param {boolean} keepRunningLocalSetting
 * @param {SHA256Hash} personId
 * @returns {function({since:number,idObjectsLatestOnly:boolean,keepRunning:boolean}):Promise.<undefined>}
 *     Returns an asynchronous function that handles Chum importer requests
 */
const createFindAccessibleObjectsFn = (
    addAccessibleHash: (hash: SHA256Hash) => mixed,
    keepRunningLocalSetting: boolean,
    personId: SHA256Hash
) => async (
    options: mixed
): Promise<void> => {
    // RECEIVES (no) NETWORK DATA
    if (typeof options !== 'object' || options === null) {
        throw new TypeError('Bad request: expected options object');
    }

    // For the options see documentation for type AccessibleObjectsRequestOptions (chum-base)

    const since: number = typeof options.since === 'number' ?
        options.since :
        0;

    const idObjectsLatestOnly: boolean = typeof options.idObjectsLatestOnly === 'boolean' ?
        options.idObjectsLatestOnly :
        false;

    const keepRunning: boolean = typeof options.keepRunning === 'boolean' ?
        options.keepRunning :
        false;

    if (keepRunningLocalSetting !== keepRunning) {
        throw new Error(
            'Local and remote setting for "keepRunning" differ, ' +
            `local: ${String(keepRunningLocalSetting)}/${String(keepRunning)}`
        );
    }

    // While we are connected any new objects created by this instance that are accessible
    // to the remote instance trigger a notification sent to the other instance, which can
    // then decide to download the new object(s).
    if (keepRunning) {
        // TODO ...
    }

    const hashes: Set<SHA256Hash> = await StorageAccess.findAccessibleAccessObjHashes(
        personId,
        since
    );

    hashes.forEach((hash: SHA256Hash) => ObjectGraphIterator.iterate(
        hash,
        () => {
            // TODO Iterator...
        },
        {
            topDown: false,
            idObjectsLatestOnly
        }
    ));
};

/**
 * This function returns a Recipe for objects transferred to another ONE instance via Chum-sync
 * if that instance does not have the recipe for that type of object yet. In this case it first
 * has to get (and locally register) the recipe before it can proceed with the processing of the
 * transferred ONE object.
 * @private
 * @param {function(SHA256Hash):undefined} logSentObject
 * @returns {function(string):string} Returns a function that takes a ONE object type string
 * and returns a ONE Recipe object in microdata form
 */
const createSendRecipeFn = (
    logSentObject: (hash: SHA256Hash) => void
) => (
    type: mixed
): string => {
    // RECEIVES NETWORK DATA
    if (typeof type !== 'string') {
        throw new TypeError('Bad request: Invalid "type" parameter: ' + String(type));
    }

    const microdata = ObjectToMicrodata.convert(
        ObjectRecipes.getRecipe(type)
    );

    // NO ACCESS CHECK: Policy decision - all recipes are accessible to a logged-in user

    logSentObject(
        CryptoHelpers.createCryptoHash(microdata)
    );

    return microdata;
};

/**
 * This function may return <i>any</i> object, including ONE microdata objects, through a read
 * stream. Unlike in sendObjectAsString where we make sure it can only be used to return ONE
 * object microdata, here we don't check that the file really is a BLOB. There is no technical
 * reason to prevent sending a ONE microdata object through a stream, so this should be up to
 * the client. The point of sending ONE objects as strings is that before they are saved their
 * dependencies or possibly their type definition can be obtained and saved first and checks can be
 * performed. BLOBs (actual ones) don't have either and saving the incoming stream always ends
 * in the BLOB object having been created right away on the receiving side.
 * @private
 * @param {function(SHA256Hash):undefined} logSentBlob
 * @param {function(SHA256Hash):boolean} isAccessible
 * @returns {function(SHA256Hash,?'base64'):Promise.<SimpleReadStream>} Returns an asynchronous
 * function that handles a Chum importer's request to send a BLOB as a stream
 */
const createSendBlobFn = (
    logSentBlob: (hash: SHA256Hash) => void,
    isAccessible: (hash: SHA256Hash) => boolean
) => async (
    data: mixed,
    encoding?: mixed
): Promise<SimpleReadStream> => {
    if (!isHash(data)) {
        throw new TypeError('Bad request: Invalid "hash" parameter: ' + JSON.stringify(data));
    }

    // For Flow, which does not understand that the above is a type refinement check
    const hash: SHA256Hash = ((data: any): SHA256Hash);

    if (!isAccessible(hash)) {
        // NOTE: The remote instance will not receive the concrete error message
        throw new Error('Unauthorized');
    }

    if (encoding !== undefined && encoding !== 'base64') {
        throw new TypeError(
            'Bad request: Invalid "encoding" parameter: ' + JSON.stringify(encoding)
        );
    }

    let stream: SimpleReadStream;

    try {
        stream = await StorageStreams.createFileReadStream(hash, encoding);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // This runs in parallel (no "await"): Ignore stream errors, we are only interested in the
    // success event
    stream.promise
    .then(() => logSentBlob(hash))
    .catch(() => undefined);

    return stream;
};


/**
 * ONE microdata objects could be returned through a read stream using the sendBLOB method, or
 * they can be returned as UTF-8 string all at once with this method.
 * The point of sending ONE objects as strings is that before they are saved their
 * dependencies or possibly their type definition can be obtained and saved first and checks can be
 * performed. BLOBs (actual ones) don't have either and saving the incoming stream always ends
 * in the BLOB object having been created right away on the receiving side.
 * @private
 * @param {function(SHA256Hash):undefined} logSentObject
 * @param {function(SHA256Hash):boolean} isAccessible
 * @returns {function(SHA256Hash):Promise.<string>} Returns a function returns an asynchronous
 * function that accepts a SHA-256 hash and returns a promise that resolves with the ONE object
 * microdata string of the ONE object identified by the given SHA-256 hash
 */
const createSendObjectFn = (
    logSentObject: (hash: SHA256Hash, id?: SHA256Hash) => void,
    isAccessible: (hash: SHA256Hash) => boolean
) => async (
    data: mixed
): Promise<string> => {
    if (!isHash(data)) {
        throw new TypeError('Bad request: Invalid "hash" parameter: ' + JSON.stringify(data));
    }

    // For Flow, which does not understand that the above is a type refinement check
    const hash: SHA256Hash = ((data: any): SHA256Hash);

    if (!isAccessible(hash)) {
        // NOTE: The remote instance will not receive the concrete error message
        throw new Error('Unauthorized');
    }

    let microdata: string;

    try {
        microdata = await StorageBase.readUTF8TextFile(hash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (!microdata.startsWith(StorageBaseCommon.MICRODATA_START)) {
        throw new Error('Requested file is not a ONE microdata object');
    }

    // If it is a versioned object we need the ID hash because the transfer log stored in the Chum
    // object will have references

    const isVersioned: boolean = ObjectRecipes.isVersionedObjectType(
        // Extracts the TYPE string from the opening span tag:
        // <span itemscope itemtype="http://gecko.io/TYPE">
        microdata.slice(
            StorageBaseCommon.MICRODATA_START.length,  // from
            microdata.indexOf('">', StorageBaseCommon.MICRODATA_START.length)  // to
        )
    );

    if (isVersioned) {
        logSentObject(
            hash,
            ObjectHelpers.calculateIdHashOfObj(
                MicrodataToObject.convert(microdata)
            )
        );
    } else {
        logSentObject(hash);
    }

    return microdata;
};

/**
 * @private
 * @param {function(SHA256Hash)} removeFromUnacknowledgedList
 * @returns {function(Array.<SHA256Hash>)} Returns a function that expects an array of SHA-256
 * hashes and removes them from the list of un-acknowledged transfers (files we sent). It
 * returns `undefined` when there is no error.
 */
const createAcknowledgeFn = (
    removeFromUnacknowledgedList: (hash: SHA256Hash) => mixed
) => (
    data: mixed
): void => {
    // RECEIVES NETWORK DATA - check that it is an array (hashes are checked on the fly below)
    if (!Array.isArray(data)) {
        throw new TypeError('Expected Array<SHA256Hash>, got ' + JSON.stringify(data));
    }

    data.forEach((item: mixed) =>
        removeFromUnacknowledgedList(
            TypeChecks.ensureHash(item)
        )
    );
};

/**
 * Function that creates a ChumExporter instance. It returns an object with API functions to use
 * the exporter.
 * @param {ChumExporterOptions} options
 * @param {function(number,Function)} options.addService The exporter decides itself which services
 * it offers (initially only authentication), but the caller controls the data structure controlling
 * the services because it also controls the websocket-promisifier that uses it. We get a
 * function to add or remove services.
 * @param {function(number)} options.removeService See description of option parameter `addService`
 * @param {function():undefined} options.onAuthenticated This state change is communicated to the
 * caller, e.g. so that it can start offering event handler services handled by the importer
 * @param {boolean} options.localKeepRunningSetting Compare with the remote request setting
 * @param {SHA256Hash} options.remotePersonId The remote is expected to authenticate with this ID
 * @returns {ChumExporterApi} Returns an object with methods of the Chum exporter instance
 */
module.exports.create = function ({
    addService,
    removeService,
    onAuthenticated,
    localKeepRunningSetting,
    remotePersonId
}: {|
    addService: (id: number, fn: Function) => mixed,
    removeService: (id: number) => mixed,
    onAuthenticated: () => void,
    localKeepRunningSetting: boolean,
    remotePersonId: SHA256Hash
|}): ChumExporterApi {
    const listOfExports: ChumListOfTransfers = {
        objects: [],
        hashes: []
    };

    const accessibleHashes: Set<SHA256Hash> = new Set();

    // Collect hashes for files we sent and when we get the importer's acknowledgement that they
    // were successfully stored on the remote instance remove them
    // TODO include in onFinish promise result
    const unacknowledgedByImporter: Set<SHA256Hash> = new Set();

    const logSentObject = (hash: SHA256Hash, id?: SHA256Hash): void => {
        listOfExports.objects.push(({
            type: 'Reference',
            hash,
            id
        }: any));
        unacknowledgedByImporter.add(hash);
    };

    const logSentBlob = (hash: SHA256Hash): void => {
        listOfExports.hashes.push(hash);
        unacknowledgedByImporter.add(hash);
    };

    let cancelFlag: boolean = false;
    const isCanceled = () => cancelFlag;

    // Create a passive "tracking promise" (see creation function for explanation)
    const {
        promise: onFinishPromise,
        resolve: onFinishPromiseResolve,
        reject: onFinishPromiseReject
    }: {
        promise: Promise<ChumListOfTransfers>,
        resolve: (result: Promise<ChumListOfTransfers> | ChumListOfTransfers) => void,
        reject: (error: any) => void
    } = PromiseHelpers.createTrackingPromise();

    // The parameter is set when this function is called from the "done" handler, i.e. we
    // received the other instance's log of what it successfully imported
    const stop = (): void => {
        cancelFlag = true;

        [
            MESSAGE_TYPES.AUTHENTICATE,
            MESSAGE_TYPES.RECIPE,
            MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST,
            MESSAGE_TYPES.GET_OBJECT,
            MESSAGE_TYPES.GET_BLOB,
            MESSAGE_TYPES.ACKNOWLEDGE,
            MESSAGE_TYPES.DONE
        ]
        .forEach(removeService);

        // If the "done" message handler was called by the remote instance with the list of its
        // successful imports this promise will already have been resolved using that list. It
        // is more authoritative because what the other instance actually saved is more
        // important than what we sent.
        // TODO: Compare the remote and our version of the list
        onFinishPromiseResolve(listOfExports);
    };

    // Initially this is the only service offered by the exporter
    addService(
        MESSAGE_TYPES.AUTHENTICATE,
        createAuthenticateFn(
            (): void => {
                removeService(MESSAGE_TYPES.AUTHENTICATE);

                [
                    [
                        MESSAGE_TYPES.RECIPE,
                        createSendRecipeFn(logSentObject)
                    ],
                    [
                        MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST,
                        createFindAccessibleObjectsFn(
                            accessibleHashes.add,
                            localKeepRunningSetting,
                            remotePersonId
                        )
                    ],
                    [
                        MESSAGE_TYPES.GET_OBJECT,
                        createSendObjectFn(logSentObject, accessibleHashes.has)
                    ],
                    [
                        MESSAGE_TYPES.GET_BLOB,
                        createSendBlobFn(logSentBlob, accessibleHashes.has)
                    ],
                    [
                        MESSAGE_TYPES.ACKNOWLEDGE,
                        createAcknowledgeFn(unacknowledgedByImporter.delete)
                    ],
                    [
                        MESSAGE_TYPES.DONE,
                        stop
                    ]
                ]
                .forEach(([id, fn]: [number, Function]) => addService(id, fn));

                // This gives the caller a chance to add any other services such as event handlers
                // handled by the importer
                onAuthenticated();
            }
        )
    );

    return {
        onFinish: (): Promise<ChumListOfTransfers> => onFinishPromise,
        stop
    };
};
