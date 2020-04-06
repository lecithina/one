/* eslint-disable no-console, arrow-parens, require-jsdoc, arrow-parens, @typescript-eslint/no-var-requires */
import {AuthenticatedContact, Chum, Person, SHA256Hash, VersionedObjectResult} from '@OneCoreTypes';
import {ChildProcess, fork} from 'child_process';
import * as Logger from '../lib/logger';
import {closeInstance, initInstance} from '../lib/instance';
import {createCommunicationManager} from '../lib/communication-manager';
import {expect} from 'chai';
import {createMessageBus} from '../lib/message-bus';
import {ChumSyncOptions} from '../lib/chum-sync';
import {createManyObjectsThroughPurePlan, createSingleObjectThroughImpurePlan} from '../lib/plan';
import {SET_ACCESS_MODE} from '../lib/storage';
import {calculateIdHashOfObj} from '../lib/util/object';
import {createObj} from './_chum-sync-common';
import {CONFIGURATION, FUNCTION} from './_communication_manager_common';
import {isObject} from '../lib/util/type-checks-basic';
import * as CommunicationServer from '../lib/tools/communication-server';

Logger.start({includeInstanceName: true});

const MessageBus = createMessageBus('communication-manager-alice-test');

describe('Establish a connection between Alice and Bob using web sockets.', function () {
    let BobsProcess: ChildProcess;

    const requests: Map<number, [Function, Function]> = new Map();
    let requestId = 0;

    let authenticatedContact: AuthenticatedContact;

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

        await sendToBob(FUNCTION.init);
    });

    it('connect and authenticate when the public keys need to be exchanged', async function () {
        const aliceIdHash = await calculateIdHashOfObj({
            type: 'Person',
            email: CONFIGURATION.alice.instanceOptions.email
        });

        const bobIdHash = await calculateIdHashOfObj({
            type: 'Person',
            email: CONFIGURATION.bob.instanceOptions.email
        });

        const communicationManager = createCommunicationManager();

        const generatedPairingInformation = await sendToBob(
            FUNCTION.generateFirstPairingInformation
        );

        // exchange public key information so that bob's public key will be the remote public key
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

        const connection = communicationManager.getWebSocketPromisifier();
        const defaultInitialChumObj: ChumSyncOptions = {
            connection,
            chumName: 'MochaTest',
            localInstanceName: CONFIGURATION.alice.instanceOptions.name,
            remoteInstanceName: CONFIGURATION.bob.instanceOptions.name,
            personForAuthAtRemote: aliceIdHash,
            secretForAuthAtRemote: 'password' as SHA256Hash,
            getStopFunction: (wsClose: any) => wsClose,
            keepRunning: false,
            maxNotificationDelay: 20
        };

        const testRes = await createObj({
            type: 'Person',
            email: 'testperson@mail.com'
        } as Person);

        await createManyObjectsThroughPurePlan({module: '@one/access'}, [
            {
                object: testRes.hash,
                person: [bobIdHash],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);

        const bobPromise: Promise<VersionedObjectResult<Chum>> = sendToBob(FUNCTION.emptyChum);

        bobPromise.catch((e) => console.log('BOB:', e));

        const alicePromise = createSingleObjectThroughImpurePlan(
            {module: '@one/chum-sync'},
            defaultInitialChumObj
        );

        const alice = await alicePromise;
        const bob = await bobPromise;

        // tell bob to check fore the testPersonObj it should have arrived after the chum sync
        const result = await sendToBob(FUNCTION.checkExistence, testRes.hash);

        expect(result).to.equal(true);

        expect(alice.obj.errors.length).to.equal(0);
        expect(bob.obj.errors.length).to.equal(0);

        communicationManager.closeConnection();

        expect(true).to.be.an('boolean');
    });

    it('connect and authenticate when the public keys are already exchanged', async function () {
        const communicationManager = createCommunicationManager();

        expect(authenticatedContact).to.not.be.an('undefined');

        // connect Alice and Bob to web socket server
        await Promise.all([
            sendToBob(FUNCTION.connectNextTime),
            communicationManager.connectNextTime(
                CONFIGURATION.commServerUrl,
                authenticatedContact,
                true
            )
        ]);

        await communicationManager.sendEncryptedMessage('Hello world!', true, true);

        communicationManager.closeConnection();

        expect(true).to.be.an('boolean');
    });

    it('instance take over', async function () {
        const communicationManager = createCommunicationManager();
        const generatedPairingInformation = await sendToBob(
            FUNCTION.generateTaveOverPairingInformation
        );

        // exchange public key information so that bob's public key will be the remote public key
        const bobPubKey = generatedPairingInformation.publicKeyLocal;
        generatedPairingInformation.publicKeyLocal = generatedPairingInformation.publicKeyRemote;
        generatedPairingInformation.publicKeyRemote = bobPubKey;

        communicationManager.setPassword(CONFIGURATION.alice.instanceOptions.secret);

        // connect Alice and Bob to web socket server
        await Promise.all([
            sendToBob(FUNCTION.connectForTakeOver),
            communicationManager.connectFirstTime(
                CONFIGURATION.commServerUrl,
                generatedPairingInformation,
                true
            )
        ]);

        communicationManager.closeConnection();

        expect(true).to.be.an('boolean');
    });

    after(async () => {
        await sendToBob(FUNCTION.closeAllConnections);
        closeInstance();
        CommunicationServer.stop();
    });
});
