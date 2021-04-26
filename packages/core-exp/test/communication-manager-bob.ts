/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires */
import type {AuthenticatedContact, PairingInformation} from '../lib/communication-creator';
import type {CommunicationManagerAPI} from '../lib/communication-manager';
import {createCommunicationManager} from '../lib/communication-manager';
import {closeInstance, getInstanceIdHash, initInstance} from '../lib/instance';
import {createMessageBus} from '../lib/message-bus';
import type {AnyObject} from '../lib/util/object';
import {isFunction} from '../lib/util/type-checks-basic';
import {CONFIGURATION, FUNCTION} from './_communication_manager_common';
// import * as Logger from '../lib/logger';
import {deleteTestDB} from './_helpers';

// Logger.start({includeInstanceName: true, types: ['error']});

const MessageBus = createMessageBus('test:communication-manager-bob');

let firstCommunicationManager: CommunicationManagerAPI;
let nextCommunicationManager: CommunicationManagerAPI;
let takeOverCommunicationManager: CommunicationManagerAPI;
let takeOverNextCommunicationManager: CommunicationManagerAPI;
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

    const instanceIdHash = getInstanceIdHash();

    if (instanceIdHash !== undefined) {
        firstCommunicationManager = createCommunicationManager(instanceIdHash);
        nextCommunicationManager = createCommunicationManager(instanceIdHash);
        takeOverCommunicationManager = createCommunicationManager(instanceIdHash);
        takeOverNextCommunicationManager = createCommunicationManager(instanceIdHash);
    }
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

    await firstCommunicationManager.sendEncryptedMessage('Hello world!', true, true);
}

async function connectForTakeOver(): Promise<void> {
    await takeOverCommunicationManager.connectFirstTime(
        CONFIGURATION.commServerUrl,
        generatedPairingInformation,
        false
    );

    await takeOverCommunicationManager.sendEncryptedMessage('Hello world!', true, true);
}

/**
 * Connect Bob to web sockets server when Alice public key is known.
 * @returns {Promise<void>}
 */
async function connectNextTime(): Promise<void> {
    await nextCommunicationManager.connectNextTime(
        CONFIGURATION.commServerUrl,
        authenticatedContact
    );

    await nextCommunicationManager.sendEncryptedMessage('Hello world!', true, true);
}

/**
 * Connect Bob to web sockets server when Alice public key is known.
 * @returns {Promise<void>}
 */
async function connectNextTimeTakeOver(): Promise<void> {
    await takeOverNextCommunicationManager.connectNextTime(
        CONFIGURATION.commServerUrl,
        authenticatedContact
    );

    await takeOverNextCommunicationManager.sendEncryptedMessage('Hello world!', true, true);
}

/**
 * Close all existing connections - both web sockets connections and the existing instance.
 */
async function closeAllConnections(): Promise<void> {
    if (firstCommunicationManager) {
        firstCommunicationManager.closeConnection();
    }

    if (nextCommunicationManager) {
        nextCommunicationManager.closeConnection();
    }

    if (takeOverCommunicationManager) {
        takeOverCommunicationManager.closeConnection();
    }

    if (takeOverNextCommunicationManager) {
        takeOverNextCommunicationManager.closeConnection();
    }

    closeInstance();

    await deleteTestDB();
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
                generateFirstPairingInformation()
                    .then(result => send({id: msg.id, data: result}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.connectFirstTime: {
                connectFirstTime()
                    .then(() => send({id: msg.id}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.connectNextTime: {
                connectNextTime()
                    .then(() => send({id: msg.id}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.connectNextTimeTakeOver: {
                connectNextTimeTakeOver()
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
            case FUNCTION.generateTaveOverPairingInformation: {
                generateTakeOverPairingInformation()
                    .then(result => send({id: msg.id, data: result}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.connectForTakeOver: {
                connectForTakeOver()
                    .then(() => send({id: msg.id}))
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
