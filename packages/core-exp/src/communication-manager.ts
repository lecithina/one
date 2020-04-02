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
import {AuthenticatedContact} from '@OneCoreTypes';
import {
    CommunicationAPI,
    communicationCreator,
    PairingInformation,
    MESSAGE_TYPES
} from './communication-creator';
import {createError} from './errors';
import {getInstanceIdHash} from './instance';
import {getAllValues} from './reverse-map-query';
import {getObjectWithType} from './storage-unversioned-objects';
import {createRethrowingAsyncErrorWrapper} from './util/function';
import {createTrackingPromise} from './util/promise';
import {WebsocketPromisifierAPI} from './websocket-promisifier';

/**
 * The exported interface for the communication manager.
 * This interface is used by the user to connect to a web socket server and communicate to the
 * other instance.
 */
export interface CommunicationManagerAPI {
    getFirstPairingInformation: () => Promise<PairingInformation>;
    connectFirstTime: (
        url: string,
        pairingInformation: PairingInformation,
        invited: boolean
    ) => Promise<AuthenticatedContact | undefined>;
    connectNextTime: (
        url: string,
        authenticatedContact: AuthenticatedContact,
        invited: boolean
    ) => Promise<void>;
    sendEncryptedMessage: (message: string, encrypted: boolean, signed: boolean) => Promise<void>;
    closeConnection: () => void;
    getWebSocketPromisifier: () => WebsocketPromisifierAPI;
}

/**
 * Manages the process for communication using web sockets servers.
 * @returns {CommunicationManagerAPI}
 */
export function createCommunicationManager(): CommunicationManagerAPI {
    let websocketPromisifierAPI: WebsocketPromisifierAPI;
    let communicationAPI: CommunicationAPI;

    /**
     * The generate first pairing information from communication API is called. The pairing
     * information need to be returned so the user can send them to the other instance with who
     * want to communicate.
     * @returns {Promise<PairingInformation>}
     */
    async function getFirstPairingInformation(): Promise<PairingInformation> {
        if (!communicationAPI) {
            communicationAPI = communicationCreator();
        }

        return await communicationAPI.generateFirstPairingInformation();
    }

    /**
     * The service for exchanging of symmetric key need to be added immediately after the
     * authentication (both authentication cases will have to register this service) because
     * after the authentication is being done, the messages will be encrypted using just the
     * symmetric key and not the instance public key as in the connection and authentication steps.
     * @param {boolean} invited
     * @param {boolean} takeOver
     */
    async function exchangeSymmetricKeyService(invited: boolean, takeOver = false): Promise<void> {
        const symmetricKeyTracker = createTrackingPromise<string>();
        const StoreSymmetricKeyFnErrorWrapper = createRethrowingAsyncErrorWrapper(
            symmetricKeyTracker.reject
        );

        websocketPromisifierAPI.addService(
            0,
            MESSAGE_TYPES.EXCHANGE_SYMMETRIC_KEY,
            StoreSymmetricKeyFnErrorWrapper(communicationAPI.storeSymmetricKey())
        );

        if (invited) {
            await communicationAPI.sendSymmetricKey();
        } else {
            await communicationAPI.symmetricKeyExchanged;
        }
        websocketPromisifierAPI.removeService(0, MESSAGE_TYPES.EXCHANGE_SYMMETRIC_KEY);

        if (takeOver) {
            /**
             * In this case the instance want to take over another instance because they both
             * have the same owner. An additional step is required: the overwrite of the owner keys.
             */
            const personKeysOverwriteTracker = createTrackingPromise<void>();
            const StorePersonKeyPairsFnErrorWrapper = createRethrowingAsyncErrorWrapper(
                personKeysOverwriteTracker.reject
            );

            websocketPromisifierAPI.addService(
                0,
                MESSAGE_TYPES.SHARE_PERSON_KEY_PAIR,
                StorePersonKeyPairsFnErrorWrapper(communicationAPI.storePersonKeyPairs())
            );

            if (invited) {
                await communicationAPI.personKeyPairsOverwritten;
            } else {
                await communicationAPI.sendPersonKeyPairs();
            }

            websocketPromisifierAPI.removeService(0, MESSAGE_TYPES.SHARE_PERSON_KEY_PAIR);
        } else {
            const messageTracker = createTrackingPromise<void>();
            const ReceivedEncryptedMessageFnErrorWrapper = createRethrowingAsyncErrorWrapper(
                messageTracker.reject
            );

            websocketPromisifierAPI.addService(
                0,
                MESSAGE_TYPES.SEND_MESSAGE,
                ReceivedEncryptedMessageFnErrorWrapper(communicationAPI.receivedEncryptedMessage())
            );
        }
    }

    /**
     * This function is used for the first connection between instances. After the connection
     * the authentication step is being done and if the authentication was successfully, the
     * person keys objects are being exchanged (in order to have access to other person signing
     * key so that I can verify the future messages that are being sent to me if they belong
     * indeed to the other instance with who I think I am communicating).
     * After the keys objects are being exchanged, the service is being removed and the
     * symmetric key exchange service is being added so that the future message to be encrypted
     * using symmetric key and not instance public key as in the previous steps.
     * The returned value will be an AuthenticatedContact object which will contain both instance id
     * hash and person id hash of my communication partner.
     * @param {string} url
     * @param {PairingInformation} pairingInformation
     * @param {boolean} invited - true if I was invited and false if I invited someone
     * @returns {Promise<AuthenticatedContact | undefined>}
     */
    async function connectFirstTime(
        url: string,
        pairingInformation: PairingInformation,
        invited: boolean
    ): Promise<AuthenticatedContact | undefined> {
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

        let authenticationResponse;

        // when the connection is successfully generated, the authentication service is being added
        websocketPromisifierAPI.addService(
            0,
            MESSAGE_TYPES.AUTHENTICATION_WITH_EXCHANGING_KEYS,
            authServiceFnErrorWrapper(
                communicationAPI.authenticateInstanceWithExchangingPublicKeys()
            )
        );

        const thisInstanceIdHash = getInstanceIdHash();

        if (!thisInstanceIdHash) {
            throw createError('CONNECT-FIRST-TIME');
        }

        const thisInstanceKeyLink = await getAllValues(thisInstanceIdHash, true, 'Keys');
        const thisInstanceKeys = await getObjectWithType(thisInstanceKeyLink[0].toHash, 'Keys');

        if (invited) {
            authenticationResponse = await communicationAPI.firtsAuthentication(
                JSON.stringify(thisInstanceKeys)
            );

            // when the authentication is successfully, the authentication service is being
            // removed and the exchange of the person keys service is being registered
        } else {
            await communicationAPI.otherInstanceKeysStored;
            authenticationResponse = await communicationAPI.firtsAuthentication(
                JSON.stringify(thisInstanceKeys)
            );
        }

        if (authenticationResponse) {
            websocketPromisifierAPI.removeService(
                0,
                MESSAGE_TYPES.AUTHENTICATION_WITH_EXCHANGING_KEYS
            );

            if (pairingInformation.takeOver) {
                await exchangeSymmetricKeyService(invited, pairingInformation.takeOver);
            } else {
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

                const keysExchangeResponse = await communicationAPI.exchangePersonKeys();

                // when the exchange of the person keys is successfully, the service is being removed
                if (keysExchangeResponse) {
                    websocketPromisifierAPI.removeService(0, MESSAGE_TYPES.EXCHANGE_PERSON_KEYS);
                    // ad the service for exchanging the symmetric key
                    await exchangeSymmetricKeyService(invited);
                }
            }
        }

        return communicationAPI.getAuthenticatedContact();
    }

    /**
     * When the two instances have been connected before, they will know the details of the
     * communication partner and the AuthenticatedContact object which was returned by the first
     * connection function is enough for the future connection of the two partners.
     * @param {string} url
     * @param {AuthenticatedContact} authenticatedContact
     * @param {boolean} invited
     * @returns {Promise<void>}
     */
    async function connectNextTime(
        url: string,
        authenticatedContact: AuthenticatedContact,
        invited: boolean
    ): Promise<void> {
        if (!communicationAPI) {
            communicationAPI = communicationCreator();
        }

        // generate the pairing information based on other instance id hash from authenticated
        // contact object and my personal information which is accessed directly in the
        // communication creator
        const pairingInformation = await communicationAPI.generateNextPairingInformation(
            authenticatedContact.instanceIdHash
        );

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
            authenticatedContact
        );

        // when the authentication is successfully, the authentication service is being removed
        if (authenticationResponse) {
            websocketPromisifierAPI.removeService(
                0,
                MESSAGE_TYPES.AUTHENTICATION_WITHOUT_EXCHANGING_KEYS
            );
            await exchangeSymmetricKeyService(invited);
        }
    }

    /**
     * For sending an encrypted message the symmetric key need to be exchanged prior to this
     * operation. If the encrypted parameter is not specified, the default value is set to
     * false, so the message wil be send without being encrypted. Same goes for the signed
     * parameter, by default is being set to false, if the user wants to sign with it's person
     * signing key the message before sending it, then the signed parameter must be set to true.
     * @param {string} message
     * @param {boolean} encrypted
     * @param {boolean} signed
     * @returns {Promise<void>}
     */
    async function sendEncryptedMessage(
        message: string,
        encrypted = false,
        signed = false
    ): Promise<void> {
        await communicationAPI.sendMessage(message, encrypted, signed);
    }

    /**
     * This function closes the web socket connection from the communication API.
     */
    function closeConnection(): void {
        communicationAPI.closeConnection();
    }

    function getWebSocketPromisifier(): WebsocketPromisifierAPI {
        return websocketPromisifierAPI;
    }

    return {
        getFirstPairingInformation,
        connectFirstTime,
        connectNextTime,
        sendEncryptedMessage,
        closeConnection,
        getWebSocketPromisifier
    };
}
