/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH & Maximilian Wisgickl 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * This module connects two ONE instances and synchronizes (transfers) all objects accessible
 * by one instance to the other. The exchange is bidirectional. When the synchronization is
 * finished a {@link Chum|Chum object} is written by both sides with a log of the exchange.
 *
 * ## Limitations
 *
 * Changes to group memberships performed while a Chum is active are ignored. The Chum uses the
 * group memberships it finds when the exchange is initialized.
 *
 * Writes to storage while a synchronization is running may or may not influence it depending on
 * mode and on timing. For example, in mode "keepRunning = false" (see below) the list of all
 * {@link Access|Access objects} accessible by the given person (by ID hash) are calculated
 * at the start. If an Access object is for an ID hash, i.e. for all versions of a versioned
 * object, any new versions written while the synchronization is running *may* be
 * transferred (or not) depending on if the object was written before that particular object
 * was transferred or after. In mode "keepRunning = true" it will be transferred for certain if
 * the write-operation occurs before the synchronization is explicitly ended.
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
 * synchronizing any objects as they become available _and accessible_. Only when the
 * synchronization is explicitly ended are the final Chum log objects written by both sides. It
 * will not lose any relevant writes because immediately after the initial calculation of
 * accessible Access objects (which point to the accessible objects) the code starts watching
 * what ONE objects are written and, if relevant, adds them to the collection of accessible
 * hashes unknown with those found through the originally started full synchronization.
 *
 * While there is no sharp distinction between objects (hashes) found through the request for a
 * full synchronization and those found while watching new objects being written there is a "full
 * synchronization achieved" status. It is achieved when the objects reachable through all
 * {@link Access} objects found initially (not through monitoring ongoing storage writes) have
 * all been processed (hashes collected, sent to the remote instance, processed and then
 * acknowledged by the remote instance). It is significant because there is a timestamp given to
 * the remote instance when it makes its request. "Full synchronization" means that all objects
 * accessible at that point have been processed. The timestamp can then be used by the remote
 * instance to only ask for objects created after that timestamp.
 *
 * @module
 */

import {initAccessManager} from './accessManager.js';
import {createChumExporter} from './chum-exporter.js';
import {createChumImporter} from './chum-importer.js';
import type {ImportBatch} from './chum-importer.js';
import {createError, type ErrorWithCode} from './errors.js';
import {createMessageBus} from './message-bus.js';
import type {BLOB, Chum, CLOB, Person} from './recipes.js';
import type {AnyObjectCreation, FileCreation} from './storage-base-common.js';
import type {IdFileCreation, VersionedObjectResult} from './storage-versioned-objects.js';
import {onVersionedObj, STORE_AS, storeVersionedObject} from './storage-versioned-objects.js';
import {onUnversionedObj} from './storage-unversioned-objects.js';
import type {AnyObject} from './util/object.js';
import type {OneEventSource} from './util/one-event-source.js';
import {createEventSource} from './util/one-event-source.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';
import type {WebsocketPromisifierAPI} from './websocket-promisifier.js';

/**
 * @typedef {object} ChumSyncOptions
 * @property {WebsocketPromisifierAPI} connection - A WebSocket promisifier API object
 * @property {SHA256IdHash} localPersonId - The ID hash of the owner of the local instance the
 * chum is exchanging data with. This does not have to be the main instance but some anonymous
 * ID, so we cannot simply query the instance for the main instance's Person ID
 * @property {SHA256IdHash} remotePersonId - The ID hash of the owner of the remove instance the
 * chum is exchanging data with
 * @property {string} chumName - Name of the Chum
 * @property {string} localInstanceName - Name of local instance
 * @property {string} remoteInstanceName - Name of remote instance
 * @property {boolean} [keepRunning=false] - The connection remains until stopped explicitly
 * @property {number} [pollInterval=5000] - KeepRunning interval between polls (in ms)
 * @property {boolean} [disableImporter] - Disable the importer service
 * @property {boolean} [disableExporter] - Disable the exporter service
 * @property {function} [objectFilter] - Filter function for objects during export
 * @property {function} [importFilter] - Filter function for objects during import
 * @property {Promise<void>} [setupPromise] - Promise that resolves when setup (e.g., access rights) is complete.
 *                                            Exporter will respond to protocol version immediately but wait for
 *                                            this promise before returning accessible roots.
 */
export interface ChumSyncOptions {
    connection: WebsocketPromisifierAPI;
    localPersonId: SHA256IdHash<Person>;
    remotePersonId: SHA256IdHash<Person>;
    chumName: string;
    localInstanceName: string;
    remoteInstanceName: string;
    keepRunning?: boolean;
    pollInterval?: number;
    disableImporter?: boolean;
    disableExporter?: boolean;
    objectFilter?: (hash: SHA256Hash | SHA256IdHash, type: string) => Promise<boolean>;
    importFilter?: (hash: SHA256Hash | SHA256IdHash, type: string) => Promise<boolean>;
    setupPromise?: Promise<void>;
}

export interface ChumApi {
    promise: Promise<VersionedObjectResult<Chum>>;
    onFullSync: OneEventSource<void>;
    /* onBlobSaved: OneEventSource<FileCreation<BLOB>>;
    onClobSaved: OneEventSource<FileCreation<CLOB>>;
    onIdObjectSaved: OneEventSource<IdFileCreation>;
    onObjectSaved: OneEventSource<AnyObjectCreation>;
    onActivity: OneEventSource<string>;*/
}

const MessageBus = createMessageBus('chum-sync');

const chumStartEvent = createEventSource<ChumSyncOptions>();

export const onChumStart = chumStartEvent.consumer;

const chumEndEvent = createEventSource<ChumSyncOptions>();

export const onChumEnd = chumEndEvent.consumer;

export interface ChumImportBatchEvent {
    connectionId: number;
    localPersonId: SHA256IdHash<Person>;
    remotePersonId: SHA256IdHash<Person>;
    chumName: string;
    usesImportFilter: boolean;
    batch: ImportBatch;
}

const chumImportBatchEvent = createEventSource<ChumImportBatchEvent>();

export const onChumImportBatch = chumImportBatchEvent.consumer;

// Uses the above two events. This has to come AFTER their initialization above so that they are
// available when the AM tries to subscribe to the events.
initAccessManager();

// #### Push notification infrastructure ####
// Registry of active exporters' notify functions, keyed by connection ID
const activeExporterNotifiers = new Map<number, () => void>();

// Registry of active Chum objects - used to check if object was imported (don't notify sender)
const activeChums = new Map<number, Chum>();

// Pending imports - hashes currently being imported, registered BEFORE storage
// (needed because storage events fire synchronously during store, before post-storage callbacks)
const pendingImports = new Map<number, Set<string>>();

// Registry of active CHUM sessions by remote person ID - prevents duplicate connections to same peer
// Maps remotePersonId -> connId of active session
const activePeerSessions = new Map<string, number>();

// Helper to check if hash was imported from a specific connection's Chum
function wasImportedFrom(connId: number, hash: string): boolean {
    // First check pending imports (registered before storage, checked during storage event)
    const pending = pendingImports.get(connId);
    if (pending && pending.has(hash)) {
        return true;
    }

    // Then check committed imports (BtoA arrays, populated after storage)
    const chum = activeChums.get(connId);
    if (!chum) return false;

    // Check all import arrays (BtoA = "B to A" = what we received)
    return chum.BtoAObjects.includes(hash as SHA256Hash) ||
           chum.BtoAIdObjects.includes(hash as SHA256IdHash) ||
           chum.BtoABlob.includes(hash as SHA256Hash<BLOB>) ||
           chum.BtoAClob.includes(hash as SHA256Hash<CLOB>);
}

// Helper to notify peers that have NEW content (skip peers who sent us this object)
function notifyPeersWithNewContent(hash: string): void {
    for (const [connId, notifyFn] of activeExporterNotifiers.entries()) {
        // Only notify if this connection didn't send us this object
        if (!wasImportedFrom(connId, hash)) {
            notifyFn();
        }
    }
}

// Subscribe to storage events - check if object is new for each peer before notifying
onVersionedObj.addListener(result => {
    notifyPeersWithNewContent(result.hash);
    notifyPeersWithNewContent(result.idHash);
});
onUnversionedObj.addListener(result => {
    notifyPeersWithNewContent(result.hash);
});

// FOR TESTS ONLY
// export function setProtocolVersion(v: number): void {
//     PROTOCOL_VERSION = v;
// }

/**
 * @private
 * @param {Chum} chumObj
 * @returns {number} Returns total number of transfers logged in the Chum object
 */
function nrOfTotalLoggedTransfers(chumObj: Readonly<Chum>): number {
    return [
        'AtoBObjects',
        'AtoBIdObjects',
        'AtoBBlob',
        'AtoBClob',
        'BtoAObjects',
        'BtoAIdObjects',
        'BtoABlob',
        'BtoAClob'
    ].reduce(
        (sum, prop) => sum + (chumObj as AnyObject)[prop].length,
        0 // Initial value
    );
}

/**
 * @private
 * @param {ChumSyncOptions} options - An object with options
 * @param {ChumApi} events - The Chum API object, passed through for the OneEventSource objects, to
 * dispatch the events from the proper places in the various Chum modules
 * @returns {Promise<VersionedObjectResult<Chum>>}
 */
async function init(
    options: ChumSyncOptions,
    events: Omit<ChumApi, 'promise'>
): Promise<VersionedObjectResult<Chum>> {
    const {
        connection,
        localPersonId,
        remotePersonId,
        chumName,
        localInstanceName,
        remoteInstanceName,
        keepRunning = false,
        pollInterval = 5000,
        disableImporter = false,
        disableExporter = false
    } = options;

    // Guard: Prevent duplicate CHUM instances on the same connection
    // This can happen during reconnection when startChumProtocol is called multiple times
    // before the previous instance completes or fails
    if (activeChums.has(connection.connId)) {
        console.warn(`[CHUM-SYNC] WARNING: CHUM already active on connId=${connection.connId}, skipping duplicate start`);
        MessageBus.send('log', `[${connection.connId}] CHUM already active, skipping duplicate start`);
        // Return a dummy result - the active CHUM will handle this connection
        // We need to wait for the connection to close to properly return
        await connection.promise.catch(() => {});
        const existingChum = activeChums.get(connection.connId);
        if (existingChum) {
            return {
                obj: existingChum,
                hash: '' as SHA256Hash<Chum>,
                idHash: '' as SHA256IdHash<Chum>,
                timestamp: Date.now(),
                status: 'exists' as const
            } as VersionedObjectResult<Chum>;
        }
        throw createError('CS-DUP', {connId: connection.connId});
    }

    // Guard: Prevent duplicate CHUM sessions to the same remote peer
    // When both sides initiate connections simultaneously, we only need one CHUM session
    const existingSessionConnId = activePeerSessions.get(remotePersonId);
    if (existingSessionConnId !== undefined) {
        console.warn(`[CHUM-SYNC] WARNING: CHUM already active for peer ${remotePersonId.substring(0,8)} on connId=${existingSessionConnId}, skipping duplicate (new connId=${connection.connId})`);
        MessageBus.send('log', `[${connection.connId}] CHUM already active for peer ${remotePersonId.substring(0,8)}, skipping`);
        // Close this redundant connection - the existing one will handle sync
        connection.close(`Duplicate CHUM session to peer ${remotePersonId.substring(0,8)}`);
        await connection.promise.catch(() => {});
        const existingChum = activeChums.get(existingSessionConnId);
        if (existingChum) {
            return {
                obj: existingChum,
                hash: '' as SHA256Hash<Chum>,
                idHash: '' as SHA256IdHash<Chum>,
                timestamp: Date.now(),
                status: 'exists' as const
            } as VersionedObjectResult<Chum>;
        }
        throw createError('CS-DUP-PEER', {remotePersonId, existingSessionConnId, newConnId: connection.connId});
    }

    MessageBus.send(
        'log',
        `[${connection.connId}] Chum, local: ${localInstanceName}, remote: ${remoteInstanceName}, import: ${!disableImporter}, export: ${!disableExporter}`
    );

    if (localPersonId === undefined || remotePersonId === undefined) {
        throw createError('CS-INIT1', {localPersonId, remotePersonId});
    }

    connection.promise
        .then(() => MessageBus.send('log', `[${connection.connId}] CONECTION CLOSED`))
        .catch(err => MessageBus.send('alert', `[${connection.connId}] CONECTION CLOSED ERR`, err));

    // Tp get the exact same Chum ID on both sides we order ID properties "instance" (name) and
    // "person" in the same way on both sides. Of course, this means the position in the tuple
    // no longer provides the information about which is the remote and which is the local info.
    const order = localInstanceName < remoteInstanceName;

    const chumObj: Chum = {
        $type$: 'Chum',
        name: chumName,
        instance: order
            ? [localInstanceName, remoteInstanceName]
            : [remoteInstanceName, localInstanceName],
        person: order ? [localPersonId, remotePersonId] : [remotePersonId, localPersonId],
        highestRemoteTimestamp: 0,
        // The importer and exporter are configured below to add their transfers directly to
        // these arrays
        AtoBObjects: [],
        AtoBIdObjects: [],
        AtoBBlob: [],
        AtoBClob: [],
        BtoAObjects: [],
        BtoAIdObjects: [],
        BtoABlob: [],
        BtoAClob: [],
        BtoAExists: 0,
        statistics: undefined,
        errors: []
    };

    // Register Chum for push notification filtering (don't notify sender about their own objects)
    activeChums.set(connection.connId, chumObj);
    // Initialize pending imports set for this connection
    pendingImports.set(connection.connId, new Set());
    // Register active peer session to prevent duplicate connections
    activePeerSessions.set(remotePersonId, connection.connId);

    // If any stored data was already exchanged letting the entire Chum object creation fail is
    // counterproductive since we would lose the log of the exchange entirely. That is why
    // errors are logged and the Chum object creation is allowed to go ahead in that case.
    function logError(err: ErrorWithCode): void {
        MessageBus.send('log', `[${connection.connId}] Failure during chum service execution`, err);

        // Exclude errors from websocket-promisifier remote requests that failed due to the
        // connection having been closed. Since connection failures are not rare and not
        // (usually, if the code is correct) a code issue, and we cannot do anything about it,
        // this is an issue of an incomplete chum exchange, which is not an exception but an
        // expected problem, that needs to be detected and handled on a higher level, not on one
        // failed function and a lower level error.
        if (!err.code?.startsWith('WSP-ONCL')) {
            chumObj.errors.push(err);
        }
    }

    chumStartEvent.dispatch(options);

    let exporterPromise: Promise<void>;
    if (disableExporter) {
        exporterPromise = Promise.resolve();
    } else {
        const exporter = createChumExporter({
            ws: connection,
            remotePersonId,
            objectFilter: options.objectFilter,
            setupPromise: options.setupPromise,
            onBlobSent: hash => chumObj.AtoBBlob.push(hash),
            onClobSent: hash => chumObj.AtoBClob.push(hash),
            onIdObjectSent: hash => chumObj.AtoBIdObjects.push(hash),
            onObjectSent: hash => chumObj.AtoBObjects.push(hash),
            onError: logError
        });

        // Register this exporter's notify function for push notifications
        // Wait for setupPromise to ensure both sides have completed their handshake
        // before sending notifications (prevents race where we notify before remote
        // importer has registered its service handlers)
        if (options.setupPromise) {
            options.setupPromise.then(() => {
                activeExporterNotifiers.set(connection.connId, exporter.notifyNewContent);
            });
        } else {
            activeExporterNotifiers.set(connection.connId, exporter.notifyNewContent);
        }

        // Wrap the promise to unregister when exporter finishes
        exporterPromise = exporter.promise.finally(() => {
            activeExporterNotifiers.delete(connection.connId);
        });
    }

    let importerPromise: Promise<void>;
    if (disableImporter) {
        importerPromise = connection.promise.then(() => {});
    } else {
        const connPendingImports = pendingImports.get(connection.connId)!;
        importerPromise = createChumImporter({
              ws: connection,
              keepRunning,
              pollInterval,
              onFirstSync: events.onFullSync.dispatch,
              onBlobSaved: hash => chumObj.BtoABlob.push(hash),
              onClobSaved: hash => chumObj.BtoAClob.push(hash),
              onIdObjectSaved: hash => chumObj.BtoAIdObjects.push(hash),
              onObjectSaved: hash => chumObj.BtoAObjects.push(hash),
              // Pre-storage callbacks: register hash BEFORE storage so wasImportedFrom() works
              // during storage event (prevents notifying sender about their own objects)
              onBeforeBlobStore: hash => connPendingImports.add(hash),
              onBeforeClobStore: hash => connPendingImports.add(hash),
              onBeforeIdObjectStore: hash => connPendingImports.add(hash),
              onBeforeObjectStore: hash => connPendingImports.add(hash),
              onImportBatch: async (batch) => {
                  await chumImportBatchEvent.dispatchAsync({
                      connectionId: connection.connId,
                      localPersonId,
                      remotePersonId,
                      chumName: options.chumName,
                      usesImportFilter: !!options.importFilter,
                      batch
                  });
              },
              onError: logError,
              importFilter: options.importFilter
          });
    }

    try {
        MessageBus.send('log', `[${connection.connId}] AWAIT IMPORTER AND EXPORTER PROMISE`);
        await Promise.all([exporterPromise, importerPromise]);

        connection.close(
            `Chum ended [${connection.connId}] normally. Error count ${chumObj.errors.length}`
        );

        MessageBus.send('log', `[${connection.connId}] AWAIT IMPORTER AND EXPORTER PROMISE - DONE`);
    } catch (err) {
        connection.close(`Chum ended [${connection.connId}] with error: ${err}`);

        MessageBus.send(
            'log',
            `[${connection.connId}] AWAIT IMPORTER AND EXPORTER PROMISE - DONE WITH ERRORS`,
            err
        );

        // POLICY DECISION
        // If nothing was transferred, yet we don't bother writing a Chum object. As soon as
        // something was transferred we have to log it though, i.e. we write a Chum object and
        // log the error inside instead of throwing the error. After all, _some_ exchange took
        // place, that is not a total error.
        if (nrOfTotalLoggedTransfers(chumObj) === 0) {
            throw err;
        }
    } finally {
        try {
            chumObj.statistics = await connection.promise;
        } catch (err) {
            // Websocket errors are websocket close codes other than CLOSE_CODES.NORMAL and
            // CLOSE_CODES.PARTNER_DISCONNECT (defined in websocket-promisifier.js). Both importer
            // and exporter ignore websocket error state, they only care about that the connection
            // was closed. That means we have to treat errors here (by logging them in the Chum
            // object). There is no action, we don't really care much why a connection was closed,
            // the synchronization attempts to do what it can and when it's over. We assume the
            // connection _always_ is unreliable to begin with.
            // Both importer and exporter ignore websocket error state, they only care about
            // that the connection was closed. That means we have to treat errors here (by
            // logging them in the Chum object). There is no action, we don't really care much
            // why a connection was closed, the synchronization attempts to do what it can and
            // when it's over, it's over. We assume the connection _always_ is unreliable to
            // begin with.
            // Exclude WSP-ONCL errors (connection closed with pending requests) - these are
            // expected during premature disconnects and shouldn't be logged as errors.
            const errorWithCode = err as ErrorWithCode;
            if (!errorWithCode.code?.startsWith('WSP-ONCL')) {
                chumObj.errors.push(err);
            }
        }

        // Unregister Chum from push notification filtering
        activeChums.delete(connection.connId);
        pendingImports.delete(connection.connId);
        // Remove peer session tracking (only if this connection owns it)
        if (activePeerSessions.get(remotePersonId) === connection.connId) {
            activePeerSessions.delete(remotePersonId);
        }

        chumEndEvent.dispatch(options);
    }

    MessageBus.send(
        'debug',
        `[${connection.connId}] FINAL new Chum object: ${JSON.stringify(chumObj, null, 4)}`
    );

    const storedChumResult = await storeVersionedObject(chumObj, STORE_AS.MERGE);

    MessageBus.send(
        'log',
        `[${connection.connId}] END of chum-sync, Chum object HASH ${storedChumResult.hash} ID-HASH ${storedChumResult.idHash}`
    );

    chumObj.errors.forEach((err, idx) =>
        MessageBus.send(
            'log',
            `[${connection.connId}] Chum Error: ${idx + 1} of ${chumObj.errors.length}`,
            err
        )
    );

    return storedChumResult;
}

/**
 * This function executes a Chum synchronization between two ONE instances and when done stores
 * a new Chum object with a log of what was exchanged.
 *
 * @static
 * @async
 * @param {ChumSyncOptions} options
 * @returns {ChumApi} The api that can be used to get more information from the chum.
 */
export function createChum(options: ChumSyncOptions): ChumApi {
    MessageBus.send('log', `CHUM OPTIONS: ${JSON.stringify(options)}`);

    const events = {
        onFullSync: createEventSource<void>(),
        onBlobSaved: createEventSource<FileCreation<BLOB>>(),
        onClobSaved: createEventSource<FileCreation<CLOB>>(),
        onIdObjectSaved: createEventSource<IdFileCreation>(),
        onObjectSaved: createEventSource<AnyObjectCreation>()
    };

    return {
        promise: init(options, events),
        ...events
    };
}
