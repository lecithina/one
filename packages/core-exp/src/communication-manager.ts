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
    let websocketPromisifierAPI: WebsocketPromisifierAPI;
    let communicationAPI: CommunicationAPI;

    async function getFirstPairingInformation(): Promise<PairingInformation> {
        if (!communicationAPI) {
            communicationAPI = communicationCreator();
        }

        return await communicationAPI.generateFirstPairingInformation();
    }

    async function getNextPairingInformation(
        partnerInstanceIdHash: SHA256IdHash<Instance>
    ): Promise<PairingInformation> {
        if (!communicationAPI) {
            communicationAPI = communicationCreator();
        }

        return await communicationAPI.generateNextPairingInformation(partnerInstanceIdHash);
    }

    async function connectFirstTime(
        url: string,
        pairingInformation: PairingInformation,
        encryptedAuthenticationTag: string,
        encryptedPersonKeyObject: string,
        otherInstancePubKey?: string,
        otherInstanceIdHash?: SHA256IdHash<Instance>
    ): Promise<void> {
        if (!communicationAPI) {
            communicationAPI = communicationCreator();
        }

        websocketPromisifierAPI = await communicationAPI.connect(url, pairingInformation);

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
        websocketPromisifierAPI.addService(
            0,
            MESSAGE_TYPES.AUTHENTICATION_WITH_EXCHANGING_KEYS,
            authServiceFnErrorWrapper(communicationAPI.authenticateInstanceWithExchangingPublicKeys())
        );

        const authenticationResponse = await communicationAPI.firtsAuthentication(
            encryptedAuthenticationTag,
            otherInstancePubKey,
            otherInstanceIdHash
        );

        // when the authentication is successfully, the authentication service is being
        // removed and the exchange of the person keys service is being registered
        if (authenticationResponse) {
            websocketPromisifierAPI.removeService(0, MESSAGE_TYPES.AUTHENTICATION_WITH_EXCHANGING_KEYS);

            // Tracks the results of the message service function called by the remote instance.
            const messageTracker = createTrackingPromise<void>();

            // Create an exception-intercepting wrapper function for functions we manage but that
            // are invoked by the remote instance through the websocket-promisifier connection. The
            // actual caller only gets a generic error message, the place where the error must be
            // handled is here, however.
            const messageServiceFnErrorWrapper = createRethrowingAsyncErrorWrapper(
                messageTracker.reject
            );

            websocketPromisifierAPI.addService(
                0,
                MESSAGE_TYPES.EXCHANGE_PERSON_KEYS,
                messageServiceFnErrorWrapper(communicationAPI.storeOtherPersonKeys())
            );

            const keysExchangeResponse = await communicationAPI.exchangePersonKeys(
                encryptedPersonKeyObject,
                otherInstancePubKey
            );

            // when the exchange of the person keys is successfully, the service is being removed
            if (keysExchangeResponse) {
                websocketPromisifierAPI.removeService(0, MESSAGE_TYPES.EXCHANGE_PERSON_KEYS);
            }
            // todo
            //  get otherInstance InstanceIdHash and personIdHash from communicationCreator
            //  create a simple AuthenticatedContact one recipe containing {personIdHash,
            //  instanceIdHash}
        }
    }

    // todo refactor arguments to url and AuthenticationContact do generate pairing information
    //  in function
    // all of this are whys so they should go into the function comment
    async function connectNextTime(
        url: string,
        pairingInformation: PairingInformation,
        encryptedAuthenticationTag: string,
        otherInstancePubKey?: string
    ): Promise<void> {
        if (!communicationAPI) {
            communicationAPI = communicationCreator();
        }

        websocketPromisifierAPI = await communicationAPI.connect(url, pairingInformation);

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
        websocketPromisifierAPI.addService(
            0,
            MESSAGE_TYPES.AUTHENTICATION_WITHOUT_EXCHANGING_KEYS,
            authServiceFnErrorWrapper(
                communicationAPI.authenticateInstanceWithoutExchangingPublicKeys()
            )
        );

        const authenticationResponse = await communicationAPI.nextAuthentication(
            encryptedAuthenticationTag,
            otherInstancePubKey
        );

        // when the authentication is successfully, the authentication service is being removed
        if (authenticationResponse) {
            websocketPromisifierAPI.removeService(0, MESSAGE_TYPES.AUTHENTICATION_WITHOUT_EXCHANGING_KEYS);
        }
    }

    async function exchangeSymmetricKey(otherInstancePubKey?: string): Promise<void> {
        const symmetricKeyTracker = createTrackingPromise<void>();
        const StoreSymmetricKeyFnErrorWrapper = createRethrowingAsyncErrorWrapper(
            symmetricKeyTracker.reject
        );

        websocketPromisifierAPI.addService(
            0,
            MESSAGE_TYPES.EXCHANGE_SYMMETRIC_KEY,
            StoreSymmetricKeyFnErrorWrapper(communicationAPI.storeSymmetricKey())
        );

        const symmetricKey = randomBytes(secretbox.keyLength);
        const symmetricKeyExchanged = await communicationAPI.sendSymmetricKey(
            symmetricKey,
            otherInstancePubKey
        );

        if (symmetricKeyExchanged) {
            websocketPromisifierAPI.removeService(0, MESSAGE_TYPES.EXCHANGE_SYMMETRIC_KEY);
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

        websocketPromisifierAPI.addService(
            0,
            MESSAGE_TYPES.SEND_MESSAGE,
            ReceivedEncryptedMessageFnErrorWrapper(communicationAPI.receivedEncryptedMessage())
        );

        await communicationAPI.sendMessage(message, encrypted, signed, personIdHash);
    }

    function closeConnection(): void {
        communicationAPI.closeConnection();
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
