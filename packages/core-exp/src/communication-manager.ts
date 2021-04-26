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
import {fromByteArray, toByteArray} from 'base64-js';
import type {
    AuthenticatedContact,
    CommunicationAPI,
    PairingInformation
} from './communication-creator';
import {communicationCreator, MESSAGE_TYPES} from './communication-creator';
import {getInstanceOwnerIdHash} from './instance';
import {createMessageBus} from './message-bus';
import type {Instance} from './recipes';
import {createRethrowingAsyncErrorWrapper} from './util/function';
import {createTrackingPromise} from './util/promise';
import type {SHA256IdHash} from './util/type-checks';
import type {WebsocketPromisifierAPI} from './websocket-promisifier';

const MessageBus = createMessageBus('communication-manager');

/**
 * The exported interface for the communication manager.
 * This interface is used by the user to connect to a web socket server and communicate to the
 * other instance.
 */
export interface CommunicationManagerAPI {
    getFirstPairingInformation: (takeOver?: boolean) => Promise<PairingInformation>;
    connectFirstTime: (
        url: string,
        pairingInformation: PairingInformation,
        invited: boolean
    ) => Promise<AuthenticatedContact | undefined>;
    connectNextTime: (url: string, authenticatedContact: AuthenticatedContact) => Promise<void>;
    sendEncryptedMessage: (message: string, encrypted?: boolean, signed?: boolean) => Promise<void>;
    closeConnection: () => void;
    getWebSocketPromisifier: () => WebsocketPromisifierAPI;
    setPassword: (password: string) => void;
    consumeReceivedMessage: () => Promise<string | undefined>;
    connectToPersonalCloud: (
        url: string,
        pairingInformation: PairingInformation,
        invited: boolean
    ) => Promise<void>;
    generateDerivationKey: (nonce?: string) => Promise<string>;
    overwriteOwner: (
        thisInstanceIdHash: SHA256IdHash<Instance>,
        invited: boolean
    ) => Promise<AuthenticatedContact>;
}

/**
 * Manages the process for communication using web sockets servers.
 * have to be loaded from storage for each connection
 * @param {SHA256IdHash<Instance>} instanceIdHash
 * @returns {CommunicationManagerAPI}
 */
export function createCommunicationManager(
    instanceIdHash?: SHA256IdHash<Instance>
): CommunicationManagerAPI {
    let websocketPromisifierAPI: WebsocketPromisifierAPI;
    let communicationAPI: CommunicationAPI;

    /**
     * The generate first pairing information from communication API is called. The pairing
     * information need to be returned so the user can send them to the other instance with who
     * want to communicate.
     * @param {boolean} takeOver
     * @returns {Promise<PairingInformation>}
     */
    async function getFirstPairingInformation(takeOver = false): Promise<PairingInformation> {
        if (!communicationAPI) {
            communicationAPI = communicationCreator(instanceIdHash);
        }

        return await communicationAPI.generateFirstPairingInformation(takeOver);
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
            StoreSymmetricKeyFnErrorWrapper(communicationAPI.storeSymmetricKey)
        );

        const messageTracker = createTrackingPromise<void>();
        const ReceivedEncryptedMessageFnErrorWrapper = createRethrowingAsyncErrorWrapper(
            messageTracker.reject
        );
        websocketPromisifierAPI.addService(
            0,
            MESSAGE_TYPES.SEND_MESSAGE,
            ReceivedEncryptedMessageFnErrorWrapper(communicationAPI.receivedEncryptedMessage)
        );

        if (invited) {
            await communicationAPI.symmetricKeyExchanged;
        } else {
            await communicationAPI.sendSymmetricKey();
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
                StorePersonKeyPairsFnErrorWrapper(communicationAPI.storePersonKeyPairs)
            );

            if (invited) {
                await communicationAPI.personKeyPairsOverwritten;
            } else {
                await communicationAPI.sendPersonKeyPairs();
            }

            websocketPromisifierAPI.removeService(0, MESSAGE_TYPES.SHARE_PERSON_KEY_PAIR);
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
            communicationAPI = communicationCreator(instanceIdHash);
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
            authServiceFnErrorWrapper(communicationAPI.authenticateInstanceWithExchangingPublicKeys)
        );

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
            MESSAGE_TYPES.VERIFY_PERSON_KEYS,
            messageServiceFnErrorWrapper(communicationAPI.verifyOtherPersonKeys)
        );
        websocketPromisifierAPI.addService(
            0,
            MESSAGE_TYPES.STORE_PERSON_KEYS,
            messageServiceFnErrorWrapper(communicationAPI.storeOtherPersonKeys)
        );

        let authenticationResponse;

        if (invited) {
            authenticationResponse = await communicationAPI.firtsAuthentication(invited);
            await communicationAPI.otherInstanceKeysStored;
            // when the authentication is successfully, the authentication service is being
            // removed and the exchange of the person keys service is being registered
        } else {
            await communicationAPI.otherInstanceKeysStored;
            authenticationResponse = await communicationAPI.firtsAuthentication(invited);
        }

        let authenticatedContact = communicationAPI.getAuthenticatedContact();

        if (authenticationResponse) {
            websocketPromisifierAPI.removeService(
                0,
                MESSAGE_TYPES.AUTHENTICATION_WITH_EXCHANGING_KEYS
            );

            websocketPromisifierAPI.localPersonIdHash = getInstanceOwnerIdHash();

            if (pairingInformation.takeOver) {
                // if takeover remote and local are the same persons
                websocketPromisifierAPI.remotePersonIdHash = getInstanceOwnerIdHash();
            } else {
                if (invited) {
                    await communicationAPI.sendThisInstancePersonKeys();
                    await communicationAPI.otherInstancePersonKeysStored;
                } else {
                    await communicationAPI.otherInstancePersonKeysStored;
                    await communicationAPI.sendThisInstancePersonKeys();
                }

                // When the exchange of the person keys is successful the service is removed
                websocketPromisifierAPI.removeService(0, MESSAGE_TYPES.STORE_PERSON_KEYS);
                websocketPromisifierAPI.removeService(0, MESSAGE_TYPES.VERIFY_PERSON_KEYS);

                authenticatedContact = communicationAPI.getAuthenticatedContact();
                // set the remote person id hash from the authenticated contact
                websocketPromisifierAPI.remotePersonIdHash = authenticatedContact.personIdHash;
            }
            await exchangeSymmetricKeyService(invited, pairingInformation.takeOver);
        }

        return authenticatedContact;
    }

    /**
     * When the two instances have been connected before, they will know the details of the
     * communication partner and the AuthenticatedContact object which was returned by the first
     * connection function is enough for the future connection of the two partners.
     * @param {string} url
     * @param {AuthenticatedContact} authenticatedContact
     * @returns {Promise<void>}
     */
    async function connectNextTime(
        url: string,
        authenticatedContact: AuthenticatedContact
    ): Promise<void> {
        if (!communicationAPI) {
            communicationAPI = communicationCreator(instanceIdHash);
        }

        // generate the pairing information based on other instance id hash from authenticated
        // contact object and my personal information which is accessed directly in the
        // communication creator
        const pairingInformation = await communicationAPI.generateNextPairingInformation(
            authenticatedContact.instanceKeysHash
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
                communicationAPI.authenticateInstanceWithoutExchangingPublicKeys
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
            await exchangeSymmetricKeyService(authenticatedContact.invited);

            websocketPromisifierAPI.localPersonIdHash = getInstanceOwnerIdHash();
            websocketPromisifierAPI.remotePersonIdHash = authenticatedContact.personIdHash;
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

    function setPassword(password: string): void {
        if (!communicationAPI) {
            communicationAPI = communicationCreator(instanceIdHash);
        }
        communicationAPI.setPassword(password);
    }

    async function consumeReceivedMessage(): Promise<string | undefined> {
        return communicationAPI.consumeMessage();
    }

    async function generateDerivationKey(nonce?: string): Promise<string> {
        if (!communicationAPI) {
            communicationAPI = communicationCreator();
        }

        let salt;

        if (nonce) {
            salt = toByteArray(nonce);
        } else {
            salt = await communicationAPI.generateSalt();
        }
        await communicationAPI.keyDerivationFunction(salt);

        return fromByteArray(salt);
    }

    async function connectToPersonalCloud(
        url: string,
        pairingInformation: PairingInformation,
        invited: boolean
    ): Promise<void> {
        if (!communicationAPI) {
            communicationAPI = communicationCreator(instanceIdHash);
        }

        websocketPromisifierAPI = await communicationAPI.connect(url, pairingInformation);

        // Tracks the results of the authentication service function called by the remote instance.
        // The authentication either ends in failure or with an encrypted message.
        const authenticationTracker = createTrackingPromise<void>();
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
            MESSAGE_TYPES.AUTHENTICATE_VIA_KEY_DERIVATION,
            authServiceFnErrorWrapper(communicationAPI.authenticateInstanceWithKDF)
        );

        if (invited) {
            // send the received authentication tag encrypted with generated KDF and wait for
            // other instance to authenticate my instance and then authenticate the other instance
            await communicationAPI.sendEncryptedAuthenticationTag();
            await communicationAPI.authenticateWithKDF;
        } else {
            // decrypt received message and wait for other instance to authenticate my instance
            await communicationAPI.authenticateWithKDF;
            await communicationAPI.sendEncryptedAuthenticationTag();
        }

        websocketPromisifierAPI.removeService(0, MESSAGE_TYPES.AUTHENTICATE_VIA_KEY_DERIVATION);
    }

    async function overwriteOwner(
        thisInstanceIdHash: SHA256IdHash<Instance>,
        invited: boolean
    ): Promise<AuthenticatedContact> {
        communicationAPI.createInstanceCrypto(thisInstanceIdHash);

        const instanceAuthenticationTracker = createTrackingPromise<string>();
        const instanceAuthServiceFnErrorWrapper = createRethrowingAsyncErrorWrapper(
            instanceAuthenticationTracker.reject
        );
        // after both instances have been authenticated, the instance exchange service is added
        websocketPromisifierAPI.addService(
            0,
            MESSAGE_TYPES.EXCHANGE_INSTANCE_KEYS,
            instanceAuthServiceFnErrorWrapper(communicationAPI.storeOtherInstanceKeys)
        );

        if (invited) {
            await communicationAPI.sendInstanceKeys(invited, thisInstanceIdHash);
            await communicationAPI.otherInstanceKeysStored;
        } else {
            await communicationAPI.otherInstanceKeysStored;
            await communicationAPI.sendInstanceKeys(invited, thisInstanceIdHash);
        }

        websocketPromisifierAPI.removeService(0, MESSAGE_TYPES.EXCHANGE_INSTANCE_KEYS);

        const personKeysOverwriteTracker = createTrackingPromise<void>();
        const StorePersonKeyPairsFnErrorWrapper = createRethrowingAsyncErrorWrapper(
            personKeysOverwriteTracker.reject
        );
        websocketPromisifierAPI.addService(
            0,
            MESSAGE_TYPES.SHARE_PERSON_KEY_PAIR,
            StorePersonKeyPairsFnErrorWrapper(communicationAPI.storePersonKeysForInstanceOwner)
        );

        if (invited) {
            await communicationAPI.personKeyPairsOverwritten;
        } else {
            await communicationAPI.sendPersonKeyPairsForInstanceOwner(thisInstanceIdHash);
        }

        websocketPromisifierAPI.removeService(0, MESSAGE_TYPES.SHARE_PERSON_KEY_PAIR);

        communicationAPI.setPassword('');

        MessageBus.send('log', 'Instance taken over. Deleted rememberd password.');

        const authenticatedContact = communicationAPI.getAuthenticatedContact();
        // set the remote person id hash from the authenticated contact
        websocketPromisifierAPI.remotePersonIdHash = authenticatedContact.personIdHash;
        // in instance take over remote person and local person are the same
        websocketPromisifierAPI.localPersonIdHash = authenticatedContact.personIdHash;

        return authenticatedContact;
    }

    return {
        getFirstPairingInformation,
        connectFirstTime,
        connectNextTime,
        sendEncryptedMessage,
        closeConnection,
        getWebSocketPromisifier,
        setPassword,
        consumeReceivedMessage,
        connectToPersonalCloud,
        generateDerivationKey,
        overwriteOwner
    };
}
