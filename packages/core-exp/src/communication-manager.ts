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
import {Instance, SHA256IdHash} from '@OneCoreTypes';
import {toByteArray} from 'base64-js';
import {createError} from './errors';
import {
    decryptWithInstancePublicKey,
    encryptWithInstancePublicKey,
    getPublicInstanceEncryptionKeyAsBase64,
    stringToUint8Array,
    Uint8ArrayToString
} from './instance-crypto';
import {createMessageBus} from './message-bus';
import {getAllValues} from './reverse-map-query';
import {WriteStorageApi} from './storage';
import {getObjectWithType} from './storage-unversioned-objects';
import {createRandomString} from './system/crypto-helpers';
import {createRethrowingAsyncErrorWrapper} from './util/function';
import {createTrackingPromise} from './util/promise';
import {createWebsocketPromisifier, WebsocketPromisifierAPI} from './websocket-promisifier';
import * as StorageStreams from '../lib/system/storage-streams';

const MessageBus = createMessageBus('communication-manager');

// This values need to be different from the ones from chum-base.
const MESSAGE_TYPES = {
    // Authenticates two instances by exchanging their public keys.
    AUTHENTICATION_WITH_EXCHANGING_KEYS: 9,

    // Authenticates two instances when they already know each others public keys.
    AUTHENTICATION_WITHOUT_EXCHANGING_KEYS: 10,

    // Send a JSON message from one instance to the other.
    GENERIC_MESSAGE: 11
};

// Type of the function called for AUTHENTICATION_WITH_EXCHANGING_KEYS messages.
export type FirstAuthenticateFn = (
    encryptedAuthenticationTag: string,
    senderPublicKey: string,
    authenticationTag: string
) => string;

// Type of the function called for AUTHENTICATION_WITHOUT_EXCHANGING_KEYS messages.
export type NextAuthenticateFn = (
    encryptedAuthenticationTag: string,
    senderPublicKey: string
) => string;

// Type of the function called for GENERIC_MESSAGE messages.
export type GenericMessageFn = (message: string) => void;

// The information needed to establish a connection.
export interface PairingInformation {
    authenticationTag: string;
    publicKeyLocal: string;
    publicKeyRemote: string;
}

// The exported interface for the communication manager.
export interface CommunicationManagerAPI {
    generateFirstPairingInformation: () => Promise<PairingInformation>;
    generateNextPairingInformation: (
        partnerInstanceIdHash: SHA256IdHash<Instance>
    ) => Promise<PairingInformation>;
    connect: (url: string, pairingInformation: PairingInformation) => Promise<void>;
    firtsAuthentication: (
        encryptedAuthenticationTag: string,
        otherInstancePubKey?: string,
        otherInstanceIdHash?: SHA256IdHash<Instance>
    ) => Promise<unknown>;
    nextAuthentication: (
        encryptedAuthenticationTag: string,
        otherInstancePubKey?: string
    ) => Promise<void>;
    sendGenericMessage: (message: string) => Promise<void>;
    closeConnection: () => void;
}

/**
 * Generates a communication manager object which will have the connection and authentication
 * functions integrated.
 * @returns {CommunicationManagerAPI}
 */
export function createCommunicationManager(): CommunicationManagerAPI {
    const pairingInformations = new Map<
        PairingInformation['publicKeyRemote'],
        {pairingInformation: PairingInformation; creationTimestamp: number}
    >();

    const isValidFor = 60000; // 1 minute

    let webSocketObject: WebsocketPromisifierAPI;
    let pairingInformationObject: PairingInformation;

    let minimalWritestorageApiObj: WriteStorageApi;

    /**
     * Generates the pairing information for the first connection, when the instances don't know any
     * information about each other.
     * @returns {Promise<PairingInformation>}
     */
    async function generateFirstPairingInformation(): Promise<PairingInformation> {
        const pairingInformation = {
            authenticationTag: await createRandomString(),
            publicKeyRemote: await createRandomString(),
            publicKeyLocal: getPublicInstanceEncryptionKeyAsBase64()
        };
        MessageBus.send('log', 'First pairing information generated.');

        pairingInformations.set(pairingInformation.publicKeyRemote, {
            pairingInformation,
            creationTimestamp: Date.now()
        });

        return pairingInformation;
    }

    /**
     * Generates the pairing information for the next connection, when the instances already know
     * the public key of the instance with who they want to communicate.
     * @param {SHA256IdHash<Person>} partnerInstanceIdHash
     * @returns {Promise<PairingInformation>}
     */
    async function generateNextPairingInformation(
        partnerInstanceIdHash: SHA256IdHash<Instance>
    ): Promise<PairingInformation> {
        // TODO: think about how we want to identify the keys of someone else in our instance
        const partnerInstanceKeyLink = await getAllValues(partnerInstanceIdHash, true, 'Keys');
        const partnerInstanceKeys = await getObjectWithType(
            partnerInstanceKeyLink[0].toHash,
            'Keys'
        );
        const pairingInformation = {
            authenticationTag: await createRandomString(),
            publicKeyRemote: partnerInstanceKeys.publicKey,
            publicKeyLocal: getPublicInstanceEncryptionKeyAsBase64()
        };
        MessageBus.send('log', 'Next pairing information generated.');

        pairingInformations.set(pairingInformation.publicKeyRemote, {
            pairingInformation,
            creationTimestamp: Date.now()
        });

        return pairingInformation;
    }

    /**
     * Verifies if the paring information received as argument is valid or not. If the paring
     *  information was generated for more than one minute (the default validity time) then it is no
     *  longer valid and an other pairing information needs to be generated before establishing the
     *  connection.
     *  @param {PairingInformation} id
     *  @returns {boolean}
     */
    function validateInvitation(id: PairingInformation['publicKeyRemote']): boolean {
        const thisPairingInformation = pairingInformations.get(id);

        let isValid;

        if (thisPairingInformation) {
            isValid = thisPairingInformation.creationTimestamp <= Date.now() - isValidFor;

            if (isValid) {
                pairingInformations.delete(id);
            }
        }

        return !!isValid;
    }

    /**
     * First verifies if the existing paring information is still valid, if not a error is being
     * throw. If the paring information is valid, then a web socket is being initialised and the
     * connection is started.
     * @param {string} url
     * @param {PairingInformation} pairingInformation
     * @returns {Promise<void>}
     */
    async function connect(url: string, pairingInformation: PairingInformation): Promise<void> {
        MessageBus.send(
            'log',
            'Connecting to  ' +
                url +
                ' using ' +
                pairingInformation.publicKeyRemote +
                ' and ' +
                pairingInformation.publicKeyLocal
        );

        const valid = validateInvitation(pairingInformation.publicKeyRemote);

        if (valid) {
            throw createError('INVALID-PAIRING-INFORMATION');
        }

        pairingInformationObject = pairingInformation;

        minimalWritestorageApiObj = {
            createFileWriteStream: StorageStreams.createFileWriteStream
        } as WriteStorageApi;

        webSocketObject = createWebsocketPromisifier(minimalWritestorageApiObj);

        // send just partner public key because in web socket connect function is being taken my
        // public key and with both keys is being open the connection
        await webSocketObject.connect(
            url,
            pairingInformation.publicKeyRemote,
            120000,
            pairingInformation.publicKeyLocal
        );

        addAuthentication();

        MessageBus.send('log', 'Connection established.');
    }

    /**
     * This function adds the services specific for the two authentication cases: when the
     * instances don't know any information about each others and when the instances already
     * know the public key oth the other instance because they were connected in the past.
     * It also adds the service for sending a generic message from one instance to the other.
     */
    function addAuthentication(): void {
        MessageBus.send('log', 'Adding authentication services.');

        // Tracks the results of the authentication service function called by the remote instance.
        // The authentication either ends in failure or with an encrypted message.
        const authenticationTracker = createTrackingPromise<string>();

        // Create an exception-intercepting wrapper function for functions we manage but that
        // are invoked by the remote instance through the websocket-promisifier connection. The
        // actual caller only gets a generic error message, the place where the error must be
        // handled is here, however.
        const authServiceFnErrorWrapper = createRethrowingAsyncErrorWrapper(
            authenticationTracker.reject
        );

        webSocketObject.addService(
            0,
            MESSAGE_TYPES.AUTHENTICATION_WITH_EXCHANGING_KEYS,
            authServiceFnErrorWrapper(authenticateInstanceWithExchangingPublicKeys())
        );

        webSocketObject.addService(
            0,
            MESSAGE_TYPES.AUTHENTICATION_WITHOUT_EXCHANGING_KEYS,
            authServiceFnErrorWrapper(authenticateInstanceWithoutExchangingPublicKeys())
        );
        MessageBus.send('log', 'Authentications services added.');

        MessageBus.send('log', 'Adding generic service.');

        // Tracks the results of the message service function called by the remote instance.
        const messageTracker = createTrackingPromise<void>();

        // Create an exception-intercepting wrapper function for functions we manage but that
        // are invoked by the remote instance through the websocket-promisifier connection. The
        // actual caller only gets a generic error message, the place where the error must be
        // handled is here, however.
        const messageServiceFnErrorWrapper = createRethrowingAsyncErrorWrapper(
            messageTracker.reject
        );

        webSocketObject.addService(
            0,
            MESSAGE_TYPES.GENERIC_MESSAGE,
            messageServiceFnErrorWrapper(receiveGenericMessage())
        );
    }

    function authenticateInstanceWithExchangingPublicKeys(): FirstAuthenticateFn {
        return function FirstAuthenticateFn(
            encryptedAuthenticationTagString: string,
            otherInstancePubKey: string
        ) {
            const encryptedAuthenticationTag = stringToUint8Array(encryptedAuthenticationTagString);
            const authenticationTag = pairingInformationObject.authenticationTag;
            const otherInstancePublicKeyAsUint8Array = toByteArray(otherInstancePubKey);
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
                return Uint8ArrayToString(
                    encryptWithInstancePublicKey(
                        otherInstancePublicKeyAsUint8Array,
                        toByteArray(authenticationTag)
                    )
                );
            } else {
                throw createError('COMM-AUTH-FIRST-TIME');
            }
        };
    }

    function authenticateInstanceWithoutExchangingPublicKeys(): NextAuthenticateFn {
        return function NextAuthenticateFn(
            encryptedAuthenticationTagString: string,
            otherInstancePubKey: string
        ) {
            const encryptedAuthenticationTag = stringToUint8Array(encryptedAuthenticationTagString);
            const otherInstancePublicKeyAsUint8Array = toByteArray(otherInstancePubKey);
            // decrypt the authentication tag
            const decryptedMessage = Uint8ArrayToString(
                decryptWithInstancePublicKey(
                    otherInstancePublicKeyAsUint8Array,
                    encryptedAuthenticationTag
                )
            );
            // encrypt the received authentication tag with other instance public key and send it so
            // that the other instance can authenticate my instance
            return Uint8ArrayToString(
                encryptWithInstancePublicKey(
                    otherInstancePublicKeyAsUint8Array,
                    toByteArray(decryptedMessage)
                )
            );
        };
    }

    /**
     * Sends the authentication message for exchanging instances public keys.
     * @param {Uint8Array} encryptedAuthenticationTag
     * @param {string} otherInstancePubKey
     * @param {SHA256IdHash<Instance>} otherInstanceIdHash
     * @returns {Promise<void>}
     */
    async function firtsAuthentication(
        encryptedAuthenticationTag: string,
        otherInstancePubKey?: string,
        otherInstanceIdHash?: SHA256IdHash<Instance>
    ): Promise<unknown> {
        MessageBus.send('log', 'Authenticate instances for the first time.');

        const senderPublicKey = otherInstancePubKey
            ? otherInstancePubKey
            : pairingInformationObject.publicKeyRemote;
        const response = await webSocketObject.send(
            MESSAGE_TYPES.AUTHENTICATION_WITH_EXCHANGING_KEYS,
            encryptedAuthenticationTag,
            senderPublicKey
        );

        if (response && otherInstanceIdHash && otherInstancePubKey) {
            await minimalWritestorageApiObj.storeUnversionedObject({
                type: 'Keys',
                owner: otherInstanceIdHash,
                publicKey: otherInstancePubKey
            });
        }

        return response;
    }

    /**
     * Sends the authentication message when the instance public keys are already known by the
     * both parties.
     * @param {Uint8Array} encryptedAuthenticationTag
     * @param {string} otherInstancePubKey
     * @returns {Promise<void>}
     */
    async function nextAuthentication(
        encryptedAuthenticationTag: string,
        otherInstancePubKey?: string
    ): Promise<void> {
        const senderPublicKey = otherInstancePubKey
            ? otherInstancePubKey
            : pairingInformationObject.publicKeyRemote;
        await webSocketObject.send(
            MESSAGE_TYPES.AUTHENTICATION_WITHOUT_EXCHANGING_KEYS,
            encryptedAuthenticationTag,
            senderPublicKey
        );
        MessageBus.send('log', 'Authenticate instances when they already know each other done.');
    }

    /**
     * The function called when receiving a generic message - MESSAGE_TYPES.GENERIC_MESSAGE.
     * @returns {GenericMessageFn}
     */
    function receiveGenericMessage(): GenericMessageFn {
        return function GenericMessageFn(message: string): void {
            MessageBus.send('log', 'Generic message received: ' + message);
        };
    }

    /**
     * Sends a generic message to the web socket object.
     * @param {string} message
     * @returns {Promise<void>}
     */
    async function sendGenericMessage(message: string): Promise<void> {
        await webSocketObject.send(MESSAGE_TYPES.GENERIC_MESSAGE, message);
    }

    /**
     * Closes the connection to the websocket server.
     */
    function closeConnection(): void {
        if (webSocketObject) {
            webSocketObject.close();
        }
    }

    return {
        generateFirstPairingInformation,
        generateNextPairingInformation,
        connect,
        firtsAuthentication,
        nextAuthentication,
        sendGenericMessage,
        closeConnection
    };
}
