/* eslint-disable no-console, arrow-parens, require-jsdoc, arrow-parens, @typescript-eslint/no-var-requires */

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
import {CONFIGURATION, FUNCTION} from './_communication_manager_common';
import {isObject} from '../lib/util/type-checks-basic';

Logger.start({includeInstanceName: true});

const MessageBus = createMessageBus('communication-manager-alice-test');

describe('Establish a connection between Alice and Bob using web sockets.', function() {
    let BobsProcess: ChildProcess;
    let firstCommunicationManager: CommunicationManagerAPI;
    let firstGeneratedPairingInformation: PairingInformation;

    const requests: Map<number, [Function, Function]> = new Map();
    let requestId = 0;

    function sendToBob(type: string, data?: any): any {
        return new Promise((resolve, reject) => {
            MessageBus.send(
                'log',
                'sendToBob ' + type + (data === undefined ? '' : ', ' + JSON.stringify(data))
            );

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

    before(async () => {
        forkBob();

        await initInstance(CONFIGURATION.alice.instanceOptions);

        firstCommunicationManager = createCommunicationManager();

        firstGeneratedPairingInformation = await sendToBob(FUNCTION.init);

        MessageBus.send('log', firstGeneratedPairingInformation);
    });

    it('connect and authenticate when the public keys need to be exchanged', async function() {
        await firstCommunicationManager.connect(
            CONFIGURATION.commServerUrl,
            firstGeneratedPairingInformation
        );

        await sendToBob(FUNCTION.connect);

        const authTag = toByteArray(firstGeneratedPairingInformation.authenticationTag);
        const bobPubKey = toByteArray(firstGeneratedPairingInformation.publicKeyLocal);
        const encryptedAuthTag = encryptWithInstancePublicKey(bobPubKey, authTag);
        const alicePubKey = getPublicInstanceEncryptionKeyAsBase64();

        await sendToBob(FUNCTION.authenticateWithExchangingPubKeys, {
            encryptedMessage: encryptedAuthTag,
            alicePubKey
        });

        expect(true).to.be.equal(true);
    });

    after(() => {
        closeInstance();
    });
});
