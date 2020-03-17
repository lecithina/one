/**
 * This modules manages connections and invitations between two ONE instances.
 * Secure connection establishment is based on the exchange of pairing information
 * which are given securely from one instance to the other. How an application manges that
 * is up to it but the underlying functions of generating and accepting these invitations are
 * the same.
 *
 * Further more this should be an extraction of the connection and authentication steps from the
 * chum-sync.
 *
 *
 * @module
 */
import {getPublicInstanceEncryptionKeyAsBase64} from './instance-crypto';
import {WriteStorageApi} from './storage';
import {createRandomString} from './system/crypto-helpers';
import {createWebsocketPromisifier} from './websocket-promisifier';
import * as StorageStreams from '../lib/system/storage-streams';

interface PairingInformation {
    instancePublicKey: string;
    authenticationTag: string;
    connectionTag: string;
}

const pairingInformations = new Map<
    PairingInformation['connectionTag'],
    {pairingInformation: PairingInformation; creationTimestamp: number}
>();
const isValidFor = 60000; // 1 minute

async function generateInvitation(): Promise<PairingInformation> {
    const pairingInformation = {
        authenticationTag: await createRandomString(),
        connectionTag: await createRandomString(),
        instancePublicKey: getPublicInstanceEncryptionKeyAsBase64()
    };

    pairingInformations.set(pairingInformation.connectionTag, {
        pairingInformation,
        creationTimestamp: Date.now()
    });

    return pairingInformation;
}

function validateInvitation(id: PairingInformation['connectionTag']): boolean {
    const pairingInformation = pairingInformations.get(id);

    let isValid;

    if (pairingInformation) {
        isValid = pairingInformation.creationTimestamp <= Date.now() - isValidFor;

        if (isValid) {
            pairingInformations.delete(id);
        }
    }

    return !!isValid;
}

// gets the url for now and then it calls the generateInvitation
// then it uses the websocket promisifier
// import the message obj and use web socket and rewrite the onopen function
// if we use the web socket we have the message id
/**
 * @param {string} url
 * @returns {Promise<void>}
 */
export async function connect(url: string): Promise<void> {
    const pairingInformation = await generateInvitation();
    const valid = validateInvitation(pairingInformation.connectionTag);

    if (valid) {
        // if invitation is valid, accept the connection
        // the url given as parameter is the communication server url
    }

    const fakeWritestorageApiObj = {
        createFileWriteStream: StorageStreams.createFileWriteStream
    } as WriteStorageApi;

    const webSocketPromisifier = createWebsocketPromisifier(fakeWritestorageApiObj);
    await webSocketPromisifier.connect(url, pairingInformation.connectionTag);
}
