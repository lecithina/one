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
 * Writes to storage while a chum synchronization is running may or may not influence it
 * depending on mode and on timing. For example, in mode A (see below) the list of all
 * {@link AccessObj|Access objects} accessible by the given person (by ID hash) are calculated
 * at the start. If an Access object is for an ID hash, i.e. for all versions of a versioned
 * object, any new versions written while the synchronization is running <i>may</i> be
 * transferred (or not!) depending on if the object was written before that particular object
 * was transferred or after. In mode B it will be transferred for certain, oif the write occurs
 * before the synchronization is explicitly ended.
 *
 * ## Mode A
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
 * ## Mode B
 *
 * The Chum performs a mode A synchronization and then keeps the connection open and keeps
 * synchronizing any objects as they become available <i>and accessible</i>. Only when the
 * synchronization is explicitly ended are the final Chum log objects written by both sides. It
 * will not lose any relevant writes because immediately after the initial calculation of
 * accessible Access objects (which point to the accessible objects) the code starts watching
 * what ONE objects are written and, if relevant, adds them to the transfer list and also
 * informs the synchronizing ONE instance.
 *
 * If the end of the synchronization is requested before the end of the mode A part of the
 * exchange the mode B is switched to a mode A, and at least this initial transfer is finished.
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH & Maximilian Wisgickl 2017
 * @license MIT License
 * @version 0.0.1
 */

import type {VersionedObjectCreation, WriteStorageApiObj} from './storage';
import type {ChumObj, SHA256Hash} from './object-recipes';
import type {WebsocketPromisifierAPI} from './websocket-promisifier';
import type {LinkedObjectsList} from './object-helpers';
import type {ChumEventEmitter} from './chum-base';

const MessageBus = require('./message-bus.js').create('chum-sync');
const ChumImporter = require('./chum-importer.js');
const ChumExporter = require('./chum-exporter.js');
const PromiseHelpers = require('./promise-helpers.js');
const TypeChecks = require('./type-checks.js');
const WebsocketPromisifier = require('./websocket-promisifier.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isHash = TypeChecks.isHash;

const MESSAGE_TYPES = require('./chum-base.js').MESSAGE_TYPES;

/**
 * This function executes a Chum synchronization between two ONE instances and when done stores
 * a new Chum object with a log of what was exchanged.
 * @param {WriteStorageApiObj} WriteStorage Storage API object with write functions
 * @param {Object} obj
 * @param {string} obj.commServerUrl The WebSocket URL to connect to the communication server
 * @param {string} obj.commServerGroupName The communication server group name
 * @param {string} obj.localInstanceName The name of the local ONE instance
 * @param {string} obj.remoteInstanceName The name of the remote ONE instance
 * @param {SHA256Hash} obj.localPersonIdHash
 * @param {string} obj.localPersonSecret
 * @param {SHA256Hash} obj.remotePersonIdHash
 * @param {string} obj.remotePersonSecret
 * @returns {Promise.<VersionedObjectCreation>} Resolves with the result of storing the new Chum
 * object.
 */
module.exports.createObjects = async function (
    WriteStorage: WriteStorageApiObj,
    {
        commServerUrl,
        commServerGroupName,
        chumName,
        localInstanceName,
        remoteInstanceName,
        localPersonIdHash,
        localPersonSecret,
        remotePersonIdHash,
        remotePersonSecret
    }: {
        commServerUrl: string,
        commServerGroupName: string,
        chumName: string,
        localInstanceName: string,
        remoteInstanceName: string,
        localPersonIdHash: SHA256Hash,
        localPersonSecret: string,
        remotePersonIdHash: SHA256Hash,
        remotePersonSecret: string
    }
): Promise<VersionedObjectCreation<ChumObj>> {
    // Create passive "tracking promises" (see creation function for explanation) for the
    // server's "authenticate" and "done" functions.
    const {
        promise: authenticatePromise,
        resolve: authenticatePromiseResolve,
        reject: authenticatePromiseReject
    }: {
        promise: Promise<SHA256Hash>,
        resolve: Function,
        reject: Function
    } = PromiseHelpers.createTrackingPromise();

    const {
        promise: serverPromise,
        resolve: serverPromiseResolve,
        reject: serverPromiseReject
    }: {
        promise: Promise<LinkedObjectsList>,
        resolve: Function,
        reject: Function
    } = PromiseHelpers.createTrackingPromise();

    // These are the services we make available to remote ONE instances. Initially only the
    // "authenticate" service is available!
    const CommunicationServices: Map<number, Function> = new Map([
        [
            MESSAGE_TYPES.AUTHENTICATE,
            ChumExporter.createAuthenticateFn(authenticatePromiseResolve, authenticatePromiseReject)
        ]
    ]);

    // The chum-sync partner is supposed to tell us at the end which files it successfully
    // received. This is because if we used the list of files we sent there may be errors on the
    // remote preventing it from saving them, or any other decisions, e.g. made by user
    // intervention, that they decide not to keep a file that was transferred during the sync.
    // Since we don't want to completely rely on what the sync partner tells us we still keep
    // our own log though.
    // TODO: actually use it
    const sentFilesLog: Set<SHA256Hash> = new Set();

    // IMPLEMENT CHUM EXPORTER => CHUM IMPORTER EVENTS
    //
    // The websocket-promisifier module only implements one request => one response style requests.
    // We need to also have events, i.e. no or a single request leading to an undetermined
    // number of responses at arbitrary later times.
    //
    // - The Chum exporter sends messages ("events" incl. data) to the Chum importer.
    // - The Chum importer acknowledges the receipt - the promise created on the Chum exporter
    //   to send the event resolves.
    // - The Chum importer's handler function for the given event is called (decoupled from the
    //   original network event).

    // We need the references to the event handler functions *right now*, but the Chum importer
    // that has them has not been instantiated yet. Solution: This event emitter object with
    // properties for event handler callbacks, one for each event type. We can give this
    // container to the Chum importer to assign its event handler functions.
    const chumExporterEvents: ChumEventEmitter = {
        onAccessibleObject: null
    };

    // We forward Chum exporter events to the Chum client - after vetting the data and after
    // decoupling the Chum importer's event handler function.
    // eslint-disable-next-line require-await
    const accessibleObjectsEventHandler = async (data: mixed): Promise<void> => {
        // NETWORK DATA: Check before use
        if (!Array.isArray(data) || !data.every(isHash)) {
            throw new TypeError(
                'Bad request: Invalid "list" parameter: ' + JSON.stringify(data)
            );
        }

        // Let Flow know that we are sure of the type
        const list: Array<SHA256Hash> = ((data: any): Array<SHA256Hash>);

        // DECOUPLE the actual processing

        // This function ends right here and now, which means the promise of this
        // function resolves and the communication partner on the other end of the
        // websocket receives a positive response that its EVENT_ACCESSIBLE_OBJECTS
        // message was received and handled. It sent an event - if there are any errors
        // in how we react to the event the sender is not interested in them, only that
        // we received the event.
        setTimeout(() => {
            if (typeof chumExporterEvents.onAccessibleObject === 'function') {
                // The event handler must handle all its asynchronous errors
                chumExporterEvents.onAccessibleObject(list);
            } else {
                // Code error: This should never happen, there should not be an event
                // occurring before an event handler was assigned
                throw new Error('No event handler for "accessible objects" event');
            }
        });
    };

    // No "await" - this server function should run in parallel and independent of anything else
    // here. Only after successful authentication enable the other Chum server functions, using
    // the personIdHash the remote instance proved it has access rights for.
    authenticatePromise
    .then((personIdHash: SHA256Hash) => {
        // The authentication service is no longer needed...
        CommunicationServices.delete(MESSAGE_TYPES.AUTHENTICATE);

        // ... instead, now provide the actual services.
        CommunicationServices.set(
            MESSAGE_TYPES.RECIPE,
            ChumExporter.createGetRecipeFn(sentFilesLog)
        );
        CommunicationServices.set(
            MESSAGE_TYPES.LIST_ACCESSIBLE_OBJECTS,
            ChumExporter.createListAccessibleObjectsFn(personIdHash)
        );
        CommunicationServices.set(
            MESSAGE_TYPES.EVENT_ACCESSIBLE_OBJECTS,
            accessibleObjectsEventHandler
        );
        CommunicationServices.set(
            MESSAGE_TYPES.GET_OBJECT,
            ChumExporter.createGetObjectAsStringFn(personIdHash, sentFilesLog)
        );
        CommunicationServices.set(
            MESSAGE_TYPES.GET_ID_OBJECT_VERSIONS_HASHES,
            ChumExporter.createGetIdObjectHashesFn(personIdHash)
        );
        CommunicationServices.set(
            MESSAGE_TYPES.GET_BLOB,
            ChumExporter.createGetBLOBFn(personIdHash, sentFilesLog)
        );
        CommunicationServices.set(
            MESSAGE_TYPES.DONE,
            ChumExporter.createDoneFn(serverPromiseResolve, serverPromiseReject)
        );
    })
    .catch((err: Error) => {
        err.stack += (new Error()).stack;

        MessageBus.send('error', err);

        // Whatever the error actually is, since it happened during authentication we have to
        // assume authentication went wrong, which means there is no way we are going to provide
        // the server functionality to this client.
        serverPromiseReject(err);
    });

    let WebsocketApi: WebsocketPromisifierAPI;

    try {
        WebsocketApi = await WebsocketPromisifier.connectAndRegisterServices(
            commServerUrl, commServerGroupName, CommunicationServices
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // WHAT HAPPENS WHEN THE CONNECTION IS CLOSED PREMATURELY
    // Server: Nothing, the functions just don't get called any more
    // Client: All send() commands end with a rejected promise, so that all still open requests
    // are not going to be executed and rejected

    // "null" is going to indicate a failure
    let localTransferList: LinkedObjectsList;

    try {
        // The client's last action is to send the locally created transfer list to the remote
        // instance.
        localTransferList = await ChumImporter.runChumImporter(
            WriteStorage, WebsocketApi, chumExporterEvents, remotePersonIdHash, remotePersonSecret
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // "null" means we failed to receive the transfer list from the remote ONE instance
    let remoteTransferList: LinkedObjectsList;

    try {
        // localTransferList is available - now wait for remoteTransferList (unless it's already
        // done)
        remoteTransferList = await serverPromise;
    } catch (err) {
        // TODO If there was an error we still have to write our local results?
        err.stack += (new Error()).stack;
        throw err;
    }

    const chumObj: ChumObj = {
        type: 'Chum',
        name: chumName,
        instance: [localInstanceName, remoteInstanceName],
        person: [localPersonIdHash, remotePersonIdHash],
        password: [localPersonSecret, remotePersonSecret],
        highestAccessObjTimestampA: 0,  // TODO
        highestAccessObjTimestampB: 0,
        AtoBObjects: localTransferList ?
            [
                ...localTransferList.unversionedReferences,
                ...localTransferList.versionedReferences,
                ...localTransferList.idReferences
            ] :
            null,
        AtoBOther: localTransferList ? localTransferList.hashes : null,
        BtoAObjects: remoteTransferList ?
            [
                ...remoteTransferList.unversionedReferences,
                ...remoteTransferList.versionedReferences,
                ...remoteTransferList.idReferences
            ] :
            null,
        BtoAOther: remoteTransferList ? remoteTransferList.hashes : null
    };

    let newChumResult: VersionedObjectCreation<ChumObj>;

    try {
        newChumResult = await WriteStorage.storeVersionedObject(chumObj);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // Errors are logged but ignored - the actual work is over at this point.
    await WebsocketApi.close().catch(
        (err: Error) => {
            err.stack += (new Error()).stack;
            MessageBus.send('error', err);
        }
    );

    return newChumResult;
};
