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
import {Instance, Keys, Person, SHA256IdHash} from '@OneCoreTypes';
import {fromByteArray, toByteArray} from 'base64-js';
import {randomBytes, secretbox, sign} from 'tweetnacl';
import {createError} from './errors';
import {
    createSignature,
    decryptWithInstancePublicKey,
    decryptWithSymmetricKey,
    encryptWithInstancePublicKey,
    encryptWithSymmetricKey,
    getPublicInstanceEncryptionKeyAsBase64,
    Uint8ArrayToString
} from './instance-crypto';
import {createMessageBus} from './message-bus';
import {getAllValues} from './reverse-map-query';
import {WriteStorageApi} from './storage';
import {getObjectWithType, storeUnversionedObject} from './storage-unversioned-objects';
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

    // Send the Person key object from one instance to the other.
    EXCHANGE_PERSON_KEYS: 11,

    // Send the symmetric key.
    EXCHANGE_SYMMETRIC_KEY: 12,

    // Send a message from one instance to the other one.
    SEND_MESSAGE: 12
};

// Type of the function called for AUTHENTICATION_WITH_EXCHANGING_KEYS messages.
export type FirstAuthenticateFn = (
    encryptedAuthenticationTag: string,
    senderPublicKey: string,
    otherInstanceIdHash: SHA256IdHash<Instance>
) => Promise<string>;

// Type of the function called for AUTHENTICATION_WITHOUT_EXCHANGING_KEYS messages.
export type NextAuthenticateFn = (
    encryptedAuthenticationTag: string,
    senderPublicKey: string
) => string;

// Type of the function called for EXCHANGE_PERSON_KEYS messages.
export type StoreOtherPersonKeysFn = (
    encryptedPersonKeyObject: string,
    otherInstancePubKey: string
) => Promise<void>;

// Type of the function called for EXCHANGE_SYMMETRIC_KEY messages.
export type StoreSymmetricKeyFn = (
    encryptedSymmetricKey: string,
    otherInstancePubKey: string
) => void;

// Type of the function called for SEND_MESSAGE messages.
export type ReceivedEncryptedMessageFn = (
    encrypted: boolean,
    signed: boolean,
    encryptedMessage: string,
    otherPersonIdHash: SHA256IdHash<Person>
) => Promise<unknown>;

// The information needed to establish a connection.
export interface PairingInformation {
    authenticationTag: string;
    publicKeyLocal: string;
    publicKeyRemote: string;
}

/** The exported interface for the communication API.
 * This interface is used inside communication manager to implement the hole connection and
 * authentication process.
 */
export interface CommunicationAPI {
    generateFirstPairingInformation: () => Promise<PairingInformation>;
    generateNextPairingInformation: (
        partnerInstanceIdHash: SHA256IdHash<Instance>
    ) => Promise<PairingInformation>;
    connect: (
        url: string,
        pairingInformation: PairingInformation
    ) => Promise<WebsocketPromisifierAPI>;
    authenticateInstanceWithExchangingPublicKeys: () => FirstAuthenticateFn;
    authenticateInstanceWithoutExchangingPublicKeys: () => NextAuthenticateFn;
    storeOtherPersonKeys: () => StoreOtherPersonKeysFn;
    storeSymmetricKey: () => StoreSymmetricKeyFn;
    receivedEncryptedMessage: () => ReceivedEncryptedMessageFn;
    firtsAuthentication: (
        encryptedAuthenticationTag: string,
        otherInstancePubKey?: string,
        otherInstanceIdHash?: SHA256IdHash<Instance>
    ) => Promise<unknown>;
    nextAuthentication: (
        encryptedAuthenticationTag: string,
        otherInstancePubKey?: string
    ) => Promise<unknown>;
    exchangePersonKeys: (
        encryptedPersonKeyObject: string,
        otherInstancePubKey?: string
    ) => Promise<unknown>;
    sendSymmetricKey: (
        symmetricKeyObject: Uint8Array,
        otherInstancePubKey?: string
    ) => Promise<unknown>;
    sendMessage: (
        message: string,
        encrypted: boolean,
        signed: boolean,
        personIdHash: SHA256IdHash<Person>
    ) => Promise<unknown>;
    closeConnection: () => void;
}

/**
 * Generates a communication API object which will have the connection and authentication
 * functions integrated.
 * @returns {CommunicationAPI}
 */
export function communicationCreator(): CommunicationAPI {
    const pairingInformations = new Map<
        PairingInformation['publicKeyRemote'],
        {pairingInformation: PairingInformation; creationTimestamp: number}
    >();

    const isValidFor = 60000; // 1 minute

    let webSocketObject: WebsocketPromisifierAPI;
    let pairingInformationObject: PairingInformation;

    let minimalWritestorageApiObj: WriteStorageApi;

    let symmetricKey: Uint8Array;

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
     * @returns {Promise<WebsocketPromisifierAPI>}
     */
    async function connect(
        url: string,
        pairingInformation: PairingInformation
    ): Promise<WebsocketPromisifierAPI> {
        const valid = validateInvitation(pairingInformation.publicKeyRemote);

        if (valid) {
            throw createError('INVALID-PAIRING-INFORMATION');
        }

        pairingInformationObject = pairingInformation;

        minimalWritestorageApiObj = {
            createFileWriteStream: StorageStreams.createFileWriteStream,
            storeUnversionedObject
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
        return webSocketObject;
    }

    function authenticateInstanceWithExchangingPublicKeys(): FirstAuthenticateFn {
        return async function FirstAuthenticateFn(
            encryptedAuthenticationTagString: string,
            otherInstancePubKey: string,
            otherInstanceIdHash: SHA256IdHash<Instance>
        ) {
            const encryptedAuthenticationTag = toByteArray(encryptedAuthenticationTagString);
            const authenticationTag = toByteArray(pairingInformationObject.authenticationTag);
            const otherInstancePublicKeyAsUint8Array = toByteArray(otherInstancePubKey);
            // decrypt the authentication tag
            const decryptedMessage = decryptWithInstancePublicKey(
                otherInstancePublicKeyAsUint8Array,
                encryptedAuthenticationTag
            );

            // compare the decrypted authentication tag with the already known authentication tag
            if (decryptedMessage.toString() === authenticationTag.toString()) {
                if (otherInstanceIdHash && otherInstancePubKey) {
                    MessageBus.send('log', 'Other instance pub key stored.');
                    await minimalWritestorageApiObj.storeUnversionedObject({
                        type: 'Keys',
                        owner: otherInstanceIdHash,
                        publicKey: otherInstancePubKey
                    });
                }

                // encrypt the authentication tag with the other instance public key in order for
                // the other instance to authenticate my instance
                return fromByteArray(
                    encryptWithInstancePublicKey(
                        otherInstancePublicKeyAsUint8Array,
                        authenticationTag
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
            const encryptedAuthenticationTag = toByteArray(encryptedAuthenticationTagString);
            const otherInstancePublicKeyAsUint8Array = toByteArray(otherInstancePubKey);
            // decrypt the authentication tag
            const decryptedMessage = decryptWithInstancePublicKey(
                otherInstancePublicKeyAsUint8Array,
                encryptedAuthenticationTag
            );
            // encrypt the received authentication tag with other instance public key and send it so
            // that the other instance can authenticate my instance
            return fromByteArray(
                encryptWithInstancePublicKey(otherInstancePublicKeyAsUint8Array, decryptedMessage)
            );
        };
    }

    function storeOtherPersonKeys(): StoreOtherPersonKeysFn {
        return async function StoreOtherPersonKeysFn(
            encryptedPersonKeyObject: string,
            otherInstancePubKey: string
        ): Promise<void> {
            const encryptedPersonKeyObjectAsUint8Array = toByteArray(encryptedPersonKeyObject);
            const otherInstancePublicKeyAsUint8Array = toByteArray(otherInstancePubKey);
            // decrypt the keys object
            const decryptedMessageAsUint8Array = decryptWithInstancePublicKey(
                otherInstancePublicKeyAsUint8Array,
                encryptedPersonKeyObjectAsUint8Array
            );
            const decryptedMessage = Uint8ArrayToString(decryptedMessageAsUint8Array);
            const otherPersonKeys = JSON.parse(decryptedMessage) as Keys;

            await minimalWritestorageApiObj.storeUnversionedObject(otherPersonKeys);
            MessageBus.send('log', 'Other person pub keys stored.');
        };
    }

    function storeSymmetricKey(): StoreSymmetricKeyFn {
        return function StoreSymmetricKeyFn(
            encryptedSymmetricKey: string,
            otherInstancePubKey: string
        ) {
            const encryptedSymmetricKeyAsUint8Array = toByteArray(encryptedSymmetricKey);
            const otherInstancePublicKeyAsUint8Array = toByteArray(otherInstancePubKey);

            symmetricKey = decryptWithInstancePublicKey(
                otherInstancePublicKeyAsUint8Array,
                encryptedSymmetricKeyAsUint8Array
            );
        };
    }

    function receivedEncryptedMessage(): ReceivedEncryptedMessageFn {
        return async function ReceivedEncryptedMessageFn(
            encrypted = false,
            signed = false,
            encryptedMessage: string,
            otherPersonIdHash: SHA256IdHash<Person>
        ) {
            const partnerPersonKeyLink = await getAllValues(otherPersonIdHash, true, 'Keys');
            const partnerPersonKeys = await getObjectWithType(
                partnerPersonKeyLink[0].toHash,
                'Keys'
            );
            const partnerSignKey = partnerPersonKeys.publicSignKey;
            let encryptedMessageAsUint8Array: Uint8Array | null;

            encryptedMessageAsUint8Array = toByteArray(encryptedMessage);

            if (encrypted) {
                encryptedMessageAsUint8Array = decryptWithSymmetricKey(
                    symmetricKey,
                    encryptedMessageAsUint8Array
                );
            }

            if (signed && partnerSignKey) {
                encryptedMessageAsUint8Array = sign.open(
                    encryptedMessageAsUint8Array,
                    toByteArray(partnerSignKey)
                );
            }

            return encryptedMessageAsUint8Array
                ? fromByteArray(encryptedMessageAsUint8Array)
                : undefined;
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
        MessageBus.send('log', 'first authentication function');

        const senderPublicKey = otherInstancePubKey
            ? otherInstancePubKey
            : pairingInformationObject.publicKeyRemote;

        return await webSocketObject.send(
            MESSAGE_TYPES.AUTHENTICATION_WITH_EXCHANGING_KEYS,
            encryptedAuthenticationTag,
            senderPublicKey,
            otherInstanceIdHash
        );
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
    ): Promise<unknown> {
        const senderPublicKey = otherInstancePubKey
            ? otherInstancePubKey
            : pairingInformationObject.publicKeyRemote;
        return await webSocketObject.send(
            MESSAGE_TYPES.AUTHENTICATION_WITHOUT_EXCHANGING_KEYS,
            encryptedAuthenticationTag,
            senderPublicKey
        );
    }

    /**
     * Send the current Person Keys object to the other instance.
     * @param {string} encryptedPersonKeyObject
     * @param {string} otherInstancePubKey
     * @returns {Promise<unknown>}
     */
    async function exchangePersonKeys(
        encryptedPersonKeyObject: string,
        otherInstancePubKey?: string
    ): Promise<unknown> {
        const senderPublicKey = otherInstancePubKey
            ? otherInstancePubKey
            : pairingInformationObject.publicKeyRemote;
        return await webSocketObject.send(
            MESSAGE_TYPES.EXCHANGE_PERSON_KEYS,
            encryptedPersonKeyObject,
            senderPublicKey
        );
    }

    async function sendSymmetricKey(
        symmetricKeyObject: Uint8Array,
        otherInstancePubKey?: string
    ): Promise<unknown> {
        symmetricKey = symmetricKeyObject;

        const senderPublicKey = otherInstancePubKey
            ? otherInstancePubKey
            : pairingInformationObject.publicKeyRemote;

        const encryptedSymmetricKey = fromByteArray(
            encryptWithInstancePublicKey(toByteArray(senderPublicKey), symmetricKeyObject)
        );

        return await webSocketObject.send(
            MESSAGE_TYPES.EXCHANGE_SYMMETRIC_KEY,
            encryptedSymmetricKey,
            senderPublicKey
        );
    }

    async function sendMessage(
        message: string,
        encrypted = false,
        signed = false,
        personIdHash: SHA256IdHash<Person>
    ): Promise<unknown> {
        let messageAsUint8Array;
        messageAsUint8Array = toByteArray(message);

        if (encrypted) {
            messageAsUint8Array = encryptWithSymmetricKey(symmetricKey, message);
        }

        if (signed) {
            messageAsUint8Array = createSignature(messageAsUint8Array);
        }

        return await webSocketObject.send(
            MESSAGE_TYPES.SEND_MESSAGE,
            encrypted,
            signed,
            messageAsUint8Array,
            personIdHash
        );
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
        authenticateInstanceWithExchangingPublicKeys,
        authenticateInstanceWithoutExchangingPublicKeys,
        storeOtherPersonKeys,
        storeSymmetricKey,
        receivedEncryptedMessage,
        firtsAuthentication,
        nextAuthentication,
        exchangePersonKeys,
        sendSymmetricKey,
        sendMessage,
        closeConnection
    };
}

/** The exported interface for the communication manager.
 * This interface is used by the user to connect to a web socket server and communicate to the
 * other instance.
 */
export interface CommunicationManagerAPI {
    getFirstPairingInformation: () => Promise<PairingInformation>;
    getNextPairingInformation: (
        partnerInstanceIdHash: SHA256IdHash<Instance>
    ) => Promise<PairingInformation>;
    connectFirstTime: (
        url: string,
        pairingInformation: PairingInformation,
        encryptedAuthenticationTag: string,
        encryptedPersonKeyObject: string,
        otherInstancePubKey?: string,
        otherInstanceIdHash?: SHA256IdHash<Instance>
    ) => Promise<void>;
    connectNextTime: (
        url: string,
        pairingInformation: PairingInformation,
        encryptedAuthenticationTag: string,
        otherInstancePubKey?: string
    ) => Promise<void>;
    exchangeSymmetricKey: (otherInstancePubKey?: string) => Promise<void>;
    sendEncryptedMessage: (
        message: string,
        encrypted: boolean,
        signed: boolean,
        personIdHash: SHA256IdHash<Person>
    ) => Promise<void>;
    closeConnection: () => void;
}

/**
 * Manages the process for communication using web sockets servers.
 * @returns {CommunicationManagerAPI}
 */
export function createCommunicationManager(): CommunicationManagerAPI {
    let webSocketObject: WebsocketPromisifierAPI;
    let communication: CommunicationAPI;

    async function getFirstPairingInformation(): Promise<PairingInformation> {
        if (!communication) {
            communication = communicationCreator();
        }

        return await communication.generateFirstPairingInformation();
    }

    async function getNextPairingInformation(
        partnerInstanceIdHash: SHA256IdHash<Instance>
    ): Promise<PairingInformation> {
        if (!communication) {
            communication = communicationCreator();
        }

        return await communication.generateNextPairingInformation(partnerInstanceIdHash);
    }

    async function connectFirstTime(
        url: string,
        pairingInformation: PairingInformation,
        encryptedAuthenticationTag: string,
        encryptedPersonKeyObject: string,
        otherInstancePubKey?: string,
        otherInstanceIdHash?: SHA256IdHash<Instance>
    ): Promise<void> {
        if (!communication) {
            communication = communicationCreator();
        }

        webSocketObject = await communication.connect(url, pairingInformation);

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

        // when the connection is successfully generated, the authentication service is being added
        webSocketObject.addService(
            0,
            MESSAGE_TYPES.AUTHENTICATION_WITH_EXCHANGING_KEYS,
            authServiceFnErrorWrapper(communication.authenticateInstanceWithExchangingPublicKeys())
        );

        const authenticationResponse = await communication.firtsAuthentication(
            encryptedAuthenticationTag,
            otherInstancePubKey,
            otherInstanceIdHash
        );

        // when the authentication is successfully, the authentication service is being
        // removed and the exchange of the person keys service is being registered
        if (authenticationResponse) {
            webSocketObject.removeService(0, MESSAGE_TYPES.AUTHENTICATION_WITH_EXCHANGING_KEYS);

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
                MESSAGE_TYPES.EXCHANGE_PERSON_KEYS,
                messageServiceFnErrorWrapper(communication.storeOtherPersonKeys())
            );

            const keysExchangeResponse = await communication.exchangePersonKeys(
                encryptedPersonKeyObject,
                otherInstancePubKey
            );

            // when the exchange of the person keys is successfully, the service is being removed
            if (keysExchangeResponse) {
                webSocketObject.removeService(0, MESSAGE_TYPES.EXCHANGE_PERSON_KEYS);
            }
        }
    }

    async function connectNextTime(
        url: string,
        pairingInformation: PairingInformation,
        encryptedAuthenticationTag: string,
        otherInstancePubKey?: string
    ): Promise<void> {
        if (!communication) {
            communication = communicationCreator();
        }

        webSocketObject = await communication.connect(url, pairingInformation);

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

        // when the connection is successfully generated, the authentication service is being added
        webSocketObject.addService(
            0,
            MESSAGE_TYPES.AUTHENTICATION_WITHOUT_EXCHANGING_KEYS,
            authServiceFnErrorWrapper(
                communication.authenticateInstanceWithoutExchangingPublicKeys()
            )
        );

        const authenticationResponse = await communication.nextAuthentication(
            encryptedAuthenticationTag,
            otherInstancePubKey
        );

        // when the authentication is successfully, the authentication service is being removed
        if (authenticationResponse) {
            webSocketObject.removeService(0, MESSAGE_TYPES.AUTHENTICATION_WITHOUT_EXCHANGING_KEYS);
        }
    }

    async function exchangeSymmetricKey(otherInstancePubKey?: string): Promise<void> {
        const symmetricKeyTracker = createTrackingPromise<void>();
        const StoreSymmetricKeyFnErrorWrapper = createRethrowingAsyncErrorWrapper(
            symmetricKeyTracker.reject
        );

        webSocketObject.addService(
            0,
            MESSAGE_TYPES.EXCHANGE_SYMMETRIC_KEY,
            StoreSymmetricKeyFnErrorWrapper(communication.storeSymmetricKey())
        );

        const symmetricKey = randomBytes(secretbox.keyLength);
        const symmetricKeyExchanged = await communication.sendSymmetricKey(
            symmetricKey,
            otherInstancePubKey
        );

        if (symmetricKeyExchanged) {
            webSocketObject.removeService(0, MESSAGE_TYPES.EXCHANGE_SYMMETRIC_KEY);
        }
    }

    async function sendEncryptedMessage(
        message: string,
        encrypted: boolean,
        signed: boolean,
        personIdHash: SHA256IdHash<Person>
    ): Promise<void> {
        const messageTracker = createTrackingPromise<void>();
        const ReceivedEncryptedMessageFnErrorWrapper = createRethrowingAsyncErrorWrapper(
            messageTracker.reject
        );

        webSocketObject.addService(
            0,
            MESSAGE_TYPES.SEND_MESSAGE,
            ReceivedEncryptedMessageFnErrorWrapper(communication.receivedEncryptedMessage())
        );

        await communication.sendMessage(message, encrypted, signed, personIdHash);
    }

    function closeConnection(): void {
        communication.closeConnection();
    }

    return {
        getFirstPairingInformation,
        getNextPairingInformation,
        connectFirstTime,
        connectNextTime,
        exchangeSymmetricKey,
        sendEncryptedMessage,
        closeConnection
    };
}
