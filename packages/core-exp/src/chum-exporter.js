// @flow
'use strict';

/**
 * This module provides a number of function-generating functions. The generated functions will be
 * called by other (remote) ONE instances through WebSocket connections (see module
 * {@link module:websocket-promisifier|websocket-promisifier}. Code importing this module must
 * provide the context and call the generator functions to get the actual Chum-exporter
 * functions providing export services.
 *
 * The functions will be bound to a specific websocket connection. Initially only the
 * authentication function should be available. Only after successful authentication should the
 * other functions be made available on that same websocket, now bound to the specific Person ID
 * hash the remote ONE instance used for authentication.
 *
 * @module
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH & Maximilian Wisgickl 2017
 * @license MIT License
 * @version 0.0.1
 */

import type {PersonObj, SHA256Hash} from './object-recipes';
import type {SimpleReadStream} from './storage-base-common';
import type {ChumListOfTransfers} from './chum-base';

/**
 * @typedef {Object} ChumExporterApi
 * @property {function(number,Function):undefined} setEventHandler If the communication partner
 * sends a message that is not treated as a request but as an event then we don't handle it in
 * this module. We instead allow the caller of this module (chum-sync) to set event handlers for
 * those types of messages. If the Chum Exporter instance receives
 * @property {function(number):Function} getService This function is given to the websocket
 * promisifier instance to find the appropriate function for incoming requests.
 * @property {function():ChumListOfTransfers} done
 */
export type ChumExporterApi = {|
    setEventHandler: (id: number, fn: Function) => void,
    getService: (id: number) => ?Function,
    stop: () => ChumListOfTransfers
|};

/**
 * Manually constructed execution context for the functions called to provide the Chum exporter
 * services.
 * @private
 * @typedef {Object} ContextObj
 * @property {SHA256Hash} authenticatedPersonId
 * @property {Set.<SHA256Hash>} accessibleHashes
 * @property {Set.<SHA256Hash>} sentFilesLog The chum-sync partner is supposed to tell us at the
 * end which files it successfully received. This is because if we used the list of files we
 * sent there may be errors on the remote preventing it from saving them, or any other
 * decisions, e.g. made by user intervention, that they decide not to keep a file that was
 * transferred during the sync. Since we don't want to completely rely on what the sync partner
 * tells us we still keep our own log though.
 * @property {function():undefined} stop Set the "cancel" Flag to true to signal to any running
 * asynchronous functions to stop
 * @property {function():boolean} isCanceled Initially the flag is set to `false`. When it is
 * `true` all running promises are rejected and no new downloads are started.
 */
type ContextObj = {|
    accessibleHashes: Set<SHA256Hash>,
    sentFilesLog: Set<SHA256Hash>,
    authenticatedId: () => SHA256Hash,
    stop: () => void,
    isCanceled: () => boolean
|};

// const MessageBus = require('./message-bus.js').create('chum-exporter');

const StorageBase = require('./system/storage-base.js');
const StorageBaseCommon = require('./storage-base-common.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const StorageStreams = require('./system/storage-streams.js');
const ObjectRecipes = require('./object-recipes.js');
const TypeChecks = require('./type-checks.js');
const CryptoHelpers = require('./system/crypto-helpers.js');
const ObjectToMicrodata = require('./object-to-microdata.js');

const MESSAGE_TYPES = require('./chum-base.js').MESSAGE_TYPES;

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isHash = TypeChecks.isHash;
const isReferenceObject = TypeChecks.isReferenceObject;


// NOTE: ALL PARAMETERS ARE OF TYPE "mixed" - the data comes from the network and needs to be
// checked!


/**
 * This function handles the authentication request of the remote Chum importer instance. If it
 * cannot successfully complete the authentication it returns a rejected promise. Note that as
 * for all exceptions the error message actually sent to the other instance is replaced by a
 * generic one, but on our side we log the real error (message-bus "log" service).
 * @private
 * @param {ContextObj} context
 * @param {function(SHA256Hash):undefined} onAuthenticated
 * @param {*} data NETWORK DATA - expecting a Person ID hash
 * @param {*} personSecret NETWORK DATA - expecting SHA256Hash of a password string
 * @returns {Promise.<undefined>}
 */
const authenticate = async function (
    context: $ReadOnly<ContextObj>,
    onAuthenticated: (personId: SHA256Hash) => void,
    data: mixed,  // expecting SHA256Hash (Person ID hash)
    personSecret: mixed  // expecting SHA256Hash (of a password string)
): Promise<void> {
    // RECEIVES NETWORK DATA
    if (!isHash(data) || !isHash(personSecret)) {
        throw new TypeError('Bad request: Invalid personIdHash and/or personSecret parameter');
    }

    // For Flow, which does not understand that the above is a type refinement check
    const personIdHash: SHA256Hash = ((data: any): SHA256Hash);

    // Raises an error on failure which we deliberately don't catch here
    const storedPerson: PersonObj = await StorageVersionedObjects.getObjectByIdHash(
        personIdHash, 'Person'
    );

    if (personSecret !== storedPerson.secret) {
        throw new Error('Cannot authenticate ' + personIdHash);
    }

    // Switches the available service handlers from "authentication" (only) to "all services
    // except authentication"
    onAuthenticated(personIdHash);
};

/**
 * If parameter "keepRunning" is set to true during the lifetime of the websocket
 * connection the Chum exporter will send `ACCESSIBLE_OBJECTS_EVENT` events whenever new objects
 * are created by this instance that are accessible to the connected instance.
 * @private
 * @param {ContextObj} context
 * @param {*} options NETWORK DATA - expecting AccessibleObjectsRequestOptions
 * @returns {Promise.<undefined>} Returns a promise that resolves with `undefined`
 */
const accessibleObjectsEventsRequest = async function (
    context: $ReadOnly<ContextObj>,
    options: mixed
): Promise<void> {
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

    // While we are connected any new objects created by this instance that are accessible
    // to the remote instance trigger a notification sent to the other instance, which can
    // then decide to download the new object(s).
    if (keepRunning) {
        // ...
    }

    // await StorageAccess.findAccessibleAccessObjHashes(personIdHash, since);
};

/**
 * This function returns a Recipe for objects transferred to another ONE instance via Chum-sync
 * if that instance does not have the recipe for that type of object yet. In this case it first
 * has to get (and locally register) the recipe before it can proceed with the processing of the
 * transferred ONE object.
 * @private
 * @param {ContextObj} context
 * @param {*} type NETWORK DATA - expecting a ONE object type string
 * @returns {string} Returns a ONE "Recipe" object in microdata string format
 */
const getRecipe = function (
    context: $ReadOnly<ContextObj>,
    type: mixed
): string {
    // RECEIVES NETWORK DATA
    if (typeof type !== 'string') {
        throw new TypeError('Bad request: Invalid "type" parameter: ' + String(type));
    }

    const microdata = ObjectToMicrodata.convert(
        ObjectRecipes.getRecipe(type)
    );

    context.sentFilesLog.add(CryptoHelpers.createCryptoHash(microdata));

    return microdata;
};

/**
 * This function may return <i>any</i> object, including ONE microdata objects, through a read
 * stream. Unlike in getObjectAsString where we make sure it can only be used to return ONE
 * object microdata, here we don't check that the file really is a BLOB. There is no technical
 * reason to prevent sending a ONE microdata object through a stream, so this should be up to
 * the client. The point of sending ONE objects as strings is that before they are saved their
 * dependencies or possibly their type definition can be obtained and saved first and checks can be
 * performed. BLOBs (actual ones) don't have either and saving the incoming stream always ends
 * in the BLOB object having been created right away on the receiving side.
 * @private
 * @param {ContextObj} context
 * @param {*} data NETWORK DATA - expecting a SHA-256 hash identifying a BLOB
 * @param {*} [encoding] NETWORK DATA - expecting 'base64' (or nothing)
 * @returns {Promise.<SimpleReadStream>}
 */
const getBLOB = async function (
    context: $ReadOnly<ContextObj>,
    data: mixed,
    encoding?: mixed
): Promise<SimpleReadStream> {
    if (!isHash(data)) {
        throw new TypeError('Bad request: Invalid "hash" parameter: ' + JSON.stringify(data));
    }

    // For Flow, which does not understand that the above is a type refinement check
    const hash: SHA256Hash = ((data: any): SHA256Hash);

    if (!context.accessibleHashes.has(hash)) {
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
    .then(() => context.sentFilesLog.add(hash))
    .catch(() => undefined);

    return stream;
};


/**
 * ONE microdata objects could be returned through a read stream using the getBLOB method, or
 * they can be returned as UTF-8 string all at once with this method.
 * The point of sending ONE objects as strings is that before they are saved their
 * dependencies or possibly their type definition can be obtained and saved first and checks can be
 * performed. BLOBs (actual ones) don't have either and saving the incoming stream always ends
 * in the BLOB object having been created right away on the receiving side.
 * @private
 * @param {ContextObj} context
 * @param {*} data NETWORK DATA - expecting a SHA-256 hash identifying a ONE object
 * @returns {Promise.<string>} Returns a promise that resolves with the ONE object microdata
 * string of the ONE object identified by the given SHA-256 hash
 */
const getObjectAsString = async function (
    context: $ReadOnly<ContextObj>,
    data: mixed
): Promise<string> {
    if (!isHash(data)) {
        throw new TypeError('Bad request: Invalid "hash" parameter: ' + JSON.stringify(data));
    }

    // For Flow, which does not understand that the above is a type refinement check
    const hash: SHA256Hash = ((data: any): SHA256Hash);

    if (!context.accessibleHashes.has(hash)) {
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

    context.sentFilesLog.add(hash);

    return microdata;
};

/**
 * Creates a function that handles the final "done" post of the remote site, in which it sends
 * the transfer list it created of all the objects it successfully received and saved from us
 * @private
 * @property {*} data NETWORK DATA - expecting ChumListOfTransfers
 * @returns {undefined} Returns nothing
 */
const done = function (
    context: $ReadOnly<ContextObj>,
    data: mixed
): void {
    // RECEIVES NETWORK DATA - check that it is a ChumListOfTransfers
    if (
        typeof data === 'object' && data !== null &&
        Object.keys(data).length === 4 &&
        Array.isArray(data.objects) && data.objects.every(isReferenceObject) &&
        Array.isArray(data.hashes) && data.hashes.every(isHash)
    ) {
        // Flow type cast to force it to accept our type refinement check
        // chumExporterPromiseResolve(
        //     ((data: any): ChumListOfTransfers)
        // );
    } else {
        // chumExporterPromiseReject(
        //     new Error('No or wrong type transfer-list: ' + JSON.stringify(data))
        // );
    }
};

// Static array: Used by Chum exporter API function setEventHandler
const messageIdsHandledByChumExporter: Array<number> = [
    MESSAGE_TYPES.AUTHENTICATE,
    MESSAGE_TYPES.RECIPE,
    MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST,
    MESSAGE_TYPES.GET_OBJECT,
    MESSAGE_TYPES.GET_BLOB,
    MESSAGE_TYPES.DONE
];

/**
 * Function that creates a ChumExporter instance. It returns an object with API functions to use
 * the exporter.
 *
 * @returns {ChumExporterApi} Returns an object with methods of the Chum exporter instance
 */
module.exports.create = function (): ChumExporterApi {
    // Used read-only through the context object, but placed here so that it can be written only
    // from code within this function.
    let cancelFlag: boolean = false;

    let authenticatedPersonId: SHA256Hash;

    // Waiting area for event handler registrations occurring before authentication is done
    const delayedEventHandlerRegistration: Map<number, Function> = new Map();

    // These are the services we make available to remote ONE instances.
    const communicationServices: Map<number, Function> = new Map();

    // Common context (object) for all functions that we call. See JSDoc comment for the
    // ContextObj type definition.
    const context: ContextObj = {
        accessibleHashes: new Set(),
        sentFilesLog: new Set(),
        authenticatedId: () => authenticatedPersonId,
        stop: () => {
            cancelFlag = true;
        },
        isCanceled: () => cancelFlag
    };

    const onAuthenticated = (personId: SHA256Hash) => {
        authenticatedPersonId = personId;

        // Switch offered services: The authentication service is no longer needed, but now all
        // the other functions are made available
        communicationServices.delete(MESSAGE_TYPES.AUTHENTICATE);

        [
            [MESSAGE_TYPES.RECIPE, getRecipe],
            [MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST, accessibleObjectsEventsRequest],
            [MESSAGE_TYPES.GET_OBJECT, getObjectAsString],
            [MESSAGE_TYPES.GET_BLOB, getBLOB],
            [MESSAGE_TYPES.DONE, done]
        ]
        .forEach(([id, fn]: [number, Function]) =>
            communicationServices.set(id, fn.bind(null, context))
        );

        // If the caller of Chum exporter tried to register event handlers before authentication
        // was finished they were added to this unused map and not to the one used to resolve
        // services, in order to prevent those functions being available on the network before
        // authentication. We must add them now.
        delayedEventHandlerRegistration.forEach((fn, id) =>
            // SYMBOL IS DEFINED BELOW - This works because by the time this function can be
            // executed "context" will have been defined
            communicationServices.set(id, fn)
        );
    };

    // Initially only the authentication service is offered
    communicationServices.set(
        MESSAGE_TYPES.AUTHENTICATE,
        authenticate.bind(null, context, onAuthenticated)
    );

    // API functions

    const setEventHandler = (id: number, fn: Function): void => {
        // Check for programmer error (this may be unnecessary code, but let's protect the
        // module against its functions being accidentally - or deliberately - hijacked)
        if (messageIdsHandledByChumExporter.includes(id)) {
            throw new Error(`Message ID ${id} is handled by Chum exporter (not overridable)`);
        }

        // Prevent these services from becoming available on the network before authentication
        // by putting them into a "waiting area" map object instead of the active one
        const map: Map<number, Function> = authenticatedPersonId === undefined ?
            delayedEventHandlerRegistration :
            communicationServices;

        map.set(id, fn);
    };

    const getService = (id: number): ?Function => communicationServices.get(id);

    const stop = (): ChumListOfTransfers => {
        // TODO
        return {
            objects: new Set(),
            hashes: new Set()
        };
    };

    return {
        setEventHandler,
        getService,
        stop
    };
};
