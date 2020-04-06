/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires */
import {
    AnyObject,
    AuthenticatedContact,
    Chum,
    SHA256Hash,
    VersionedObjectResult
} from '@OneCoreTypes';
import {createMessageBus} from '../lib/message-bus';
import {CommunicationManagerAPI, createCommunicationManager} from '../lib/communication-manager';
import {initInstance, closeInstance} from '../lib/instance';
import {PairingInformation} from '../lib/communication-creator';
import {ChumSyncOptions} from '../lib/chum-sync';
import {createSingleObjectThroughImpurePlan} from '../lib/plan';
import {exists} from '../lib/storage';
import {calculateIdHashOfObj} from '../lib/util/object';
import {ensureHash} from '../lib/util/type-checks';
import {CONFIGURATION, FUNCTION} from './_communication_manager_common';
import {isFunction} from '../lib/util/type-checks-basic';
import * as Logger from '../lib/logger';

Logger.start({includeInstanceName: true});

const MessageBus = createMessageBus('test:communication-manager-bob');

let firstCommunicationManager: CommunicationManagerAPI;
let nextCommunicationManager: CommunicationManagerAPI;
let takeOverCommunicationManager: CommunicationManagerAPI;
let generatedPairingInformation: PairingInformation;
let authenticatedContact: AuthenticatedContact;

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
    firstCommunicationManager = createCommunicationManager();
    nextCommunicationManager = createCommunicationManager();
    takeOverCommunicationManager = createCommunicationManager();
}

/**
 * Generate the pairing information for the fist connection (when the public keys need to be
 * exchanged) and return those generated information.
 * @returns {Promise<PairingInformation>}
 */
async function generateFirstPairingInformation(): Promise<PairingInformation> {
    generatedPairingInformation = await firstCommunicationManager.getFirstPairingInformation();
    return generatedPairingInformation;
}

async function generateTakeOverPairingInformation(): Promise<PairingInformation> {
    generatedPairingInformation = await takeOverCommunicationManager.getFirstPairingInformation(
        true
    );
    takeOverCommunicationManager.setPassword(CONFIGURATION.bob.instanceOptions.secret);
    return generatedPairingInformation;
}

/**
 * Connect Bob to web sockets server without knowing Alice's information.
 * @returns {Promise<void>}
 */
async function connectFirstTime(): Promise<void> {
    const authenticatedContactResponse = await firstCommunicationManager.connectFirstTime(
        CONFIGURATION.commServerUrl,
        generatedPairingInformation,
        false
    );

    if (authenticatedContactResponse) {
        authenticatedContact = authenticatedContactResponse;
    }
}

async function connectForTakeOver(): Promise<void> {
    await takeOverCommunicationManager.connectFirstTime(
        CONFIGURATION.commServerUrl,
        generatedPairingInformation,
        false
    );
}

/**
 * Connect Bob to web sockets server when Alice public key is known.
 * @returns {Promise<void>}
 */
async function connectNextTime(): Promise<void> {
    await nextCommunicationManager.connectNextTime(
        CONFIGURATION.commServerUrl,
        authenticatedContact,
        false
    );
}

/**
 * Close all existing connections - both web sockets connections and the existing instance.
 */
function closeAllConnections(): void {
    if (firstCommunicationManager) {
        firstCommunicationManager.closeConnection();
    }

    if (nextCommunicationManager) {
        nextCommunicationManager.closeConnection();
    }

    if (takeOverCommunicationManager) {
        takeOverCommunicationManager.closeConnection();
    }

    closeInstance();
}

async function emptyChum(): Promise<VersionedObjectResult<Chum>> {
    MessageBus.send('log', 'Running "emptyChum"');

    const bobIdHash = await calculateIdHashOfObj({
        type: 'Person',
        email: CONFIGURATION.bob.instanceOptions.email
    });

    const connection = firstCommunicationManager.getWebSocketPromisifier();
    const defaultInitialChumObj: ChumSyncOptions = {
        connection,
        chumName: 'MochaTest',
        localInstanceName: CONFIGURATION.alice.instanceOptions.name,
        remoteInstanceName: CONFIGURATION.bob.instanceOptions.name,
        personForAuthAtRemote: bobIdHash,
        secretForAuthAtRemote: 'password' as SHA256Hash,
        getStopFunction: (wsClose: any) => wsClose,
        keepRunning: false,
        maxNotificationDelay: 20
    };

    return createSingleObjectThroughImpurePlan({module: '@one/chum-sync'}, defaultInitialChumObj);
}

async function checkExistence(hash: SHA256Hash): Promise<boolean> {
    return await exists(hash);
}

process.on('message', (msg) => {
    MessageBus.send('log', 'Received message ' + JSON.stringify(msg.type));

    try {
        switch (msg.type) {
            case FUNCTION.init: {
                init()
                    .then(() => send({id: msg.id}))
                    .catch((err) => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.generateFirstPairingInformation: {
                generateFirstPairingInformation()
                    .then((result) => send({id: msg.id, data: result}))
                    .catch((err) => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.connectFirstTime: {
                connectFirstTime()
                    .then(() => send({id: msg.id}))
                    .catch((err) => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.connectNextTime: {
                connectNextTime()
                    .then(() => send({id: msg.id}))
                    .catch((err) => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.closeAllConnections: {
                closeAllConnections();
                send({id: msg.id});
                process.exit(1);
                break;
            }

            case FUNCTION.generateTaveOverPairingInformation: {
                generateTakeOverPairingInformation()
                    .then((result) => send({id: msg.id, data: result}))
                    .catch((err) => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }

            case FUNCTION.connectForTakeOver: {
                connectForTakeOver()
                    .then(() => send({id: msg.id}))
                    .catch((err) => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }

            case FUNCTION.checkExistence: {
                MessageBus.send('log', 'Running "checkExistence"');

                checkExistence(ensureHash(msg.data))
                    .then((result) => send({id: msg.id, data: result}))
                    .catch((err) => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }

            case FUNCTION.emptyChum: {
                emptyChum()
                    .then((result) => send({id: msg.id, data: result}))
                    .catch((err) => {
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
