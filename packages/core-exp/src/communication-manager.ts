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
import {Person, SHA256IdHash} from '@OneCoreTypes';
import {toByteArray} from 'base64-js';
import {
    decryptWithInstancePublicKey,
    encryptWithInstancePublicKey,
    getPublicEncryptionKeyAsUint8Array,
    getPublicInstanceEncryptionKeyAsBase64,
    Uint8ArrayToString
} from './instance-crypto';
import {WriteStorageApi} from './storage';
import {createRandomString} from './system/crypto-helpers';
import {createRethrowingAsyncErrorWrapper} from './util/function';
import {createTrackingPromise} from './util/promise';
import {createWebsocketPromisifier} from './websocket-promisifier';
import * as StorageStreams from '../lib/system/storage-streams';

// This values need to be different from the ones from chum-base.
const MESSAGE_TYPES = {
    // Authenticates two instances by exchanging their public keys.
    AUTHENTICATION_WITH_EXCHANGING_KEYS: 9,

    // Authenticates two instances when they already know each others public keys.
    AUTHENTICATION_WITHOUT_EXCHANGING_KEYS: 10
};

interface PairingInformation {
    authenticationTag: string;
    publicKeyLocal: string;
    publicKeyRemote: string;
}

const pairingInformations = new Map<
    PairingInformation['publicKeyRemote'],
    {pairingInformation: PairingInformation; creationTimestamp: number}
>();
const isValidFor = 60000; // 1 minute

async function genareteFirstPairingInformation(): Promise<PairingInformation> {
    const pairingInformation = {
        authenticationTag: await createRandomString(),
        publicKeyRemote: await createRandomString(),
        publicKeyLocal: getPublicInstanceEncryptionKeyAsBase64()
    };

    pairingInformations.set(pairingInformation.publicKeyRemote, {
        pairingInformation,
        creationTimestamp: Date.now()
    });

    return pairingInformation;
}

async function generatePairingInformationFor(partnerIdHash: SHA256IdHash<Person>) {
    const pairingInformation = {
        authenticationTag: await createRandomString(),
        publicKeyRemote: getPublicInstanceEncryptionKeyAsBase64(), // todo use get keys with partner id hash
        publicKeyLocal: getPublicInstanceEncryptionKeyAsBase64()
    };

    pairingInformations.set(pairingInformation.publicKeyRemote, {
        pairingInformation,
        creationTimestamp: Date.now()
    });

    return pairingInformation;
}

function validateInvitation(id: PairingInformation['publicKeyRemote']): boolean {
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

export type AuthenticateFn = () => Uint8Array | undefined;

/**
 * Gets the url for now and then it calls the generateInvitation,
 * then it uses the websocket promisifier.
 * Import the message obj and use web socket and rewrite the onopen function
 * if we use the web socket we have the message id.
 * @param {string} url
 * @returns {Promise<void>}
 */
export async function connect(url: string): Promise<void> {
    const pairingInformation = await genareteFirstPairingInformation();
    const valid = validateInvitation(pairingInformation.publicKeyRemote);

    if (valid) {
        // TODO: if invitation is valid, accept the connection the url given as parameter is the
        //  communication server url
    }

    const fakeWritestorageApiObj = {
        createFileWriteStream: StorageStreams.createFileWriteStream
    } as WriteStorageApi;

    const webSocketObject = createWebsocketPromisifier(fakeWritestorageApiObj);

    // Tracks the results of the authentication service function called by the remote instance.
    // The authentication either ends in failure or with an encrypted message.
    const authenticationTracker = createTrackingPromise<Uint8Array>();

    // Create an exception-intercepting wrapper function for functions we manage but that
    // are invoked by the remote instance through the websocket-promisifier connection. The
    // actual caller only gets a generic error message, the place where the error must be
    // handled is here, however.
    const authServiceFnErrorWrapper = createRethrowingAsyncErrorWrapper(
        authenticationTracker.reject
    );

    // TODO: from where do I receive the encrypted authentication tag?
    const encryptedAuthTag = getPublicEncryptionKeyAsUint8Array();

    webSocketObject.addService(
        9,
        MESSAGE_TYPES.AUTHENTICATION_WITH_EXCHANGING_KEYS,
        authServiceFnErrorWrapper(
            authenticateInstanceWithExchangingPublicKeys(
                encryptedAuthTag,
                pairingInformation.publicKeyLocal,
                pairingInformation.authenticationTag
            )
        )
    );
    webSocketObject.addService(
        10,
        MESSAGE_TYPES.AUTHENTICATION_WITHOUT_EXCHANGING_KEYS,
        authServiceFnErrorWrapper(
            authenticateInstanceWithoutExchangingPublicKeys(
                encryptedAuthTag,
                pairingInformation.publicKeyLocal
            )
        )
    );
    await webSocketObject.connect(url, pairingInformation.publicKeyRemote);
}

function authenticateInstanceWithExchangingPublicKeys(
    encryptedAuthenticationTag: Uint8Array,
    senderPublicKey: string,
    authenticationTag: string
): AuthenticateFn {
    return function AuthenticateFn() {
        const otherInstancePublicKeyAsUint8Array = toByteArray(senderPublicKey);
        // decrypt the authentication tag
        const decryptedMessage = Uint8ArrayToString(
            decryptWithInstancePublicKey(
                otherInstancePublicKeyAsUint8Array,
                encryptedAuthenticationTag
            )
        );

        // compare the decrypted authentication tag with the already known authentication tag
        if (decryptedMessage === authenticationTag) {
            // encrypt the authentication tag with the other instance public key in order for
            // the other instance to authenticate my instance
            return encryptWithInstancePublicKey(
                otherInstancePublicKeyAsUint8Array,
                toByteArray(authenticationTag)
            );
        } else {
            return undefined;
        }
    };
}

function authenticateInstanceWithoutExchangingPublicKeys(
    encryptedAuthenticationTag: Uint8Array,
    senderPublicKey: string
): AuthenticateFn {
    return function AuthenticateFn() {
        const otherInstancePublicKeyAsUint8Array = toByteArray(senderPublicKey);
        // decrypt the authentication tag
        const decryptedMessage = Uint8ArrayToString(
            decryptWithInstancePublicKey(
                otherInstancePublicKeyAsUint8Array,
                encryptedAuthenticationTag
            )
        );
        // encrypt the received authentication tag with other instance public key and send it so
        // that the other instance can authenticate my instance
        return encryptWithInstancePublicKey(
            otherInstancePublicKeyAsUint8Array,
            toByteArray(decryptedMessage)
        );
    };
}
