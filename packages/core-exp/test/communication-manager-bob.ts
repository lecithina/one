/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires */
import {AnyObject, Instance, SHA256IdHash} from '@OneCoreTypes';
import {fromByteArray, toByteArray} from 'base64-js';
import {createMessageBus} from '../lib/message-bus';
import {
    CommunicationManagerAPI,
    createCommunicationManager,
    PairingInformation
} from '../lib/communication-manager';
import {initInstance, closeInstance, getInstanceIdHash} from '../lib/instance';
import {calculateIdHashOfObj} from '../lib/util/object';
import {getAllValues} from '../lib/reverse-map-query';
import {getObjectWithType} from '../lib/storage';
import {
    encryptWithInstancePublicKey,
    getPublicInstanceEncryptionKeyAsBase64,
    stringToUint8Array
} from '../lib/instance-crypto';
import {CONFIGURATION, FUNCTION} from './_communication_manager_common';
import {isFunction} from '../lib/util/type-checks-basic';
import * as Logger from '../lib/logger';

Logger.start({includeInstanceName: true});

const MessageBus = createMessageBus('test:communication-manager-bob');

let firstCommunicationManager: CommunicationManagerAPI;
let nextCommunicationManager: CommunicationManagerAPI;
let firstGeneratedPairingInformation: PairingInformation;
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
    firstGeneratedPairingInformation = await firstCommunicationManager.generateFirstPairingInformation();
    return firstGeneratedPairingInformation;
}

/**
 * Connect Bob to web sockets server without knowing Alice's information.
 * @returns {Promise<void>}
 */
async function connectFirstTime(): Promise<void> {
    await firstCommunicationManager.connect(
        CONFIGURATION.commServerUrl,
        firstGeneratedPairingInformation
    );
}

/**
 * Using the encrypted message received from Alice and Alice's public key, authenticate Alice's
 * instance. If the authentication is successful, the returned object will be the encrypted
 * authentication tag using Alice's public key, if the authentication fails, the returned value
 * will be undefined.
 * @param {Uint8Array} encryptedMessage
 * @returns {Promise<unknown>}
 */
async function authenticateWithExchangingPubKeys(encryptedMessage: string): Promise<unknown> {
    return await firstCommunicationManager.firtsAuthentication(
        encryptedMessage,
        firstGeneratedPairingInformation.publicKeyLocal,
        getInstanceIdHash() as SHA256IdHash<Instance>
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
async function authenticateWithoutExchangingPubKeys(encryptedMessage: string): Promise<unknown> {
    return await nextCommunicationManager.nextAuthentication(
        encryptedMessage,
        nextGeneratedPairingInformation.publicKeyLocal
    );
}

async function exchangePersonKeys(alicePubKey: string): Promise<void> {
    const bobPersonIdHash = await calculateIdHashOfObj({
        type: 'Person',
        email: CONFIGURATION.bob.instanceOptions.email
    });
    const bobPersonKeyLink = await getAllValues(bobPersonIdHash, true, 'Keys');
    const bobPersonKeys = await getObjectWithType(bobPersonKeyLink[0].toHash, 'Keys');

    const encryptedKeysObject = encryptWithInstancePublicKey(
        toByteArray(alicePubKey),
        stringToUint8Array(JSON.stringify(bobPersonKeys))
    );

    await firstCommunicationManager.exchangePersonKeys(
        fromByteArray(encryptedKeysObject),
        getPublicInstanceEncryptionKeyAsBase64()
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
                authenticateWithExchangingPubKeys(msg.data)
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
                authenticateWithoutExchangingPubKeys(msg.data)
                    .then(result => send({id: msg.id, data: result}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.exchangePersonKeys: {
                exchangePersonKeys(msg.data)
                    .then(() => send({id: msg.id}))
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
