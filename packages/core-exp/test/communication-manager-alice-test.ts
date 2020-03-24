/* eslint-disable no-console, arrow-parens, require-jsdoc, arrow-parens, @typescript-eslint/no-var-requires */
import {Instance, SHA256IdHash} from '@OneCoreTypes';
import {toByteArray} from 'base64-js';
import {ChildProcess, fork} from 'child_process';
import * as Logger from '../lib/logger';
import {closeInstance, initInstance} from '../lib/instance';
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

Logger.start({includeInstanceName: true});

const MessageBus = createMessageBus('communication-manager-alice-test');

describe('Establish a connection between Alice and Bob using web sockets.', function() {
    let BobsProcess: ChildProcess;
    let firstCommunicationManager: CommunicationManagerAPI;
    let nextCommunicationManager: CommunicationManagerAPI;
    let firstGeneratedPairingInformation: PairingInformation;
    let nextGeneratedPairingInformation: PairingInformation;
    let bobInstanceIdHash: SHA256IdHash<Instance>;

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

            MessageBus.send('log', 'Reply from Bob: ' + JSON.stringify(msg));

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

    async function generateNextPairingInformation(): Promise<void> {
        const alicePersonIdHash = await calculateIdHashOfObj({
            type: 'Person',
            email: CONFIGURATION.bob.instanceOptions.email
        });
        const aliceInstanceIdHash = await calculateIdHashOfObj({
            type: 'Instance',
            name: CONFIGURATION.bob.instanceOptions.name,
            owner: alicePersonIdHash
        });

        nextGeneratedPairingInformation = await firstCommunicationManager.generateNextPairingInformation(
            aliceInstanceIdHash
        );
    }

    before(async () => {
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

        await sendToBob(FUNCTION.init);
    });

    it('connect and authenticate when the public keys need to be exchanged', async function() {
        firstGeneratedPairingInformation = await sendToBob(
            FUNCTION.generateFirstPairingInformation
        );

        // connect Alice and Bob to web socket server
        await Promise.all([
            firstCommunicationManager.connect(
                CONFIGURATION.commServerUrl,
                firstGeneratedPairingInformation
            ),
            sendToBob(FUNCTION.connectFirstTime)
        ]);

        // encrypt the authentication tag from generated pairing information received from Bob
        // and send the encrypted authentication tag together with Alice's public key to Bob.
        const authTag = toByteArray(firstGeneratedPairingInformation.authenticationTag);
        const bobPubKey = firstGeneratedPairingInformation.publicKeyLocal;
        const encryptedAuthTag = encryptWithInstancePublicKey(toByteArray(bobPubKey), authTag);
        const alicePubKey = getPublicInstanceEncryptionKeyAsBase64();
        const encryptedResponse = await sendToBob(FUNCTION.authenticateWithExchangingPubKeys, {
            encryptedMessage: encryptedAuthTag,
            alicePubKey
        });

        // decrypt the response received from Bob
        const decrypt = await firstCommunicationManager.firtsAuthentication(
            encryptedResponse,
            bobPubKey,
            bobInstanceIdHash
        );

        expect(decrypt).to.not.be.an('undefined');

        // TODO: compare authTag with decrypted authTag
    });

    it('connect and authenticate when the public keys are already exchanged', async function() {
        await generateNextPairingInformation();

        // connect Alice to web socket server
        await nextCommunicationManager.connect(
            CONFIGURATION.commServerUrl,
            nextGeneratedPairingInformation
        );

        // connect Bob to web socket server
        await sendToBob(FUNCTION.connectNextTime);

        // encrypt the authentication tag from generated pairing information
        // and send the encrypted authentication tag together to Bob
        const authTag = toByteArray(nextGeneratedPairingInformation.authenticationTag);
        const bobPubKey = nextGeneratedPairingInformation.publicKeyRemote;
        const encryptedAuthTag = encryptWithInstancePublicKey(toByteArray(bobPubKey), authTag);
        const encryptedResponse = await sendToBob(FUNCTION.authenticateWithoutExchangingPubKeys, {
            encryptedMessage: encryptedAuthTag
        });

        // decrypt the response received from Bob
        const decrypt = await firstCommunicationManager.nextAuthentication(
            encryptedResponse,
            bobPubKey
        );

        expect(decrypt).to.not.be.an('undefined');

        // TODO: compare authTag with decrypted authTag
    });

    after(() => {
        closeInstance();
    });
});
