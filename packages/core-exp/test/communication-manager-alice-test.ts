/* eslint-disable no-console, arrow-parens, require-jsdoc, arrow-parens, @typescript-eslint/no-var-requires */
import {Instance, SHA256IdHash} from '@OneCoreTypes';
import {fromByteArray, toByteArray} from 'base64-js';
import {ChildProcess, fork} from 'child_process';
import * as Logger from '../lib/logger';
import {closeInstance, initInstance, getInstanceIdHash} from '../lib/instance';
import {
    CommunicationManagerAPI,
    createCommunicationManager,
    PairingInformation
} from '../lib/communication-manager';
import {expect} from 'chai';
import {createMessageBus} from '../lib/message-bus';
import {
    encryptWithInstancePublicKey,
    getPublicInstanceEncryptionKeyAsBase64
} from '../lib/instance-crypto';
import {calculateIdHashOfObj} from '../lib/util/object';
import {CONFIGURATION, FUNCTION} from './_communication_manager_common';
import {isObject} from '../lib/util/type-checks-basic';
import * as CommunicationServer from '../lib/tools/communication-server';

Logger.start({includeInstanceName: true});

const MessageBus = createMessageBus('communication-manager-alice-test');

describe('Establish a connection between Alice and Bob using web sockets.', function() {
    let BobsProcess: ChildProcess;

    let firstCommunicationManager: CommunicationManagerAPI;
    let nextCommunicationManager: CommunicationManagerAPI;

    let firstGeneratedPairingInformation: PairingInformation;
    let nextGeneratedPairingInformation: PairingInformation;

    let bobInstanceIdHash: SHA256IdHash<Instance>;
    let aliceInstanceIdHash: SHA256IdHash<Instance>;
    let alicePubKey: string;

    const requests: Map<number, [Function, Function]> = new Map();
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
        BobsProcess = fork('./test/communication-manager-bob.js');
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

        await initInstance(CONFIGURATION.alice.instanceOptions);

        firstCommunicationManager = createCommunicationManager();
        nextCommunicationManager = createCommunicationManager();

        const bobPersonIdHash = await calculateIdHashOfObj({
            type: 'Person',
            email: CONFIGURATION.bob.instanceOptions.email
        });
        bobInstanceIdHash = await calculateIdHashOfObj({
            type: 'Instance',
            name: CONFIGURATION.bob.instanceOptions.name,
            owner: bobPersonIdHash
        });
        alicePubKey = getPublicInstanceEncryptionKeyAsBase64();
        aliceInstanceIdHash = getInstanceIdHash() as SHA256IdHash<Instance>;

        await sendToBob(FUNCTION.init);
    });

    it('connect and authenticate when the public keys need to be exchanged', async function() {
        firstGeneratedPairingInformation = await sendToBob(
            FUNCTION.generateFirstPairingInformation
        );

        // exchange public key information so that bob's public key will be the remote public key
        const bobPubKey = firstGeneratedPairingInformation.publicKeyLocal;
        firstGeneratedPairingInformation.publicKeyLocal =
            firstGeneratedPairingInformation.publicKeyRemote;
        firstGeneratedPairingInformation.publicKeyRemote = bobPubKey;

        // connect Alice and Bob to web socket server
        await Promise.all([
            sendToBob(FUNCTION.connectFirstTime),
            firstCommunicationManager.connect(
                CONFIGURATION.commServerUrl,
                firstGeneratedPairingInformation
            )
        ]);

        // encrypt the authentication tag from generated pairing information received from Bob
        // and send the encrypted authentication tag together with Alice's public key to Bob.
        const authTag = toByteArray(firstGeneratedPairingInformation.authenticationTag);
        const encryptedAuthTag = encryptWithInstancePublicKey(toByteArray(bobPubKey), authTag);

        const encryptedResponse = await firstCommunicationManager.firtsAuthentication(
            fromByteArray(encryptedAuthTag),
            alicePubKey,
            aliceInstanceIdHash
        );

        expect(encryptedResponse).to.not.be.an('undefined');

        const bobResponse = await sendToBob(
            FUNCTION.authenticateWithExchangingPubKeys,
            encryptedResponse
        );

        expect(bobResponse).to.not.be.an('undefined');
    });

    it('connect and authenticate when the public keys are already exchanged', async function() {
        nextGeneratedPairingInformation = await firstCommunicationManager.generateNextPairingInformation(
            bobInstanceIdHash
        );
        // connect Alice and Bob to web socket server
        await Promise.all([
            sendToBob(FUNCTION.connectNextTime),
            nextCommunicationManager.connect(
                CONFIGURATION.commServerUrl,
                nextGeneratedPairingInformation
            )
        ]);

        // encrypt the authentication tag from generated pairing information
        // and send the encrypted authentication tag together to Bob
        const authTag = toByteArray(nextGeneratedPairingInformation.authenticationTag);
        const bobPubKey = nextGeneratedPairingInformation.publicKeyRemote;
        const encryptedAuthTag = encryptWithInstancePublicKey(toByteArray(bobPubKey), authTag);

        const encryptedResponse = await firstCommunicationManager.nextAuthentication(
            fromByteArray(encryptedAuthTag),
            alicePubKey
        );

        expect(encryptedResponse).to.not.be.an('undefined');

        const bobResponse = await sendToBob(
            FUNCTION.authenticateWithoutExchangingPubKeys,
            encryptedResponse
        );

        expect(bobResponse).to.not.be.an('undefined');
    });

    after(async () => {
        firstCommunicationManager.closeConnection();
        nextCommunicationManager.closeConnection();
        await sendToBob(FUNCTION.closeAllConnections);
        closeInstance();
        CommunicationServer.stop();
    });
});
