/* eslint-disable no-console, arrow-parens, require-jsdoc, arrow-parens, @typescript-eslint/no-var-requires */
import {expect} from 'chai';
import type {ChildProcess} from 'child_process';
import {fork} from 'child_process';
import type {AuthenticatedContact} from '../lib/communication-creator';
import {createCommunicationManager} from '../lib/communication-manager';
import {closeInstance, getInstanceIdHash, initInstance} from '../lib/instance';
// import * as Logger from '../lib/logger';
import {createMessageBus} from '../lib/message-bus';
import type {Instance, Person} from '../lib/recipes';
import * as CommunicationServer from '../lib/tools/communication-server';
import type {AnyFunction} from '../lib/util/function';
import type {SHA256IdHash} from '../lib/util/type-checks';
import {isObject} from '../lib/util/type-checks-basic';
import {CONFIGURATION, FUNCTION} from './_communication_manager_common';
import {deleteTestDB} from './_helpers';

// Logger.start({includeInstanceName: true, types: ['error']});

const MessageBus = createMessageBus('communication-manager-alice-test');

describe('Establish a connection between Alice and Bob using web sockets.', () => {
    return;

    let BobsProcess: ChildProcess;

    const requests: Map<number, [AnyFunction, AnyFunction]> = new Map();
    let requestId = 0;

    let authenticatedContact: AuthenticatedContact;

    let instanceIdHash: SHA256IdHash<Instance>;
    let ownerIdHash: SHA256IdHash<Person>;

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

        const initialisedInstance = await initInstance(CONFIGURATION.alice.instanceOptions);
        ownerIdHash = initialisedInstance.owner;

        const instance = getInstanceIdHash();

        if (instance !== undefined) {
            instanceIdHash = instance;
        }

        await sendToBob(FUNCTION.init);
    });

    it('connect and authenticate when the public keys need to be exchanged', async function test2() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const communicationManager = createCommunicationManager(instanceIdHash);

        const generatedPairingInformation = await sendToBob(
            FUNCTION.generateFirstPairingInformation
        );

        // exchange public key information so that bob's public key will be the remote public
        // key
        const bobPubKey = generatedPairingInformation.publicKeyLocal;
        generatedPairingInformation.publicKeyLocal = generatedPairingInformation.publicKeyRemote;
        generatedPairingInformation.publicKeyRemote = bobPubKey;

        // connect Alice and Bob to web socket server
        const connectResponse = await Promise.all([
            sendToBob(FUNCTION.connectFirstTime),
            communicationManager.connectFirstTime(
                CONFIGURATION.commServerUrl,
                generatedPairingInformation,
                true
            )
        ]);

        if (connectResponse[1]) {
            authenticatedContact = connectResponse[1];
        }

        const websocketPromisifier = communicationManager.getWebSocketPromisifier();
        const message = await communicationManager.consumeReceivedMessage();
        MessageBus.send('log', 'Received message:' + message);

        communicationManager.closeConnection();
        expect(connectResponse[1]).to.not.be.an('undefined');
        expect(message).to.be.equal('"Hello world!"');
        expect(websocketPromisifier.localPersonIdHash).to.be.equal(ownerIdHash);
        expect(websocketPromisifier.remotePersonIdHash).to.be.equal(
            authenticatedContact.personIdHash
        );
    });

    it('connect and authenticate when the public keys are already exchanged', async function test3() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const communicationManager = createCommunicationManager(instanceIdHash);

        // connect Alice and Bob to web socket server
        await Promise.all([
            sendToBob(FUNCTION.connectNextTime),
            communicationManager.connectNextTime(CONFIGURATION.commServerUrl, authenticatedContact)
        ]);

        const websocketPromisifier = communicationManager.getWebSocketPromisifier();
        const message = await communicationManager.consumeReceivedMessage();
        MessageBus.send('log', 'Received message:' + message);

        communicationManager.closeConnection();
        expect(message).to.be.equal('"Hello world!"');
        expect(websocketPromisifier.localPersonIdHash).to.be.equal(ownerIdHash);
        expect(websocketPromisifier.remotePersonIdHash).to.be.equal(
            authenticatedContact.personIdHash
        );
    });

    it('instance take over', async function test4() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const communicationManager = createCommunicationManager(instanceIdHash);
        const generatedPairingInformation = await sendToBob(
            FUNCTION.generateTaveOverPairingInformation
        );

        // exchange public key information so that bob's public key will be the remote public key
        const bobPubKey = generatedPairingInformation.publicKeyLocal;
        generatedPairingInformation.publicKeyLocal = generatedPairingInformation.publicKeyRemote;
        generatedPairingInformation.publicKeyRemote = bobPubKey;

        communicationManager.setPassword(CONFIGURATION.alice.instanceOptions.secret);

        // connect Alice and Bob to web socket server
        const connectResponse = await Promise.all([
            sendToBob(FUNCTION.connectForTakeOver),
            communicationManager.connectFirstTime(
                CONFIGURATION.commServerUrl,
                generatedPairingInformation,
                true
            )
        ]);

        if (connectResponse[1]) {
            authenticatedContact = connectResponse[1];
        }

        const websocketPromisifier = communicationManager.getWebSocketPromisifier();
        const message = await communicationManager.consumeReceivedMessage();
        MessageBus.send('log', 'Received message:' + message);

        communicationManager.closeConnection();
        expect(connectResponse[1]).to.not.be.an('undefined');
        expect(message).to.be.equal('"Hello world!"');
        expect(websocketPromisifier.localPersonIdHash).to.be.equal(ownerIdHash);
        expect(websocketPromisifier.remotePersonIdHash).to.be.equal(ownerIdHash);
    });

    it('instance take over connect next time', async function test5() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const communicationManager = createCommunicationManager(instanceIdHash);

        // connect Alice and Bob to web socket server
        await Promise.all([
            sendToBob(FUNCTION.connectNextTimeTakeOver),
            communicationManager.connectNextTime(CONFIGURATION.commServerUrl, authenticatedContact)
        ]);

        const websocketPromisifier = communicationManager.getWebSocketPromisifier();
        const message = await communicationManager.consumeReceivedMessage();
        MessageBus.send('log', 'Received message:' + message);

        communicationManager.closeConnection();
        expect(message).to.be.equal('"Hello world!"');
        expect(websocketPromisifier.localPersonIdHash).to.be.equal(ownerIdHash);
        expect(websocketPromisifier.remotePersonIdHash).to.be.equal(
            authenticatedContact.personIdHash
        );
    });

    after(async () => {
        await deleteTestDB();
        await sendToBob(FUNCTION.closeAllConnections);
        closeInstance();
        BobsProcess.disconnect();
        CommunicationServer.stop();
    });
});
