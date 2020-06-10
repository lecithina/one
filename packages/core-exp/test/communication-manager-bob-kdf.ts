/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires */
import {AnyObject} from '@OneCoreTypes';
import {fromByteArray} from 'base64-js';
import {createMessageBus} from '../lib/message-bus';
import {CommunicationManagerAPI, createCommunicationManager} from '../lib/communication-manager';
import {initInstance, closeInstance, getInstanceIdHash} from '../lib/instance';
import {PairingInformation} from '../lib/communication-creator';
import {CONFIGURATION, FUNCTION} from './_communication_manager_common';
import {isFunction} from '../lib/util/type-checks-basic';
import * as Logger from '../lib/logger';
import {deleteTestDB} from './_helpers';

/**
 * 1. initialise instance
 * 2. create communication manager and set secret
 * 3. generate kdf nonce and kdf using generated nonce
 * 4. generate PI
 * 5. generate QR code with PI, my email and kdf nonce
 * 6. wait for encrypted authTag from Alice and compare with PI.authTag if
 * the same, authenticate Alice
 * 7. encrypt PI.authTag using generated KDF
 * 8. exchange instance keys between Bob and Alice
 * 9. encrypt owner keys using instance keys and send to Alice
 */

Logger.start({includeInstanceName: true});

const MessageBus = createMessageBus('test:communication-manager-bob');

let communicationManager: CommunicationManagerAPI;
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
        communicationManager = createCommunicationManager(instanceIdHash);
        communicationManager.setPassword(CONFIGURATION.bob.instanceOptions.secret);
    }
}

/**
 * Generated KDF and returns generated nonce.
 * @returns {Promise<Uint8Array>}
 */
async function getNonce(): Promise<string> {
    const nonceUint8Array = await communicationManager.generateDerivationKey();
    return fromByteArray(nonceUint8Array);
}

/**
 * starts a connection to websockets server and waits for an instance with same credentials as
 * this one.
 * @returns {Promise<void>}
 */
async function connectToPersonalCloud(): Promise<void> {
    await communicationManager.connectToPersonalCloud(
        CONFIGURATION.commServerUrl,
        generatedPairingInformation,
        false
    );
}

/**
 * Sends owner key to overwrite them in the second instance.
 * @returns {Promise<void>}
 */
async function overwriteOwner(): Promise<void> {
    const instanceIdHash = getInstanceIdHash();

    if (instanceIdHash !== undefined) {
        await communicationManager.overwriteOwner(instanceIdHash, false);
    }
}

/**
 * Generate the pairing information for the fist connection (when the public keys need to be
 * exchanged) and return those generated information.
 * @returns {Promise<PairingInformation>}
 */
async function generateFirstPairingInformation(): Promise<PairingInformation> {
    generatedPairingInformation = await communicationManager.getFirstPairingInformation();
    return generatedPairingInformation;
}

/**
 * Close all existing connections - both web sockets connections and the existing instance.
 */
async function closeAllConnections(): Promise<void> {
    if (communicationManager) {
        communicationManager.closeConnection();
    }

    closeInstance();

    await deleteTestDB(CONFIGURATION.bob.instanceOptions.directory);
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
            case FUNCTION.getOwnerEmail: {
                send({id: msg.id, data: CONFIGURATION.bob.instanceOptions.email});
                break;
            }
            case FUNCTION.getNonce: {
                getNonce()
                    .then(result => send({id: msg.id, data: result}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.connectToPersonalCloud: {
                connectToPersonalCloud()
                    .then(() => send({id: msg.id}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.overwriteOwner: {
                overwriteOwner()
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
