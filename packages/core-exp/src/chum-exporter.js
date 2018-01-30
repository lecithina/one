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
 * @property {function(number,Function):undefined} setEventHandler If the communication partner
 * sends a message that is not treated as a request but as an event then we don't handle it in
 * this module. We instead allow the caller of this module (chum-sync) to set event handlers for
 * those types of messages. If the Chum Exporter instance receives
 * @property {function(number):Function} getService This function is given to the websocket
 * promisifier instance to find the appropriate function for incoming requests.
 * @property {function():Promise.<ChumListOfTransfers>} onFinish
 * @property {function():undefined} stop
 */
export type ChumExporterApi = {|
    setEventHandler: (id: number, fn: Function) => void,
    getService: (id: number) => ?Function,
    onFinish: () => Promise<ChumListOfTransfers>,
    stop: () => void
|};

// const MessageBus = require('./message-bus.js').create('chum-exporter');

const MicrodataToObject = require('./microdata-to-object.js');
const StorageBase = require('./system/storage-base.js');
const PromiseHelpers = require('./promise-helpers');
const StorageBaseCommon = require('./storage-base-common.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const StorageStreams = require('./system/storage-streams.js');
const ObjectHelpers = require('./object-helpers.js');
const ObjectRecipes = require('./object-recipes.js');
const TypeChecks = require('./type-checks.js');
const CryptoHelpers = require('./system/crypto-helpers.js');
const ObjectToMicrodata = require('./object-to-microdata.js');
const Iterator = require('./chum-exporter-iterator.js');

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
 * @param {function(SHA256Hash):undefined} onAuthenticated
 * @param {*} data NETWORK DATA - expecting a Person ID hash
 * @param {*} personSecret NETWORK DATA - expecting SHA256Hash of a password string
 * @returns {Promise.<undefined>}
 */
const authenticate = async function (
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
 * @param {boolean} keepRunningLocalSetting
 * @param {*} options NETWORK DATA - expecting AccessibleObjectsRequestOptions
 * @returns {Promise.<undefined>} Returns a promise that resolves with `undefined`
 */
const findAccessibleObjects = async function (
    keepRunningLocalSetting: boolean,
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
 * @param {function(SHA256Hash):undefined} logSentObject
 * @param {function(SHA256Hash):boolean} isAccessible
 * @param {*} type NETWORK DATA - expecting a ONE object type string
 * @returns {string} Returns a ONE "Recipe" object in microdata string format
 */
const sendRecipe = function (
    logSentObject: (hash: SHA256Hash) => void,
    isAccessible: (hash: SHA256Hash) => boolean,
    type: mixed
): string {
    // RECEIVES NETWORK DATA
    if (typeof type !== 'string') {
        throw new TypeError('Bad request: Invalid "type" parameter: ' + String(type));
    }

    const microdata = ObjectToMicrodata.convert(
        ObjectRecipes.getRecipe(type)
    );

    logSentObject(CryptoHelpers.createCryptoHash(microdata));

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
 * @param {*} data NETWORK DATA - expecting a SHA-256 hash identifying a BLOB
 * @param {*} [encoding] NETWORK DATA - expecting 'base64' (or nothing)
 * @returns {Promise.<SimpleReadStream>}
 */
const sendBLOB = async function (
    logSentBlob: (hash: SHA256Hash) => void,
    isAccessible: (hash: SHA256Hash) => boolean,
    data: mixed,
    encoding?: mixed
): Promise<SimpleReadStream> {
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
 * @param {*} data NETWORK DATA - expecting a SHA-256 hash identifying a ONE object
 * @returns {Promise.<string>} Returns a promise that resolves with the ONE object microdata
 * string of the ONE object identified by the given SHA-256 hash
 */
const sendObjectAsString = async function (
    logSentObject: (hash: SHA256Hash, id?: SHA256Hash) => void,
    isAccessible: (hash: SHA256Hash) => boolean,
    data: mixed
): Promise<string> {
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
 * @param {*} data NETWORK DATA - expecting Array<SHA256Hash>
 * @returns {undefined} Returns nothing
 */
const acknowledge = function (
    removeFromUnacknowledgedList: (hash: SHA256Hash) => any,
    data: mixed
): void {
    // RECEIVES NETWORK DATA - check that it is a ChumListOfTransfers
    if (!Array.isArray(data)) {
        throw new TypeError('Expected Array<SHA256Hash>, got ' + JSON.stringify(data));
    }

    data.forEach((item: mixed) => removeFromUnacknowledgedList(TypeChecks.ensureHash(item)));
};

// Static array: Used by Chum exporter API function setEventHandler
const messageIdsHandledByChumExporter: Array<number> = [
    MESSAGE_TYPES.AUTHENTICATE,
    MESSAGE_TYPES.ACKNOWLEDGE,
    MESSAGE_TYPES.RECIPE,
    MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST,
    MESSAGE_TYPES.GET_OBJECT,
    MESSAGE_TYPES.GET_BLOB,
    MESSAGE_TYPES.DONE
];

/**
 * Function that creates a ChumExporter instance. It returns an object with API functions to use
 * the exporter.
 * @param {boolean} keepRunningLocalSetting To compare with the setting sent by the remote
 * instance's importer when it requests accessible object hashes. It should be the same.
 * @returns {ChumExporterApi} Returns an object with methods of the Chum exporter instance
 */
module.exports.create = function (keepRunningLocalSetting: boolean): ChumExporterApi {
    const listOfExports: ChumListOfTransfers = {
        objects: [],
        hashes: []
    };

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

    // To log all errors
    const listOfErrors: Array<Error> = [];

    let cancelFlag: boolean = false;
    const isCanceled = () => cancelFlag;

    let authenticatedPersonId: SHA256Hash;

    // Waiting area for event handler registrations occurring before authentication is done
    const delayedEventHandlerRegistration: Map<number, Function> = new Map();

    // These are the services we make available to remote ONE instances.
    const communicationServices: Map<number, Function> = new Map();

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

        messageIdsHandledByChumExporter.forEach((id: number) => communicationServices.delete(id));

        // If the "done" message handler was called by the remote instance with the list of its
        // successful imports this promise will already have been resolved using that list. It
        // is more authoritative because what the other instance actually saved is more
        // important than what we sent.
        // TODO: Compare the remote and our version of the list
        onFinishPromiseResolve(listOfExports);
    };

    const onAuthenticated = (personId: SHA256Hash) => {
        authenticatedPersonId = personId;

        // Switch offered services: The authentication service is no longer needed, but now all
        // the other functions are made available
        communicationServices.delete(MESSAGE_TYPES.AUTHENTICATE);

        [
            [
                MESSAGE_TYPES.RECIPE,
                sendRecipe.bind(null, logSentObject)
            ],
            [
                MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST,
                findAccessibleObjects.bind(null, keepRunningLocalSetting)
            ],
            [
                MESSAGE_TYPES.GET_OBJECT,
                sendObjectAsString.bind(null, logSentObject)
            ],
            [
                MESSAGE_TYPES.GET_BLOB,
                sendBLOB.bind(null, logSentBlob)
            ],
            [
                MESSAGE_TYPES.ACKNOWLEDGE,
                acknowledge.bind(null, unacknowledgedByImporter.delete)
            ],
            [
                // There will be no more incoming requests after this one, and there should not
                // be any still running requests - the Chum importer sending "done" should know
                MESSAGE_TYPES.DONE,
                stop
            ]
        ]
        .forEach(([id, fn]: [number, Function]) =>
            communicationServices.set(id, fn)
        );

        // If the caller of Chum exporter tried to register event handlers before authentication
        // was finished they were added to this unused map and not to the one used to resolve
        // services, in order to prevent those functions being available on the network before
        // authentication. We must add them now.
        delayedEventHandlerRegistration.forEach((fn, id) =>
            // nSYMBOL IS DEFINED BELOW - This works because by the time this function can be
            // executed "context" will have been defined
            communicationServices.set(id, fn)
        );
    };

    // Initially only the authentication service is offered
    communicationServices.set(
        MESSAGE_TYPES.AUTHENTICATE,
        authenticate.bind(null, onAuthenticated)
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

    return {
        setEventHandler,
        getService: (id: number): ?Function => communicationServices.get(id),
        onFinish: (): Promise<ChumListOfTransfers> => onFinishPromise,
        stop
    };
};
