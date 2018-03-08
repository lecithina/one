// @flow
'use strict';

/**
 * All functions in this module
 *
 * a) are exported,
 * b) are function-creating functions that pre-apply context for the respective Chum exporter
 *    instance they belong to when run,
 * c) provide services to remote ONE instances' Chum importer,
 * d) are in the end called from websocket-promisifier in response to incoming requests,
 * e) have their return values sent back over the network to the remote instance,
 * f) have their error message, if any, replaced by a generic text before it is sent over the
 *    network,
 * g) are (or should be) wrapped by a function that catches all errors to also inform the main Chum
 *    exporter function that, while not running the service functions, still is responsible for
 *    them and needs to react to errors they cause.
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license MIT License
 * @version 0.0.1
 */

import type {PersonObj} from './object-recipes';
import type {SimpleReadStream} from './storage-base-common';
import type {HashAndIdHash} from './storage';
import type {V} from './type-checks';

const MessageBus = require('./message-bus.js').create('chum-exporter-service-functions');
const ObjectHelpers = require('./object-helpers.js');
const StorageBase = require('./system/storage-base.js');
const StorageStreams = require('./system/storage-streams.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const TypeChecks = require('./type-checks.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isObject = TypeChecks.isObject;

// NOTE: ALL PARAMETERS ARE OF TYPE "mixed" - the data comes from the network and needs to be
// checked!

/**
 * This function handles the authentication request of the remote Chum importer instance. If it
 * cannot successfully complete the authentication it returns a rejected promise. Note that as
 * for all exceptions the error message actually sent to the other instance is replaced by a
 * generic one, but on our side we log the real error (message-bus "log" service).
 * @param {function():undefined} onAuthenticated Can be callback or a
 * {@link module:promise-helpers.createTrackingPromise|tracking-promise's} `resolve` function
 * @returns {function(SHA256Hash,SHA256Hash):Promise.<undefined>} Returns a function to handle
 * authentication of the remote Chum importer
 */
module.exports.createAuthenticateFn = (
    onAuthenticated: (personIdHash: SHA256Hash) => void
) => async (
    data: mixed,  // expecting SHA256Hash (Person ID hash)
    secret: mixed  // expecting SHA256Hash (of a password string)
): Promise<void> => {
    // RECEIVES NETWORK DATA
    // No need to check "passwordHash" because we compare it to the secret
    const personIdHash: SHA256Hash = TypeChecks.ensureHash(data);

    MessageBus.send('log', 'AUTHENTICATE: ' + personIdHash + ' with ' + String(secret));

    let storedPerson: PersonObj;

    try {
        storedPerson = await StorageVersionedObjects.getObjectByIdHash(
            personIdHash, 'Person'
        );
    } catch (err) {
        if (err.name === 'FileNotFoundError') {
            throw new Error('Cannot authenticate ' + personIdHash);
        }

        err.stack += (new Error()).stack;
        throw err;
    }

    if (secret !== storedPerson.secret) {
        throw new Error('Cannot authenticate ' + personIdHash);
    }

    // The callback removes the authentication service and enables the services used for the
    // actual synchronization
    onAuthenticated(personIdHash);
};

/**
 * If parameter "keepRunning" is set to true the Chum exporter will send `ACCESSIBLE_OBJECTS_EVENT`
 * events whenever new objects are created by this instance that are accessible to the connected
 * instance during the lifetime of the websocket connection.
 * @param {function(SHA256Hash,number,boolean)} findAccessibleObjectsDETACHED A function that is
 * decoupled from the context of this function by being run through `setTimeout`. The function
 * was WRAPPED before it was given to us here and reports all its errors to
 * {@link module:chum-exporter.create|chum-exporter's create() function} where it was created.
 * @param {boolean} keepRunningLocalSetting The local instance's `keepRunning` setting to
 * compare against the one received from the remote instance. They must be equal because both
 * instances should have the same expectation about the connection.
 * @returns {function({AccessibleObjectsRequestOptions}):number} Returns a function that handles
 * Chum importer requests and accepts an {@link AccessibleObjectsRequestOptions} object as its
 * single argument (received over the network), which is type-checked before use.
 */
module.exports.createFindAccessibleObjectsFn = (
    findAccessibleObjectsDETACHED: (number, boolean) => V<Promise<void>>,
    keepRunningLocalSetting: boolean
) => (
    options: mixed
): number => {
    MessageBus.send('log', 'FIND-ACCESSIBLE-OBJECTS: ' + JSON.stringify(options));

    // RECEIVES NETWORK DATA
    if (!isObject(options)) {
        throw new TypeError('Bad request: expected options object');
    }

    // For the options see documentation for type AccessibleObjectsRequestOptions (chum-base)

    const createdAfter: number = typeof options.createdAfter === 'number' ?
        options.createdAfter :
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
        // Subscribe to
        // - Version map updates of ID hashes of ID object links in any accessible object, each
        //   new entry is a new "accessible object" which needs to be sent to the remote instance
        // - Creation of new Group objects that include the Person ID used by the remote instance
        // - Creation of new Access[Mutable] objects that include the Person ID used by the
        //   remote instance, or a Group ID that includes that Person ID
        // - TODO Subscribe to CHANGES in existing rights: Version map updates of existing Group
        //   and Access objects right now linking to the person, in case access is revoked
    }

    // DECOUPLE and run independently after this function ends. This function is going to send
    // "accessible objects" events to the remote instance.
    setTimeout(findAccessibleObjectsDETACHED, 0, createdAfter, idObjectsLatestOnly, keepRunning);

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
 * @param {function(SHA256Hash):undefined} logSentObject
 * @returns {function(string):string} Returns a function that takes a ONE object type string
 * and returns a ONE Recipe object in microdata form
 */
module.exports.createSendRecipeFn = (
    logSentObject: (hash: SHA256Hash, idHash?: SHA256Hash) => void
) => async (
    type: mixed
): Promise<string> => {
    MessageBus.send('log', 'SEND-RECIPE: ' + JSON.stringify(type));

    // RECEIVES NETWORK DATA
    if (typeof type !== 'string') {
        throw new TypeError('Bad request: Invalid "type" parameter: ' + String(type));
    }

    const recipeInfo: HashAndIdHash = await StorageVersionedObjects.getHashAndIdHashByIdObj({
        type: 'Recipe',
        name: type
    });

    const microdata = await StorageBase.readUTF8TextFile(recipeInfo.hash);

    // NO ACCESS CHECK: Policy decision - all recipes are accessible to a logged-in user

    // Recipe: unversioned object (no ID hash)
    logSentObject(recipeInfo.hash, recipeInfo.idHash);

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
 * @param {function(SHA256Hash):undefined} logSentBlob
 * @param {function(SHA256Hash):boolean} isAccessible
 * @param {function(SHA256Hash)} addToUnacknowledgedList
 * @returns {function(SHA256Hash,?'base64'):Promise.<SimpleReadStream>} Returns an asynchronous
 * function that handles a Chum importer's request to send a BLOB as a stream
 */
module.exports.createSendBlobFn = (
    logSentBlob: (hash: SHA256Hash) => void,
    isAccessible: (hash: SHA256Hash) => boolean,
    addToUnacknowledgedList: (hash: SHA256Hash) => void
) => async (
    data: mixed,
    encoding?: mixed
): Promise<SimpleReadStream> => {
    MessageBus.send('log', 'SEND-BLOB: ' + JSON.stringify(data));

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
    // success event. Stream errors are handled in websocket-request-handler's
    // readStreamHandler, which informs the recipient.
    stream.promise
    .catch(ignore => undefined)
    .then(() => {
        logSentBlob(hash);
        addToUnacknowledgedList(hash);
    });

    return stream;
};

/**
 * ONE microdata objects could be returned through a read stream using the sendBLOB method, or
 * they can be returned as UTF-8 string all at once with this method.
 * The point of sending ONE objects as strings is that before they are saved their
 * dependencies or possibly their type definition can be obtained and saved first and checks can be
 * performed. BLOBs (actual ones) don't have either and saving the incoming stream always ends
 * in the BLOB object having been created right away on the receiving side.
 * @param {function(SHA256Hash):undefined} logSentObject
 * @param {function(SHA256Hash):boolean} isAccessible
 * @param {function(SHA256Hash):?SHA256Hash} getIdHash
 * @param {function(SHA256Hash)} addToUnacknowledgedList
 * @returns {function(SHA256Hash):Promise.<string>} Returns a function returns an asynchronous
 * function that accepts a SHA-256 hash and returns a promise that resolves with the ONE object
 * microdata string of the ONE object identified by the given SHA-256 hash
 */
module.exports.createSendObjectFn = (
    logSentObject: (hash: SHA256Hash, id?: SHA256Hash) => void,
    isAccessible: (hash: SHA256Hash) => boolean,
    getIdHash: (hash: SHA256Hash) => V<SHA256Hash>,
    addToUnacknowledgedList: (hash: SHA256Hash) => void
) => async (
    data: mixed
): Promise<string> => {
    MessageBus.send('log', 'SEND-OBJECT: ' + JSON.stringify(data));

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
 * @param {function(Array.<SHA256Hash>)} onAcknowledgeMsg
 * @returns {function(Array.<SHA256Hash>)} Returns a function that handles ACKNOWLEDGE requests
 */
module.exports.createAcknowledgeFn = (
    onAcknowledgeMsg: (Array<SHA256Hash>) => void
) => (
    data: mixed
): void => {
    MessageBus.send('log', 'ACKNOWLEDGE: ' + JSON.stringify(data));

    // RECEIVES NETWORK DATA - check that it is an array of SHA256Hash
    onAcknowledgeMsg(
        TypeChecks.ensureArrayOfSHA256Hash(data)
    );
};
