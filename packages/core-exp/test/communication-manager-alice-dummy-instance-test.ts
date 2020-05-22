import {AuthenticatedContact, Instance, SHA256IdHash} from '@OneCoreTypes';
import {expect} from 'chai';
import {ChildProcess, fork} from 'child_process';
import {createMessageBus} from '../lib/message-bus';
import {createCommunicationManager} from '../lib/communication-manager';
import {initInstance, closeInstance, getInstanceIdHash} from '../lib/instance';
import {createSingleObjectThroughImpurePlan} from '../lib/plan';
import {isObject} from '../lib/util/type-checks-basic';
import {authenticateOwner, loadInstanceKeys} from '../lib/instance-crypto';
import {CONFIGURATION, FUNCTION} from './_communication_manager_common';
import * as CommunicationServer from '../lib/tools/communication-server';
import * as Logger from '../lib/logger';
import {deleteTestDB} from './_helpers';

Logger.start({includeInstanceName: true});

const MessageBus = createMessageBus('communication-manager-alice-dummy-instance-test');

describe('Establish a connection between Alice and Bob using and start chums.', () => {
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
        BobsProcess = fork('./test/communication-manager-bob-chum.js');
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

    it('connect with Bob from a dummy instnce', async function test() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(10000);

        const dummyInstnce = await createSingleObjectThroughImpurePlan(
            {module: '@one/instance-creator'},
            CONFIGURATION.dummy.instanceOptions
        );

        await authenticateOwner(
            CONFIGURATION.dummy.instanceOptions.secret,
            dummyInstnce.obj.owner,
            dummyInstnce.idHash
        );

        await loadInstanceKeys(CONFIGURATION.dummy.instanceOptions.secret, dummyInstnce.idHash);

        const communicationManager = createCommunicationManager(dummyInstnce.idHash);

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

        expect(connection.remotePersonIdHash).to.be.equal(authenticatedContact.personIdHash);

        communicationManager.closeConnection();
    });

    after(async () => {
        await deleteTestDB(CONFIGURATION.alice.instanceOptions.directory);
        await sendToBob(FUNCTION.closeAllConnections);
        closeInstance();
        BobsProcess.disconnect();
        CommunicationServer.stop();
    });
});
