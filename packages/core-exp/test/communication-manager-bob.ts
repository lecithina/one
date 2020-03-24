/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires */
import {AnyObject, Instance, SHA256IdHash} from '@OneCoreTypes';
import {createMessageBus} from '../lib/message-bus';
import {
    CommunicationManagerAPI,
    createCommunicationManager,
    PairingInformation
} from '../lib/communication-manager';
import {initInstance, closeInstance} from '../lib/instance';
import {calculateIdHashOfObj} from '../lib/util/object';
import {CONFIGURATION, FUNCTION} from './_communication_manager_common';
import {isFunction} from '../lib/util/type-checks-basic';
import * as Logger from '../lib/logger';

Logger.start({includeInstanceName: true});

const MessageBus = createMessageBus('test:communication-manager-bob');

let firstCommunicationManager: CommunicationManagerAPI;
let nextCommunicationManager: CommunicationManagerAPI;
let firstGeneratedFirstPairingInformation: PairingInformation;
let nextGeneratedPairingInformation: PairingInformation;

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

async function getAliceInstanceIdHash(): Promise<SHA256IdHash<Instance>> {
    const alicePersonIdHash = await calculateIdHashOfObj({
        type: 'Person',
        email: CONFIGURATION.alice.instanceOptions.email
    });
    return await calculateIdHashOfObj({
        type: 'Instance',
        name: CONFIGURATION.alice.instanceOptions.name,
        owner: alicePersonIdHash
    });
}

/**
 * Initialise Bob's instance and create a communication manager for Bob.
 * @returns {Promise<PairingInformation>}
 */
async function init(): Promise<void> {
    MessageBus.send('log', 'init');

    await initInstance(CONFIGURATION.bob.instanceOptions);
    firstCommunicationManager = createCommunicationManager();
    nextCommunicationManager = createCommunicationManager();
}

/**
 * Generate the pairing information for the fist connection (when the public keys need to be
 * exchanged) and return those generated information.
 * @returns {Promise<PairingInformation>}
 */
async function generateFirstPairingInformation(): Promise<PairingInformation> {
    firstGeneratedFirstPairingInformation = await firstCommunicationManager.generateFirstPairingInformation();

    return firstGeneratedFirstPairingInformation;
}

/**
 * Connect Bob to web sockets server without knowing Alice's information.
 * @returns {Promise<void>}
 */
async function connectFirstTime(): Promise<void> {
    await firstCommunicationManager.connect(
        CONFIGURATION.commServerUrl,
        firstGeneratedFirstPairingInformation
    );
}

/**
 * Using the encrypted message received from Alice and Alice's public key, authenticate Alice's
 * instance. If the authentication is successful, the returned object will be the encrypted
 * authentication tag using Alice's public key, if the authentication fails, the returned value
 * will be undefined.
 * @param {Uint8Array} encryptedMessage
 * @param {string} alicePubKey
 * @returns {Promise<unknown>}
 */
async function authenticateWithExchangingPubKeys(
    encryptedMessage: string,
    alicePubKey: string
): Promise<unknown> {
    const aliceInstanceIdHash = await getAliceInstanceIdHash();
    return await firstCommunicationManager.firtsAuthentication(
        encryptedMessage,
        alicePubKey,
        aliceInstanceIdHash
    );
}

/**
 * Generate the pairing information for the next connection (when the public keys have been
 * exchanged). Each instance will generate it's own pairing information, since the public keys
 * are already known, the pairing information will be the same except fot the authentication tag
 * property, which is a randomly generated string.
 * @returns {Promise<PairingInformation>}
 */
async function generateNextPairingInformation(): Promise<void> {
    const aliceInstanceIdHash = await getAliceInstanceIdHash();
    nextGeneratedPairingInformation = await nextCommunicationManager.generateNextPairingInformation(
        aliceInstanceIdHash
    );
}

/**
 * Connect Bob to web sockets server when Alice public key is known.
 * @returns {Promise<void>}
 */
async function connectNextTime(): Promise<void> {
    await generateNextPairingInformation();
    await nextCommunicationManager.connect(
        CONFIGURATION.commServerUrl,
        nextGeneratedPairingInformation
    );
}

/**
 * Using the encrypted message received from Alice, authenticate Alice's instance. If the
 * authentication is successful, the returned object will be the received authentication tag
 * encrypted using Alice's public key, if the authentication fails, the returned value will be
 * undefined.
 * @param {Uint8Array} encryptedMessage
 * @returns {Promise<unknown>}
 */
async function authenticateWithoutExchangingPubKeys(
    encryptedMessage: Uint8Array
): Promise<unknown> {
    return await nextCommunicationManager.nextAuthentication(
        encryptedMessage,
        nextGeneratedPairingInformation.publicKeyRemote
    );
}

/**
 * Close all existing connections - both web sockets connections and the existing instance.
 */
function closeAllConnections(): void {
    firstCommunicationManager.closeConnection();
    nextCommunicationManager.closeConnection();
    closeInstance();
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
            case FUNCTION.authenticateWithExchangingPubKeys: {
                authenticateWithExchangingPubKeys(msg.data.encryptedMessage, msg.data.alicePubKey)
                    .then(result => send({id: msg.id, data: result}))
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
            case FUNCTION.authenticateWithoutExchangingPubKeys: {
                authenticateWithoutExchangingPubKeys(msg.data.encryptedMessage)
                    .then(result => send({id: msg.id, data: result}))
                    .catch(err => {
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

            default: {
                console.error(`Unknown function ${msg.type}`);
            }
        }
    } catch (err) {
        MessageBus.send('error', err);
    }
});
