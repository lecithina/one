/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires */
import type {ChumSyncOptions} from '../lib/chum-sync';
import type {PairingInformation} from '../lib/communication-creator';
import type {CommunicationManagerAPI} from '../lib/communication-manager';
import {createCommunicationManager} from '../lib/communication-manager';
import {closeInstance, getInstanceIdHash, initInstance} from '../lib/instance';
import {createMessageBus} from '../lib/message-bus';
import {createSingleObjectThroughImpurePlan} from '../lib/plan';
import type {Chum} from '../lib/recipes';
import type {VersionedObjectResult} from '../lib/storage';
import {exists} from '../lib/storage';
import type {AnyObject} from '../lib/util/object';
import type {SHA256Hash} from '../lib/util/type-checks';
import {ensureHash} from '../lib/util/type-checks';
import {isFunction} from '../lib/util/type-checks-basic';
import {CONFIGURATION, FUNCTION} from './_communication_manager_common';
// import * as Logger from '../lib/logger';
import {deleteTestDB} from './_helpers';

// Logger.start({includeInstanceName: true, types: ['error']});

const MessageBus = createMessageBus('test:communication-manager-bob-chum');

let dummyCommunicationManager: CommunicationManagerAPI;
let aliceCommunicationManager: CommunicationManagerAPI;
let generatedPairingInformation: PairingInformation;

/**
 * This function is used for sending messages to Alice.
 * @param {AnyObject} obj
 */
function send(obj: AnyObject): void {
    if (!isFunction(process.send)) {
        throw new Error('process.send is not defined');
    }

    process.send(JSON.stringify(obj));
}

/**
 * Initialise Bob's instance and create a communication manager for Bob.
 * @returns {Promise<PairingInformation>}
 */
async function init(): Promise<void> {
    await initInstance(CONFIGURATION.bob.instanceOptions);

    const instanceIdHash = getInstanceIdHash();

    if (instanceIdHash !== undefined) {
        dummyCommunicationManager = createCommunicationManager(instanceIdHash);
        aliceCommunicationManager = createCommunicationManager(instanceIdHash);
    }
}

/**
 * Generate the pairing information for the fist connection (when the public keys need to be
 * exchanged) and return those generated information.
 * @param {CommunicationManagerAPI} communicationManager
 * @returns {Promise<PairingInformation>}
 */
async function generateFirstPairingInformation(
    communicationManager: CommunicationManagerAPI
): Promise<PairingInformation> {
    generatedPairingInformation = await communicationManager.getFirstPairingInformation();
    return generatedPairingInformation;
}

/**
 * Connect Bob to web sockets server without knowing Alice's information.
 * @param {CommunicationManagerAPI} communicationManager
 * @returns {Promise<void>}
 */
async function connectFirstTime(communicationManager: CommunicationManagerAPI): Promise<void> {
    await communicationManager.connectFirstTime(
        CONFIGURATION.commServerUrl,
        generatedPairingInformation,
        false
    );
}

/**
 * Close all existing connections - both web sockets connections and the existing instance.
 */
async function closeAllConnections(): Promise<void> {
    if (dummyCommunicationManager) {
        dummyCommunicationManager.closeConnection();
    }

    if (aliceCommunicationManager) {
        aliceCommunicationManager.closeConnection();
    }

    closeInstance();

    await deleteTestDB();
}

async function emptyChum(
    communicationManager: CommunicationManagerAPI
): Promise<VersionedObjectResult<Chum>> {
    MessageBus.send('log', 'Running "emptyChum"');

    const connection = communicationManager.getWebSocketPromisifier();
    const defaultInitialChumObj: ChumSyncOptions = {
        connection,
        chumName: 'MochaTest',
        localInstanceName: CONFIGURATION.alice.instanceOptions.name,
        remoteInstanceName: CONFIGURATION.bob.instanceOptions.name,
        keepRunning: false,
        maxNotificationDelay: 20
    };

    return createSingleObjectThroughImpurePlan({module: '@one/chum-sync'}, defaultInitialChumObj);
}

async function checkExistence(hash: SHA256Hash): Promise<boolean> {
    return await exists(hash);
}

process.on('message', msg => {
    MessageBus.send('log', 'Received message ' + JSON.stringify(msg.type));

    try {
        switch (msg.type) {
            case FUNCTION.init: {
                init()
                    .then(() => send({id: msg.id}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.generateFirstPairingInformation: {
                generateFirstPairingInformation(aliceCommunicationManager)
                    .then(result => send({id: msg.id, data: result}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.generateFirstPairingInformationDummy: {
                generateFirstPairingInformation(dummyCommunicationManager)
                    .then(result => send({id: msg.id, data: result}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.connectFirstTime: {
                connectFirstTime(aliceCommunicationManager)
                    .then(() => send({id: msg.id}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.connectFirstTimeDummy: {
                connectFirstTime(dummyCommunicationManager)
                    .then(() => send({id: msg.id}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.closeAllConnections: {
                closeAllConnections()
                    .then(() => {
                        send({id: msg.id});
                        process.exit(1);
                    })
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.checkExistence: {
                MessageBus.send('log', 'Running "checkExistence"');

                checkExistence(ensureHash(msg.data))
                    .then(result => send({id: msg.id, data: result}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.emptyChum: {
                emptyChum(aliceCommunicationManager)
                    .then(result => send({id: msg.id, data: result}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.emptyChumDummy: {
                emptyChum(dummyCommunicationManager)
                    .then(result => send({id: msg.id, data: result}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            default: {
                console.error(`Unknown function ${msg.type}`);
            }
        }
    } catch (err) {
        MessageBus.send('error', err);
    }
});
