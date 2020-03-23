/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires */
import {AnyObject} from '@OneCoreTypes';
import {createMessageBus} from '../lib/message-bus';
import {
    CommunicationManagerAPI,
    createCommunicationManager,
    PairingInformation
} from '../lib/communication-manager';
import {initInstance} from '../lib/instance';
import {CONFIGURATION, FUNCTION} from './_communication_manager_common';
import {isFunction} from '../lib/util/type-checks-basic';
import * as Logger from '../lib/logger';

Logger.start({includeInstanceName: true});

const MessageBus = createMessageBus('test:communication-manager-bob');

let firstCommunicationManager: CommunicationManagerAPI;
let generatedFirstPairingInformation: PairingInformation;

function send(obj: AnyObject): void {
    if (!isFunction(process.send)) {
        throw new Error('process.send is not defined');
    }

    process.send(JSON.stringify(obj));
}

async function init(): Promise<PairingInformation> {
    MessageBus.send('log', 'init');

    await initInstance(CONFIGURATION.bob.instanceOptions);
    firstCommunicationManager = createCommunicationManager();
    generatedFirstPairingInformation = await firstCommunicationManager.generateFirstPairingInformation();

    return generatedFirstPairingInformation;
}

async function connect(): Promise<void> {
    await firstCommunicationManager.connect(
        CONFIGURATION.commServerUrl,
        generatedFirstPairingInformation
    );
}

async function authenticateWithExchangingPubKeys(
    encryptedMessage: Uint8Array,
    alicePubKey: string
): Promise<void> {
    await firstCommunicationManager.firtsAuthentication(encryptedMessage, alicePubKey);
}

process.on('message', msg => {
    MessageBus.send('log', 'Received message ' + JSON.stringify(msg));

    try {
        switch (msg.type) {
            case FUNCTION.init: {
                init()
                    .then(result => send({id: msg.id, data: result}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.connect: {
                connect()
                    .then(() => send({id: msg.id}))
                    .catch(err => {
                        MessageBus.send('error', err);
                        return send({id: msg.id, error: err});
                    });
                break;
            }
            case FUNCTION.authenticateWithExchangingPubKeys: {
                authenticateWithExchangingPubKeys(msg.data.encryptedMessage, msg.data.alicePubKey)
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
