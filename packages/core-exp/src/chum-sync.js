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
import type {ChumImporterApi} from './chum-importer';
import type {ChumExporterApi} from './chum-exporter';
import type {ChumListOfTransfers, TypedWebSocketRequestFunctions} from './chum-base';

const MessageBus = require('./message-bus.js').create('chum-sync');
const ChumBase = require('./chum-base.js');
const ChumImporter = require('./chum-importer.js');
const ChumExporter = require('./chum-exporter.js');
const WebsocketPromisifier = require('./websocket-promisifier.js');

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
 * @param {boolean} [obj.keepRunning=false] If `true` the Chum importer will tell the other
 * instance's Chum exporter to watch the storage system for new accessible objects and send
 * events back to the importer whenever there are any. In this case both side's importer and
 * exporter will be kept running until stopped explicitly.
 * @param {boolean} [obj.idObjectsLatestOnly=false] See {@link AccessibleObjectsRequestOptions}
 * property of the same name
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
        remotePersonSecret,
        keepRunning = false,
        idObjectsLatestOnly = false
    }: {
        commServerUrl: string,
        commServerGroupName: string,
        chumName: string,
        localInstanceName: string,
        remoteInstanceName: string,
        localPersonIdHash: SHA256Hash,
        localPersonSecret: string,
        remotePersonIdHash: SHA256Hash,
        remotePersonSecret: string,
        keepRunning?: boolean,
        idObjectsLatestOnly?: boolean
    }
): Promise<VersionedObjectCreation<ChumObj>> {
    const ChumExporterObj: ChumExporterApi = ChumExporter.create();

    let WebsocketObj: WebsocketPromisifierAPI;

    try {
        WebsocketObj = await WebsocketPromisifier.connectAndRegisterServices(
            commServerUrl, commServerGroupName, ChumExporterObj.getService
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // For static type checks and for more code clarity: Create individual typed wrapper functions
    // for the untyped WriteStorageApiObj.send()
    const TypedWsApi: TypedWebSocketRequestFunctions = ChumBase.createTypedWebsocketFunctions(
        WebsocketObj
    );

    const ChumImporterObj: ChumImporterApi = ChumImporter.create(
        WriteStorage,
        TypedWsApi,
        remotePersonIdHash,
        remotePersonSecret,
        keepRunning,
        idObjectsLatestOnly
    );

    ChumExporterObj.setEventHandler(
        ChumBase.MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT,
        ChumImporterObj.onAccessibleObjectsEvent
    );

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

    // WHAT HAPPENS WHEN THE CONNECTION IS CLOSED PREMATURELY
    // Server: Nothing, the functions just don't get called any more
    // Client: All send() commands end with a rejected promise, so that all still open requests
    // are not going to be executed and rejected

    // "null" is going to indicate a failure
    let localTransferList: ChumListOfTransfers;

    try {
        // The client's last action is to send the locally created transfer list to the remote
        // instance.
        localTransferList = await ChumImporterObj.run();
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // "null" means we failed to receive the transfer list from the remote ONE instance
    const remoteTransferList: ChumListOfTransfers = ChumExporterObj.stop();

    const chumObj: ChumObj = {
        type: 'Chum',
        name: chumName,
        instance: [localInstanceName, remoteInstanceName],
        person: [localPersonIdHash, remotePersonIdHash],
        password: [localPersonSecret, remotePersonSecret],
        highestTimestamp: [0, 0],  // TODO
        // We use references instead of plain hashes in order to get reverse maps from the object
        // back to the Chum
        AtoBObjects: localTransferList ?
            [...localTransferList.objects] :
            null,
        BtoAObjects: remoteTransferList ?
            [...remoteTransferList.objects] :
            null,
        // Transfers of CLOBs/BLOBs (non ONE objects) need to be plain hashes
        AtoBOther: localTransferList ? [...localTransferList.hashes] : null,
        BtoAOther: remoteTransferList ? [...remoteTransferList.hashes] : null
    };

    let newChumResult: VersionedObjectCreation<ChumObj>;

    try {
        newChumResult = await WriteStorage.storeVersionedObject(chumObj);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // Errors are logged but ignored - the actual work is over at this point.
    await WebsocketObj.close().catch(
        (err: Error) => {
            err.stack += (new Error()).stack;
            MessageBus.send('error', err);
        }
    );

    return newChumResult;
};
