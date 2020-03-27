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
import {Instance, Person, SHA256IdHash} from '@OneCoreTypes';
import {randomBytes, secretbox} from 'tweetnacl';
import {
    CommunicationAPI,
    communicationCreator,
    PairingInformation,
    MESSAGE_TYPES
} from './communication-creator';
import {createRethrowingAsyncErrorWrapper} from './util/function';
import {createTrackingPromise} from './util/promise';
import {WebsocketPromisifierAPI} from './websocket-promisifier';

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
