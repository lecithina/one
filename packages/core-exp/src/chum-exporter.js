// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license MIT License
 * @version 0.0.1
 */

import type {OneObjectTypes, PersonObj, SHA256Hash} from './object-recipes';
import type {SimpleReadStream} from './storage-base-common';
import type {LinkedObjectsList} from './object-helpers';
import type {WebsocketPromiseValue, WebsocketPromisifierAPI} from './websocket-promisifier';
import type {TrackingPromise} from './promise-helpers';

const ChumBase = require('./chum-base.js');
const CryptoHelpers = require('./system/crypto-helpers.js');
// const ChumExporterIterator = require('./chum-exporter-iterator.js');
const MessageBus = require('./message-bus.js').create('chum-exporter');
const ObjectGraphIterator = require('./object-graph-iterator.js');
const ObjectHelpers = require('./object-helpers.js');
const ObjectRecipes = require('./object-recipes.js');
const ObjectToMicrodata = require('./object-to-microdata.js');
const PromiseHelpers = require('./promise-helpers.js');
const StorageAccess = require('./storage-access.js');
const StorageBase = require('./system/storage-base.js');
const StorageStreams = require('./system/storage-streams.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const TypeChecks = require('./type-checks.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isHash = TypeChecks.isHash;
const isObject = TypeChecks.isObject;

const MESSAGE_TYPES = ChumBase.MESSAGE_TYPES;

/**
 * Execute a network service function and catch its errors. The caller of the function is
 * the websocket-promisifier, which when it gets a rejected promise returns a generic error
 * message to the remote instance. We create a T-pipe like mechanism to also send the error
 * to the main exporter function's promise, which in turn is used to inform the overall Chum
 * parent module that a service requested by the remote instance had a problem.
 *
 * Three steps (in different places:
 * #1 ONE TIME: The onError callback is provided (you get a new function for step 2). Since this
 *    step is performed only once you get one partially applied function back that can now be
 *    used for all service functions. NOTE: Instead of this callback we could inject the data
 *    structures used by that callback and add its code to the final step #3 wrap-function.
 *    However, the function is more flexible when things change! It's better to inject functions
 *    rather than data structures - flexibility, information hiding, responsibilities of
 *    code remain in their respective lexical scope, etc.
 * #2 MANY TIMES: The service function that is to be watched for errors (but otherwise not
 *    influenced) is provided. This yields a wrapped service function that functions just like
 *    an unwrapped one, except that errors are transparently also sent to the `onError` function
 *    provided in step #1, which changes the overall state of the exporter. Note that without
 *    the wrapper we would have no way to know of errors, since the service functions are called
 *    by the websocket-promisifier.
 * #3 MANY MANY(!) TIMES: The respective wrapped service function is called each time the remote
 *    instance makes a request to our instance's Chum exporter.
 *
 * @param {function(Error)} onError
 * @returns {function(Function):function(*):Promise<*>}
 */
const createErrorWrapper = (
    onError: (Error) => void
) => (
    fn: Function
) => async (
    ...args
): Promise<mixed> => {
    try {
        // The silly-looking "await" enables the try/catch for the promise
        return await fn(...args);
    } catch (err) {
        err.stack += (new Error()).stack;
        onError(err);
        throw err;
    }
};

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
    // No need to check "passwordHash" because we compare it to the secret
    const personIdHash: SHA256Hash = TypeChecks.ensureHash(data);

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
 * @param {SHA256Hash} personId
 * @param {number} since
 * @param {boolean} idObjectsLatestOnly
 * @returns {Promise<void>}
 */
const findAccessibleObjects = async (
    personId: SHA256Hash,
    since: number,
    idObjectsLatestOnly: boolean
): Promise<void> => {
    // Map of Access object hashes and their respective creation timestamp. The timestamps are
    // used to find the timestamp that after synchronization has finished is going to indicate
    // the cutoff timestamp for future synchronizations because we already exchanged everything
    // created before the given date-time
    const accessible: Map<SHA256Hash, number> = await StorageAccess.findAccessibleAccessObjHashes(
        personId,
        since
    );

    accessible.forEach((timestamp: number, hash: SHA256Hash) => ObjectGraphIterator.iterate(
        hash,
        async (obj: OneObjectTypes, links: LinkedObjectsList) => {
            // TODO
            // PromiseHelpers.serializeWithType('Storage.read', ...);
        },
        {
            topDown: false,
            idObjectsLatestOnly
        }
    ));

};

/**
 * If parameter "keepRunning" is set to true the Chum exporter will send `ACCESSIBLE_OBJECTS_EVENT`
 * events whenever new objects are created by this instance that are accessible to the connected
 * instance during the lifetime of the websocket connection.
 * @private
 * @param {function(SHA256Hash,SHA256Hash=)} addAccessibleHash
 * @param {boolean} keepRunningLocalSetting
 * @param {SHA256Hash} personId
 * @returns {function({AccessibleObjectsRequestOptions}):number} Returns a function that handles
 * Chum importer requests
 */
const createFindAccessibleObjectsFn = (
    addAccessibleHash: (hash: SHA256Hash, idHash: ?SHA256Hash) => mixed,
    keepRunningLocalSetting: boolean,
    personId: SHA256Hash
) => (
    options: mixed
): number => {
    // RECEIVES NETWORK DATA
    if (!isObject(options)) {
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

    // DECOUPLE and run independently after this function ends.
    // WE NEED TO HANDLE ERRORS of the decoupled function.
    setTimeout(
        () =>
            findAccessibleObjects(personId, since, idObjectsLatestOnly)
            .catch((err: Error): void =>
                void 0  // ...'Error while trying to find accessible objects'
            ),
        0
    );

    // This is going to be the cutoff timestamp stored in the remote instance's Chum object for the
    // next synchronization: Provided this instance's clock does not jump around, the remote
    // instance can be sure to have all objects made accessible before right now.
    return Date.now();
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

    // Recipe: unversioned object (no ID hash)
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
 * @param {function(SHA256Hash)} addToUnacknowledgedList
 * @returns {function(SHA256Hash,?'base64'):Promise.<SimpleReadStream>} Returns an asynchronous
 * function that handles a Chum importer's request to send a BLOB as a stream
 */
const createSendBlobFn = (
    logSentBlob: (hash: SHA256Hash) => void,
    isAccessible: (hash: SHA256Hash) => boolean,
    addToUnacknowledgedList: (hash: SHA256Hash) => mixed
) => async (
    data: mixed,
    encoding?: mixed
): Promise<SimpleReadStream> => {
    // RECEIVES NETWORK DATA
    const hash: SHA256Hash = TypeChecks.ensureHash(data);

    if (encoding !== undefined && encoding !== 'base64') {
        throw new TypeError(
            'Bad request: Invalid "encoding" parameter: ' + JSON.stringify(encoding)
        );
    }

    if (!isAccessible(hash)) {
        // NOTE: The remote instance will not receive the concrete error message
        throw new Error('Unauthorized');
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
    .then(() => {
        logSentBlob(hash);
        addToUnacknowledgedList(hash);
    })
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
 * @param {function(SHA256Hash):?SHA256Hash} getIdHash
 * @param {function(SHA256Hash)} addToUnacknowledgedList
 * @returns {function(SHA256Hash):Promise.<string>} Returns a function returns an asynchronous
 * function that accepts a SHA-256 hash and returns a promise that resolves with the ONE object
 * microdata string of the ONE object identified by the given SHA-256 hash
 */
const createSendObjectFn = (
    logSentObject: (hash: SHA256Hash, id: ?SHA256Hash) => void,
    isAccessible: (hash: SHA256Hash) => boolean,
    getIdHash: (hash: SHA256Hash) => ?SHA256Hash,
    addToUnacknowledgedList: (hash: SHA256Hash) => mixed
) => async (
    data: mixed
): Promise<string> => {
    // RECEIVES NETWORK DATA
    const hash: SHA256Hash = TypeChecks.ensureHash(data);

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

    if (!microdata.startsWith(ObjectHelpers.MICRODATA_START)) {
        throw new Error('Requested file is not a ONE microdata object');
    }

    logSentObject(
        hash,
        getIdHash(hash)  // undefined if hash is of an unversioned object
    );

    addToUnacknowledgedList(hash);

    return microdata;
};

/**
 *
 * @param {*} data Network data expected to be of format Array<SHA256Hash>
 * @returns {Array<SHA256Hash>} Returns the data now confirmed to be of type Array of SHA256Hash
 * @throws {TypeError}
 */
const ensureArrayOfSHA256Hash = function (data: mixed): Array<SHA256Hash> {
    if (Array.isArray(data) && data.every(item => isHash(item))) {
        return ((data: any): Array<SHA256Hash>);
    }

    throw new TypeError('Expected Array<{hash,boolean}>, got ' + JSON.stringify(data));
};

/**
 * Returns a function bound to instance methods that expects an array of SHA-256 hashes indicating
 * that the file was received and saved by the importer, and then removes them from the list of
 * un-acknowledged transfers (files we sent) as well as from the list of accessible hashes. It
 * returns `undefined` when there is no error.
 *
 * NOTE: The remote importer sends a list of <i>all</i> hashes that it received from us
 * (exporter) as accessible, whether it actually needed them or not. We know which files where
 * requested since the list of unacknowledged files is built responding to actual transfer requests.
 *
 * The purpose of the removal from the sent-and-unacknowledged-hashes list is obvious.
 *
 * The purpose of the removal from the accessible-hashes-hashes list is to limit the potential
 * size of that list by removing entries that are no longer needed. Once a hash has been
 * acknowledged by the remote Chum importer we expect it to not issue another request for that
 * hash, so whether the remote instance transferred the file or not does not matter.
 * @private
 * @param {function(SHA256Hash)} removeFromUnacknowledgedList
 * @param {function(SHA256Hash)} removeFromAccessibleList
 * @returns {function(Array.<SHA256Hash>)} Returns a function that handles ACKNOWLEDGE requests
 */
const createAcknowledgeFn = (
    removeFromUnacknowledgedList: (hash: SHA256Hash) => mixed,
    removeFromAccessibleList: (hash: SHA256Hash) => mixed
) => (
    data: mixed
): void => {
    // RECEIVES NETWORK DATA - check that it is an array of SHA256Hash
    ensureArrayOfSHA256Hash(data).forEach((hash: SHA256Hash) => {
        removeFromUnacknowledgedList(hash);
        removeFromAccessibleList(hash);
    });
};

/**
 * Function that creates a Chum exporter instance.
 * @param {ChumExporterOptions} options
 * @param {WebsocketPromisifierAPI} options.WebsocketObj
 * @param {function(number,Function)} options.addService The exporter decides itself which services
 * it offers (initially only authentication), but the caller controls the data structure controlling
 * the services because it also controls the websocket-promisifier that uses it. We get a
 * function to add or remove services.
 * @param {function(number)} options.removeService See description of `addService`
 * @param {function(SHA256Hash,SHA256Hash=)} logSentObject Log ONE objects
 * @param {function(SHA256Hash)} logSentBlob Log BLOBs and CLOBs
 * @param {PromiseWebsocketPromiseValue} websocketPromise Promise of the websocket that
 * resolves or rejects when the websocket is closed
 * @param {boolean} options.localKeepRunningSetting Compare with the remote request setting
 * @param {SHA256Hash} options.remotePersonId The remote is expected to authenticate with this ID
 * @returns {Promise.<Set.<SHA256Hash>>} Returns a promise that resolves with a Set object
 * containing the hashes of objects we sent but did not receive an acknowledgement for, so we
 * don't know if the recipient was able to successfully add them to their storage
 */
module.exports.create = async function ({
    WebsocketObj,
    addService,
    removeService,
    logSentObject,
    logSentBlob,
    websocketPromise,
    localKeepRunningSetting,
    remotePersonId
}: {|
    WebsocketObj: WebsocketPromisifierAPI,
    addService: (id: number, fn: Function) => void,
    removeService: (id: number) => void,
    logSentObject: (hash: SHA256Hash, idHash: ?SHA256Hash) => void,
    logSentBlob: (hash: SHA256Hash) => void,
    websocketPromise: Promise<WebsocketPromiseValue>,
    localKeepRunningSetting: boolean,
    remotePersonId: SHA256Hash
|}): Promise<Set<SHA256Hash>> {
    // Used to wait for the end condition of the exporter. All stop conditions for the importer
    // are realized through this promise:
    //   #1: Loss of connection ends the exporter (connection error state does not matter)
    //   #2: A full synchronization means there is nothing left to do - if keepRunning === false
    //   #3: Any (exporter) error ends the exporter
    const exporterPromise: TrackingPromise<void> = PromiseHelpers.createTrackingPromise();

    // End conditions #1 - This also is the end condition when keepRunning === true
    websocketPromise
    .catch(ignore => undefined)
    .then(() => exporterPromise.resolve());

    // End condition #2
    // First: Storage iteration over all accessible root nodes is finished
    // Next: All accessible hashes have been reported to the remote instance via events
    // Last: All accessible hashes were acknowledged by the remote instance (transferred or not)
    const onFullSyncDone = (): void => {
        if (!localKeepRunningSetting) {
            exporterPromise.resolve();
        }
    };

    // End condition #3
    const errorWrapper: (Function) => Function = createErrorWrapper(
        (err: Error): void => {
            MessageBus.send('error', err);
            exporterPromise.reject(err);
        }
    );

    // Declared here because it is used by several functions (services). Keys are object hashes,
    // values are ID hashes if the hash is for a versioned object, undefined if it is a hash of
    // an unversioned object or a BLOB.
    const accessibleHashes: Map<SHA256Hash, ?SHA256Hash> = new Map();

    // Collect hashes for files we sent and when we get the importer's acknowledgement that
    // they were successfully stored on the remote instance remove them. This Set only contains
    // hashes of objects actually requested by and sent to the remote instance.
    const unacknowledgedByImporter: Set<SHA256Hash> = new Set();

    const onAuthenticated = (): void => {
        removeService(MESSAGE_TYPES.AUTHENTICATE);

        [
            [
                MESSAGE_TYPES.RECIPE,
                createSendRecipeFn(logSentObject)
            ],
            [
                MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST,
                createFindAccessibleObjectsFn(
                    accessibleHashes.set,
                    localKeepRunningSetting,
                    remotePersonId
                )
            ],
            [
                MESSAGE_TYPES.GET_OBJECT,
                createSendObjectFn(
                    logSentObject,
                    accessibleHashes.has,
                    accessibleHashes.get,
                    unacknowledgedByImporter.add
                )
            ],
            [
                MESSAGE_TYPES.GET_BLOB,
                createSendBlobFn(logSentBlob, accessibleHashes.has, unacknowledgedByImporter.add)
            ],
            [
                MESSAGE_TYPES.ACKNOWLEDGE,
                createAcknowledgeFn(unacknowledgedByImporter.delete, accessibleHashes.delete)
            ]
        ]
        .forEach(([id, fn]: [number, Function]) => addService(id, errorWrapper(fn)));
    };

    // Make these services available top the websocket connection managed by the parent module
    // Initially this is the only service offered by the exporter (saves us from adding code to
    // each function that requires authentication to have happened)
    addService(
        MESSAGE_TYPES.AUTHENTICATE,
        createAuthenticateFn(onAuthenticated)
    );

    await exporterPromise;

    [
        MESSAGE_TYPES.AUTHENTICATE,
        MESSAGE_TYPES.RECIPE,
        MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST,
        MESSAGE_TYPES.GET_OBJECT,
        MESSAGE_TYPES.GET_BLOB,
        MESSAGE_TYPES.ACKNOWLEDGE
    ].forEach(removeService);

    // TODO clean up: stop all activities, like accessible object events

    return unacknowledgedByImporter;
};
