import {createChum} from '@refinio/one.core-exp/lib/chum-sync.js';
import {createMessageBus} from '@refinio/one.core-exp/lib/message-bus.js';
import type {Instance} from '@refinio/one.core-exp/lib/recipes.js';
import type {Person} from '@refinio/one.core-exp/lib/recipes.js';
import {getIdObject} from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import {createWebsocketPromisifier} from '@refinio/one.core-exp/lib/websocket-promisifier.js';

const MessageBus = createMessageBus('Protocols/StartChum');

/**
 * Starts the corresponding chum connection.
 *
 * @param conn
 * @param localPublicInstanceKey - This key is just used to get unique chum objects for
 * connections.
 * @param remotePublicInstanceKey - This key is just used to get unique chum objects for
 * connections.
 * @param localPersonId
 * @param remotePersonId
 * @param protocol
 * @param initiatedLocally
 * @param keepRunning
 */
import type Connection from '../../Connection/Connection.js';
import type {OEvent} from '../../OEvent.js';
import type {Protocols} from './CommunicationInitiationProtocolMessages.js';

export async function startChumProtocol(
    conn: Connection,
    localPersonId: SHA256IdHash<Person>,
    localInstanceId: SHA256IdHash<Instance>,
    remotePersonId: SHA256IdHash<Person>,
    remoteInstanceId: SHA256IdHash<Instance>,
    initiatedLocally: boolean,
    connectionRoutesGroupName: string,
    onProtocolStart: OEvent<
        (
            initiatedLocally: boolean,
            localPersonId: SHA256IdHash<Person>,
            localInstanceId: SHA256IdHash<Instance>,
            remotePersonId: SHA256IdHash<Person>,
            remoteInstanceId: SHA256IdHash<Instance>,
            protocol: Protocols
        ) => void
    >,
    disableImporter: boolean = false,
    disableExporter: boolean = false,
    objectFilter?: (hash: SHA256Hash | SHA256IdHash, type: string) => Promise<boolean>,
    importFilter?: (hash: SHA256Hash | SHA256IdHash, type: string) => Promise<boolean>
) {
    const t0 = Date.now();
    const role = initiatedLocally ? 'ACCEPTOR' : 'CREATOR';
    MessageBus.send('log', `[${conn.id}] [CHUM] [${role}] Starting t=0ms`);

    // Disable PromisePlugin queueing - CHUM uses websocket-promisifier for message handling,
    // not waitForMessage(). Without this, messages pile up and overflow the queue.
    conn.promisePlugin().disableQueueing();

    const websocketPromisifierAPI = createWebsocketPromisifier(conn);
    MessageBus.send('log', `[${conn.id}] [CHUM] [${role}] Promisifier created t=${Date.now() - t0}ms`);

    // Control flow uses setupPromise to coordinate exporter registration with access rights setup:
    // 1. Start CHUM with setupPromise - exporter registers immediately, getAccessibleRoots waits
    // 2. Run emitAll() for access rights setup
    // 3. Resolve setupPromise - getAccessibleRoots can now return data
    //
    // This eliminates the race condition where the remote importer queries our exporter
    // before emitAll() completes (getProtocolVersion works immediately, getAccessibleRoots waits).

    let resolveSetup: () => void;
    const setupPromise = new Promise<void>(resolve => {
        resolveSetup = resolve;
    });

    const t1 = Date.now();
    const chumPromise = createChum({
        connection: websocketPromisifierAPI,
        localPersonId,
        remotePersonId,
        chumName: connectionRoutesGroupName,
        localInstanceName: (await getIdObject(localInstanceId)).name,
        remoteInstanceName: (await getIdObject(remoteInstanceId)).name,
        keepRunning: true,
        disableImporter,
        disableExporter,
        objectFilter,
        importFilter,
        setupPromise
    }).promise;
    MessageBus.send('log', `[${conn.id}] [CHUM] [${role}] createChum() returned t=${Date.now() - t0}ms (took ${Date.now() - t1}ms)`);

    // Run emitAll() to set up access rights while exporter is already registered
    const t2 = Date.now();
    MessageBus.send('log', `[${conn.id}] [CHUM] [${role}] Calling emitAll (onProtocolStart) t=${Date.now() - t0}ms`);
    await onProtocolStart.emitAll(
        initiatedLocally,
        localPersonId,
        localInstanceId,
        remotePersonId,
        remoteInstanceId,
        'chum'
    );
    MessageBus.send('log', `[${conn.id}] [CHUM] [${role}] emitAll complete t=${Date.now() - t0}ms (took ${Date.now() - t2}ms)`);

    // Setup complete - unblock getAccessibleRoots
    resolveSetup!();
    MessageBus.send('log', `[${conn.id}] [CHUM] [${role}] 🔓 setupPromise resolved - exporter unblocked t=${Date.now() - t0}ms`);

    await chumPromise;
    MessageBus.send('log', `[${conn.id}] [CHUM] [${role}] 🏁 Protocol ended t=${Date.now() - t0}ms`);
}
