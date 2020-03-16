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
import {createRandomString} from './system/crypto-helpers';

interface PairingInformation {
    instancePublicKey: string;
    authenticationTag: string;
    connectionTag: string;
}

const pairingInformations = new Map<
    PairingInformation['connectionTag'],
    {pairingInformation: PairingInformation; creationTimestamp: number}
>();
const commServerUrl = 'wss://chat.refinio.one/ws';
const isValidFor = 60000; // 1 minute

async function generateInvitation() {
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
