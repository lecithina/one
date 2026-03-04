/* eslint-disable no-await-in-loop */
/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

import {PROTOCOL_VERSION} from './chum-base.js';
import {ExporterClient} from './chum-importer-exporterclient.js';
import {createError, type ErrorWithCode} from './errors.js';
import {createMessageBus} from './message-bus.js';
import type {
    BLOB,
    CLOB,
    OneIdObjectTypes,
    OneObjectTypes,
    OneVersionedObjectTypes,
    VersionNode
} from './recipes.js';
import {CREATION_STATUS, type AnyObjectCreation} from './storage-base-common.js';
import {getObject} from './storage-unversioned-objects.js';
import {
    getCurrentVersionNode,
    getIdObject,
    getLastNodeFromArray,
    MERGE_AS,
    mergeVersionWithCurrent
} from './storage-versioned-objects.js';
import type {IdFileCreation} from './storage-versioned-objects.js';
import {exists} from './system/storage-base.js';
import type {
    AccessibleIdObject,
    AccessibleUnversionedObject,
    AccessibleVersionedObject,
    AccessibleVersionNode
} from './util/determine-accessible-hashes.js';
import {determineChildren, determineChildrenForIdObject} from './util/determine-children.js';
import type {ChildObject} from './util/determine-children.js';
import {calculateIdHashOfObj} from './util/object.js';
import {retry, wait} from './util/promise.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';
import type {WebsocketPromisifierAPI} from './websocket-promisifier.js';
import {UNKNOWN_SERVICE} from './websocket-request-handler.js';

/**
 * Options for the chum importer.
 *
 * @private
 * @typedef {object} ChumImporterOptions
 * @property {WebsocketPromisifierAPI} ws - Websocket-promisifier API-object
 * @property {boolean} [keepRunning=false] - If true, then the importer will wait for new data
 * after the initial sync
 * @property {number} [pollInterval=5000] - KeepRunning interval between polls (in ms)
 * @property {function(SHA256Hash):void} onBlobSaved - Emitted after a blob was imported
 * @property {function(SHA256Hash):void} onClobSaved - Emitted after a clob was imported
 * @property {function(SHA256IdHash):void} onIdObjectSaved - Emitted after an id-object was imported
 * @property {function(SHA256Hash):void} onObjectSaved  - Emitted after an object was imported
 * @property {function(Error):void} onError - Emitted on error. Importer does not necessarily
 *                                            terminate
 */
export interface ChumImporterOptions {
    ws: WebsocketPromisifierAPI;
    keepRunning?: boolean;
    pollInterval?: number;
    onFirstSync?: () => void;
    onObjectSaved: (hash: SHA256Hash, type?: string) => void;
    onIdObjectSaved: (hash: SHA256IdHash, type?: string) => void;
    onBlobSaved: (hash: SHA256Hash<BLOB>) => void;
    onClobSaved: (hash: SHA256Hash<CLOB>) => void;
    // Pre-storage callbacks - called BEFORE storage to register pending imports
    // (needed because storage events fire synchronously during store)
    onBeforeObjectStore?: (hash: SHA256Hash) => void;
    onBeforeIdObjectStore?: (hash: SHA256IdHash) => void;
    onBeforeBlobStore?: (hash: SHA256Hash<BLOB>) => void;
    onBeforeClobStore?: (hash: SHA256Hash<CLOB>) => void;
    onImportBatch?: (batch: ImportBatch) => Promise<void> | void;
    onError: (err: ErrorWithCode) => void;
    importFilter?: (hash: SHA256Hash | SHA256IdHash, type: string) => Promise<boolean>;
}

export type ImportedObjectKind = 'object' | 'id' | 'blob' | 'clob';

export interface ImportedObjectRef {
    kind: ImportedObjectKind;
    hash: string;
    type: string;
}

export interface ImportBatch {
    startedAtMs: number;
    completedAtMs: number;
    imported: ImportedObjectRef[];
}

const MessageBus = createMessageBus('chum-importer');

// Minimum wait between sync cycles to prevent tight loops
const MIN_SYNC_INTERVAL_MS = 1000;
// Maximum consecutive errors before extended backoff
const MAX_CONSECUTIVE_ERRORS = 5;
// Backoff time per consecutive error
const ERROR_BACKOFF_MS = 2000;

/**
 * Function that creates a ChumImporter instance.
 *
 * ## End conditions
 *
 * 1. Loss of connection (connection error state does not matter)
 * 2. A full synchronization means there is nothing left to do - if keepRunning === false
 * 3. Any error ends the importer (incl. errors in detached functions)
 *
 * @static
 * @async
 * @param {ChumImporterOptions} options - An object with options
 * @returns {Promise<number>} Returns the time on the remote instance as milliseconds since
 * 1/1/1970 timestamp before which we have all top level accessible objects
 */
export async function createChumImporter(options: ChumImporterOptions): Promise<void> {
    const {keepRunning, pollInterval, ws} = options;
    let onFirstSyncDone = false;
    let consecutiveErrors = 0;
    let lastSyncStartTime = 0;
    let currentCycleImports: ImportedObjectRef[] = [];

    // #### Push notification handling ####
    // Create a resettable promise that resolves when a push notification is received
    let pushNotificationResolve: (() => void) | null = null;

    function createPushNotificationPromise(): Promise<void> {
        return new Promise<void>(resolve => {
            pushNotificationResolve = resolve;
        });
    }

    let pushNotificationPromise = createPushNotificationPromise();

    const newAccessibleRoot = (): void => {
        MessageBus.send('log', `[${ws.connId}] PUSH: New content notification received`);
        // Resolve current promise to wake up the wait loop
        if (pushNotificationResolve) {
            pushNotificationResolve();
            // Reset for next notification
            pushNotificationPromise = createPushNotificationPromise();
        }
    };

    function logError(err: ErrorWithCode): void {
        MessageBus.send('log', `[${exporterClient.connId}] BAD REQUEST`, err);
    }

    let connected = true;

    function handleDisconnect(): void {
        connected = false;
        // Also resolve push notification promise to unblock wait loop on disconnect
        if (pushNotificationResolve) {
            pushNotificationResolve();
        }
    }

    // #### Exporter client ####

    const exporterClient = new ExporterClient(ws, options.importFilter);
    exporterClient.onBlobStored = hash => {
        currentCycleImports.push({kind: 'blob', hash, type: 'BLOB'});
        options.onBlobSaved(hash);
    };
    exporterClient.onClobStored = hash => {
        currentCycleImports.push({kind: 'clob', hash, type: 'CLOB'});
        options.onClobSaved(hash);
    };
    exporterClient.onIdObjectStored = (hash, type) => {
        currentCycleImports.push({kind: 'id', hash, type: type ?? 'unknown'});
        options.onIdObjectSaved(hash, type);
    };
    exporterClient.onObjectStored = (hash, type) => {
        currentCycleImports.push({kind: 'object', hash, type: type ?? 'unknown'});
        options.onObjectSaved(hash, type);
    };
    // Pre-storage callbacks (called BEFORE storage to register pending imports)
    exporterClient.onBeforeBlobStore = options.onBeforeBlobStore;
    exporterClient.onBeforeClobStore = options.onBeforeClobStore;
    exporterClient.onBeforeIdObjectStore = options.onBeforeIdObjectStore;
    exporterClient.onBeforeObjectStore = options.onBeforeObjectStore;
    exporterClient.onNewAccessibleRoot = newAccessibleRoot;
    exporterClient.onError = logError;
    exporterClient.onDisconnect = handleDisconnect;
    exporterClient.start();

    MessageBus.send('log', `[${exporterClient.connId}] EXPORTER STARTED`);

    try {
        await waitForRemoteExporterAndCheckProtocolVersions(exporterClient);

        while (connected) {
            lastSyncStartTime = Date.now();
            currentCycleImports = [];
            let syncHadErrors = false;

            const accessibleRootObjects = await exporterClient.getAccessibleRoots();

            MessageBus.send(
                'log',
                `[${ws.connId}] Received root hashes: ${JSON.stringify(accessibleRootObjects)}`
            );

            // separate version nodes by dataIdHash
            const versionNodesMap = new Map<SHA256IdHash, AccessibleVersionNode[]>();

            for (const root of accessibleRootObjects.values()) {
                MessageBus.send(
                    'debug',
                    `[${ws.connId}] Import root hash: ${JSON.stringify(root)}`
                );

                try {
                    if (root.type === 'unversioned') {
                        await processUnversionedObject(exporterClient, root);
                    } else if (root.type === 'versioned') {
                        await processVersionedObject(exporterClient, root);
                    } else if (root.type === 'id') {
                        await processIdObject(exporterClient, root);
                    } else if (root.type === 'version_node') {
                        const dataIdHash = root.dataIdHash;

                        if (!versionNodesMap.has(dataIdHash)) {
                            versionNodesMap.set(dataIdHash, []);
                        }
                        versionNodesMap.get(dataIdHash)?.push(root);
                    }
                } catch (e) {
                    // Do not stop the importer because the remote sent wrong hashes
                    syncHadErrors = true;
                    options.onError(e as ErrorWithCode);
                }
            }

            // process version nodes in parallel
            // Use .catch() on each promise to handle async errors properly
            await Promise.all(
                Array.from(versionNodesMap.values()).map(nodes =>
                    processVersionNodes(exporterClient, nodes).catch(e => {
                        // Do not stop the importer because the remote sent wrong hashes
                        syncHadErrors = true;
                        options.onError(e as ErrorWithCode);
                    })
                )
            );

            if (!onFirstSyncDone) {
                options.onFirstSync && options.onFirstSync();
                onFirstSyncDone = true;
            }

            if (options.onImportBatch) {
                try {
                    const uniqueImports = dedupeImportedObjects(currentCycleImports);
                    await options.onImportBatch({
                        startedAtMs: lastSyncStartTime,
                        completedAtMs: Date.now(),
                        imported: uniqueImports
                    });
                } catch (e) {
                    syncHadErrors = true;
                    options.onError(e as ErrorWithCode);
                }
            }

            // Track consecutive errors for backoff
            if (syncHadErrors) {
                consecutiveErrors++;
                MessageBus.send('log', `[${ws.connId}] Sync cycle had errors (consecutive: ${consecutiveErrors})`);
            } else {
                consecutiveErrors = 0;
            }

            if (keepRunning) {
                // Calculate minimum wait to prevent tight loops
                const elapsed = Date.now() - lastSyncStartTime;
                const minWait = MIN_SYNC_INTERVAL_MS - elapsed;

                // Add backoff if we're seeing consecutive errors
                const errorBackoff = consecutiveErrors > 0
                    ? Math.min(consecutiveErrors, MAX_CONSECUTIVE_ERRORS) * ERROR_BACKOFF_MS
                    : 0;

                const totalMinWait = Math.max(minWait, 0) + errorBackoff;

                // Wait for: minimum interval + backoff, OR poll interval, OR push notification
                // (whichever takes longer for min wait, whichever comes first for the rest)
                if (totalMinWait > 0) {
                    await wait(totalMinWait);
                }

                // Now wait for either poll interval OR push notification
                await Promise.race([
                    wait(pollInterval),
                    pushNotificationPromise
                ]);
            } else {
                await exporterClient.sendFin();
                break;
            }
        }

        MessageBus.send('log', `[${ws.connId}] IMPORTER ENDED GRACEFULLY`);
    } catch (err) {
        MessageBus.send('log', `[${ws.connId}] IMPORTER ENDED WITH ERROR`, err);
        throw err;
    } finally {
        exporterClient.stop();
    }
}

function dedupeImportedObjects(imports: ImportedObjectRef[]): ImportedObjectRef[] {
    const uniqueByKey = new Map<string, ImportedObjectRef>();
    for (const imported of imports) {
        const key = `${imported.kind}:${imported.hash}`;
        if (!uniqueByKey.has(key)) {
            uniqueByKey.set(key, imported);
        }
    }

    return Array.from(uniqueByKey.values());
}

// #### Private process functions ####

async function processUnversionedObject(
    exporterClient: ExporterClient,
    root: AccessibleUnversionedObject
): Promise<void> {
    if (await exists(root.hash)) {
        return;
    }

    await fetchObjectWithChildren(exporterClient, root.hash, root.oneType);
}

async function processVersionedObject(
    exporterClient: ExporterClient,
    root: AccessibleVersionedObject
): Promise<void> {
    // TODO Superfluous? ID object should be created by storeVersionedObject?
    if (!(await exists(root.idHash))) {
        await fetchIdObjectWithChildren(exporterClient, root.idHash, root.oneType);
    }

    if (!(await exists(root.hash))) {
        await fetchObjectWithChildren(exporterClient, root.hash, root.oneType);
    }
}

async function processVersionNodes(
    exporterClient: ExporterClient,
    nodes: AccessibleVersionNode[]
): Promise<void> {
    if (nodes.length === 0) {
        return;
    }

    const dataType = nodes[0].dataType;
    const nodeObjs: VersionNode[] = [];

    for (const node of nodes) {
        if (await exists(node.node)) {
            continue;
        }

        const nodeObj = await fetchObjectWithChildren(
            exporterClient,
            node.node,
            undefined,
            async obj => {
                const object = await getObject(obj.data);
                const objectIdHash = await calculateIdHashOfObj(object);

                if (node.dataIdHash !== objectIdHash) {
                    throw createError('CI-CCI1', {
                        dataIdHash: node.dataIdHash,
                        idHash: objectIdHash
                    });
                }

                const dataIdObject = await getIdObject(objectIdHash);

                if (node.dataType !== dataIdObject.$type$) {
                    throw createError('CI-CCI2', {
                        dataType: node.dataType,
                        type: dataIdObject.$type$
                    });
                }
            }
        );

        nodeObjs.push(nodeObj.obj);
    }

    // If all version nodes already existed, check if vhead exists.
    // A version node can exist in storage (from being fetched as a child object)
    // without a vhead being created. In that case, we still need to call
    // mergeVersionWithCurrent to create the vhead and fire onVersionedObj.
    if (nodeObjs.length === 0) {
        const idHash = nodes[0].dataIdHash;

        try {
            await getCurrentVersionNode(idHash);
            // vhead exists, nothing to do
            return;
        } catch (e: unknown) {
            if ((e as Error).name !== 'FileNotFoundError') {
                throw e;
            }
            // vhead doesn't exist - need to create it from existing version nodes

            try {
                // Load the existing version nodes and pick the latest one
                const existingNodes: VersionNode[] = [];
                for (const node of nodes) {
                    const nodeObj = await getObject(node.node) as VersionNode;
                    existingNodes.push(nodeObj);
                }

                if (existingNodes.length === 0) {
                    throw createError('CI-VHEAD1', {idHash, dataType, reason: 'No version nodes could be loaded'});
                }

                const latestNode = getLastNodeFromArray(existingNodes);
                const data = await getObject(latestNode.data);

                // Validate that calculated idHash matches expected
                const calculatedIdHash = await calculateIdHashOfObj(data);
                if (calculatedIdHash !== idHash) {
                    throw createError('CI-VHEAD2', {expectedIdHash: idHash, calculatedIdHash, dataType});
                }

                await mergeVersionWithCurrent({
                    obj: data,
                    idHash: calculatedIdHash,
                    hash: latestNode.data,
                    status: CREATION_STATUS.EXISTS,
                    timestamp: latestNode.creationTime
                }, MERGE_AS.REMOTE);
            } catch (vheadError: unknown) {
                throw vheadError;
            }
            return;
        }
    }

    // Some version nodes were newly fetched - pick latest and merge
    const expectedIdHash = nodes[0].dataIdHash;

    const node = getLastNodeFromArray(nodeObjs);
    const data = await getObject(node.data);

    // Validate that calculated idHash matches expected
    const calculatedIdHash = await calculateIdHashOfObj(data);
    if (calculatedIdHash !== expectedIdHash) {
        throw createError('CI-VHEAD3', {expectedIdHash, calculatedIdHash, dataType});
    }

    await mergeVersionWithCurrent({
        obj: data,
        idHash: calculatedIdHash,
        hash: node.data,
        status: CREATION_STATUS.EXISTS,
        timestamp: node.creationTime
    }, MERGE_AS.REMOTE);
}

async function processIdObject(
    exporterClient: ExporterClient,
    root: AccessibleIdObject
): Promise<void> {
    if (await exists(root.idHash)) {
        return;
    }

    MessageBus.send('log', `[${exporterClient.connId}] fetchIdObjectWithChildren: ${root.idHash}`);
    await fetchIdObjectWithChildren(exporterClient, root.idHash, root.oneType);
}

// #### Private fetch functions ####

/**
 * Fetch the object and all its children from the remote exporter.
 *
 * This will query the list of children and then iterate all of them bottom-up and store each
 * non-existing object until it reaches the root. This means that no holes in the object tree will
 * exist at any time
 *
 * @param {ExporterClient} client
 * @param {SHA256IdHash} hash
 * @param {OneObjectTypeNames} rootType
 * @param {Function} assertRootBeforeWrite
 * @returns {Promise<void>}
 */
async function fetchObjectWithChildren<T extends OneObjectTypes>(
    client: ExporterClient,
    hash: SHA256Hash<T>,
    rootType?: T['$type$'],
    assertRootBeforeWrite?: (obj: T) => Promise<void> | void
): Promise<AnyObjectCreation<T>> {
    console.log(`[FETCH] START fetchObjectWithChildren hash=${String(hash).substring(0, 8)}`);
    MessageBus.send('debug', `[${client.connId}] fetchObjectWithChildren: ${hash}`);

    const children = await client.getObjectChildren(hash);
    console.log(`[FETCH] Got ${children.length} children for hash=${String(hash).substring(0, 8)}`);

    MessageBus.send(
        'debug',
        `[${client.connId}] children for ${hash}: ${JSON.stringify(children)}`
    );

    // Reverse the children list, so that the children deepest in the tree are fetched first.
    children.reverse();

    console.log(`[FETCH] BEFORE fetchChildren for hash=${String(hash).substring(0, 8)}`);
    await fetchChildren(client, children);
    console.log(`[FETCH] AFTER fetchChildren for hash=${String(hash).substring(0, 8)}`);

    if (rootType === undefined) {
        console.log(`[FETCH] Calling client.fetchObject for hash=${String(hash).substring(0, 8)}`);
        return client.fetchObject(hash, async obj => {
            await assertChildrenOfObjInList(children.slice(0, children.length), obj);

            if (assertRootBeforeWrite) {
                await assertRootBeforeWrite(obj as T);
            }
        }) as Promise<AnyObjectCreation<T>>;
    } else {
        return client.fetchObjectWithType(hash, rootType, async obj => {
            await assertChildrenOfObjInList(children.slice(0, children.length), obj);

            if (assertRootBeforeWrite) {
                await assertRootBeforeWrite(obj);
            }
        });
    }
}

/**
 * Fetch the id object and all its children from the remote exporter.
 *
 * This will query the list of children and then iterate all of them bottom-up and store each
 * non-existing object until it reaches the root. This means that no holes in the object tree will
 * exist at any time
 *
 * @param {ExporterClient} client
 * @param {SHA256IdHash} idHash
 * @param {OneVersionedObjectTypeNames} rootType
 * @param {Function} assertRootBeforeWrite
 * @returns {Promise<void>}
 */
async function fetchIdObjectWithChildren<
    T extends OneVersionedObjectTypes = OneVersionedObjectTypes
>(
    client: ExporterClient,
    idHash: SHA256IdHash<T>,
    rootType?: T['$type$'],
    assertRootBeforeWrite?: (obj: T) => Promise<void> | void
): Promise<IdFileCreation<T>> {
    MessageBus.send('log', `[${client.connId}] fetchIdObjectWithChildren: ${idHash}`);

    const children = await client.getIdObjectChildren(idHash);

    MessageBus.send(
        'debug',
        `[${client.connId}] children for ${idHash}: ${JSON.stringify(children)}`
    );

    // Reverse the children list, so that the children deepest in the tree are fetched first.
    children.reverse();

    await fetchChildren(client, children);

    if (rootType === undefined) {
        return client.fetchIdObject(idHash, async obj => {
            await assertChildrenOfIdObjInList(children.slice(0, children.length), obj);

            if (assertRootBeforeWrite) {
                await assertRootBeforeWrite(obj as T);
            }
        }) as Promise<IdFileCreation<T>>;
    } else {
        return client.fetchIdObjectWithType(idHash, rootType, async obj => {
            await assertChildrenOfIdObjInList(children.slice(0, children.length), obj);

            if (assertRootBeforeWrite) {
                await assertRootBeforeWrite(obj);
            }
        });
    }
}

/**
 * Fetch the list of children from the exporter in the list order.
 *
 * @param {ExporterClient} client
 * @param {ChildObject[]} children
 * @returns {Promise<void>}
 */
async function fetchChildren(client: ExporterClient, children: ChildObject[]): Promise<void> {
    console.log(`[FETCH-CHILDREN] START fetchChildren: ${children.length} children`);
    for (let i = 0; i < children.length; ++i) {
        const child = children[i];
        console.log(`[FETCH-CHILDREN] Processing child ${i}/${children.length}: type=${child.type} hash=${String(child.hash).substring(0, 8)}`);

        if (await exists(child.hash)) {
            console.log(`[FETCH-CHILDREN] Child ${i} already exists, skipping`);
            continue;
        }
        console.log(`[FETCH-CHILDREN] Child ${i} does not exist, fetching...`);

        switch (child.type) {
            case 'blob':
                await client.fetchBLOB(child.hash);
                break;
            case 'clob':
                await client.fetchCLOB(child.hash);
                break;
            case 'id': {
                await client.fetchIdObject(
                    child.hash,
                    assertChildrenOfIdObjInList.bind(undefined, children.slice(0, i))
                );
                break;
            }
            case 'object': {
                await client.fetchObject(
                    child.hash,
                    assertChildrenOfObjInList.bind(undefined, children.slice(0, i))
                );
                break;
            }
        }
    }
}

// #### Assertion functions ####

async function assertChildrenOfObjInList(list: ChildObject[], obj: OneObjectTypes): Promise<void> {
    const children = await determineChildren(obj, false);

    await Promise.all(
        children.map(async child => {
            if (!list.find(elem => child.hash === elem.hash)) {
                throw createError('CI-ACO', {dep: child.hash, obj});
            }
        })
    );
}

async function assertChildrenOfIdObjInList(
    list: ChildObject[],
    obj: OneIdObjectTypes
): Promise<void> {
    const children = await determineChildrenForIdObject(obj, false);

    await Promise.all(
        children.map(async child => {
            if (!list.find(elem => child.hash === elem.hash)) {
                throw createError('CI-ACIDO', {dep: child.hash, obj});
            }
        })
    );
}

// #### Private other stuff ####

/**
 * Waits for the remote exporter to start and compares protocol versions.
 *
 * @param {ExporterClient} client
 * @returns {Promise<void>}
 */
async function waitForRemoteExporterAndCheckProtocolVersions(
    client: ExporterClient
): Promise<void> {
    // Retries until the remote exporter registered its services
    // Increased timeout to handle slow reconnections where the remote might take
    // time to detect the connection and start its CHUM exporter
    const remoteVersion = await retry(() => client.getProtocolVersion(), {
        delay: 500,
        retries: 30,  // 30 × 500ms = 15 seconds total
        shouldRetry: err => {
            const errorCode = err.cause?.code || err.code;
            // Retry on UNKNOWN_SERVICE (exporter not registered yet)
            // Also retry on timeout errors (remote might be slow to respond)
            // Don't retry on connection closed (WSP-ONCL) - connection is dead
            if (errorCode?.startsWith('WSP-ONCL')) {
                return false;  // Connection closed, don't retry
            }
            return errorCode === UNKNOWN_SERVICE || errorCode?.includes('TIMEOUT') || !errorCode;
        }
    });

    if (remoteVersion !== PROTOCOL_VERSION) {
        MessageBus.send(
            'alert',
            `[${client.connId}] CHUM PROTOCOL MISMATCH, local: ${PROTOCOL_VERSION}, remote: ${remoteVersion}`
        );

        throw createError('CS-MISMATCH', {
            connId: client.connId,
            local: PROTOCOL_VERSION,
            remote: remoteVersion
        });
    }
}
