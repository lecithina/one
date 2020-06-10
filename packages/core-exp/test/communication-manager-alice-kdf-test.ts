/* eslint-disable no-console, arrow-parens, require-jsdoc, arrow-parens, @typescript-eslint/no-var-requires */
import {AnyFunction} from '@OneCoreTypes';
import {toByteArray} from 'base64-js';
// import {expect} from 'chai';
import {ChildProcess, fork} from 'child_process';
import {createCommunicationManager} from '../lib/communication-manager';
import {closeInstance} from '../lib/instance';
import * as Logger from '../lib/logger';
import {createMessageBus} from '../lib/message-bus';
import * as CommunicationServer from '../lib/tools/communication-server';
import {isObject} from '../lib/util/type-checks-basic';
import {getInstanceIdHash, initInstance} from '../lib/instance';
import {CONFIGURATION, FUNCTION} from './_communication_manager_common';
import {deleteTestDB} from './_helpers';

Logger.start({includeInstanceName: true});

const MessageBus = createMessageBus('communication-manager-alice-test');

describe('Establish a connection between Alice and Bob using web sockets.', () => {
    let BobsProcess: ChildProcess;

    const requests: Map<number, [AnyFunction, AnyFunction]> = new Map();
    let requestId = 0;

    function sendToBob(type: string, data?: any): any {
        return new Promise((resolve, reject) => {
            MessageBus.send('log', 'sendToBob ' + type);
            BobsProcess.send({
                type,
                id: requestId,
                data
            });
            requests.set(requestId, [resolve, reject]);
            requestId += 1;
        });
    }

    function forkBob(): void {
        MessageBus.send('log', 'forks Bob');
        BobsProcess = fork('./test/communication-manager-bob-kdf.js');
        BobsProcess.on('message', (json: string): void => {
            const msg = JSON.parse(json);
            MessageBus.send('log', 'Reply from Bob: ' + JSON.stringify(msg.id));

            const [resolve, reject] = requests.get(msg.id) || [undefined, undefined];

            if (!resolve || !reject) {
                throw new Error('No resolve or reject (undefined), id: ' + msg.id);
            }

            if (isObject(msg.error)) {
                reject(msg.error);
            } else {
                resolve(msg.data);
            }
            requests.delete(msg.id);
        });
    }

    before(async () => {
        CommunicationServer.stop();
        CommunicationServer.start({silent: true});

        forkBob();
        await sendToBob(FUNCTION.init);
    });

    it('connect and authenticate with kdf', async function test2() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);
        /**
         * 1. scan the QR code from Bob (get PI, random person email - Bob email, kdf nonce)
         * 2. create communication manager and set secret
         * 3. generate kdf using received nonce
         * 4. encrypt PI.authTag using generated KDF
         * 5. wait for Bob's response with encrypted authTag and compare with PI.authTag if
         * the same, authenticate Bob
         * 6. Initialise Alice instance
         * 7. exchange instance keys between Bob and Alice
         * 8. overwrite owner keys with data received from Bob (encrypted using instance keys)
         */

        const generatedPairingInformation = await sendToBob(
            FUNCTION.generateFirstPairingInformation
        );

        // exchange public key information so that bob's public key will be the remote public
        // key
        const bobPubKey = generatedPairingInformation.publicKeyLocal;
        generatedPairingInformation.publicKeyLocal = generatedPairingInformation.publicKeyRemote;
        generatedPairingInformation.publicKeyRemote = bobPubKey;

        const personRandomEmail = await sendToBob(FUNCTION.getOwnerEmail);
        const receivedNonce = await sendToBob(FUNCTION.getNonce);

        const communicationManager = createCommunicationManager();
        communicationManager.setPassword(CONFIGURATION.bob.instanceOptions.secret);

        await communicationManager.generateDerivationKey(toByteArray(receivedNonce));

        // connect Alice and Bob to web socket server
        await Promise.all([
            sendToBob(FUNCTION.connectToPersonalCloud),
            communicationManager.connectToPersonalCloud(
                CONFIGURATION.commServerUrl,
                generatedPairingInformation,
                true
            )
        ]);

        await initInstance({
            name: 'Alice',
            email: personRandomEmail,
            secret: 'pass1',
            directory: 'test/Alice'
        });

        const thisInstanceIdHash = getInstanceIdHash();

        if (thisInstanceIdHash) {
            await Promise.all([
                sendToBob(FUNCTION.overwriteOwner),
                communicationManager.overwriteOwner(thisInstanceIdHash, true)
            ]);
        }
    });

    after(async () => {
        await deleteTestDB(CONFIGURATION.alice.instanceOptions.directory);
        await sendToBob(FUNCTION.closeAllConnections);
        closeInstance();
        BobsProcess.disconnect();
        CommunicationServer.stop();
    });
});
