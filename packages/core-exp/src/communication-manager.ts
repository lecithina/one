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
import {AuthenticatedContact, Instance, Person, SHA256IdHash} from '@OneCoreTypes';
import {fromByteArray, toByteArray} from 'base64-js';
import {randomBytes, secretbox} from 'tweetnacl';
import {
    CommunicationAPI,
    communicationCreator,
    PairingInformation,
    MESSAGE_TYPES
} from './communication-creator';
import {getInstanceIdHash} from './instance';
import {encryptWithInstancePublicKey, stringToUint8Array} from './instance-crypto';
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
        thisPersonIdHash: SHA256IdHash<Person>,
        invited: boolean,
        otherInstanceIdHash?: SHA256IdHash<Instance>
    ) => Promise<AuthenticatedContact | undefined>;
    connectNextTime: (url: string, authenticatedContact: AuthenticatedContact) => Promise<void>;
    exchangeSymmetricKey: (otherInstancePubKey?: string) => Promise<void>;
    sendEncryptedMessage: (message: string, encrypted: boolean, signed: boolean) => Promise<void>;
    closeConnection: () => void;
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
     */
    function addExchangeSymmetricKeyService(): void {
        const symmetricKeyTracker = createTrackingPromise<void>();
        const StoreSymmetricKeyFnErrorWrapper = createRethrowingAsyncErrorWrapper(
            symmetricKeyTracker.reject
        );

        websocketPromisifierAPI.addService(
            0,
            MESSAGE_TYPES.EXCHANGE_SYMMETRIC_KEY,
            StoreSymmetricKeyFnErrorWrapper(communicationAPI.storeSymmetricKey())
        );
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
     * @param {SHA256IdHash<Person>} thisPersonIdHash
     * @param {boolean} invited - true if I was invited and false if I invited someone
     * @returns {Promise<AuthenticatedContact | undefined>}
     */
    async function connectFirstTime(
        url: string,
        pairingInformation: PairingInformation,
        thisPersonIdHash: SHA256IdHash<Person>,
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
        let senderPubKey = pairingInformation.publicKeyRemote;

        if (invited) {
            const thisInstanceIdHash = getInstanceIdHash() as SHA256IdHash<Instance>;
            const thisInstanceKeyLink = await getAllValues(thisInstanceIdHash, true, 'Keys');
            const thisInstanceKeys = await getObjectWithType(thisInstanceKeyLink[0].toHash, 'Keys');

            authenticationResponse = await communicationAPI.firtsAuthentication(
                JSON.stringify(thisInstanceKeys)
            );

            // when the connection is successfully generated, the authentication service is being added
            websocketPromisifierAPI.addService(
                0,
                MESSAGE_TYPES.AUTHENTICATION_WITH_EXCHANGING_KEYS,
                authServiceFnErrorWrapper(
                    communicationAPI.authenticateInstanceWithExchangingPublicKeys()
                )
            );

            // when the authentication is successfully, the authentication service is being
            // removed and the exchange of the person keys service is being registered
        } else {
            websocketPromisifierAPI.addService(
                0,
                MESSAGE_TYPES.AUTHENTICATION_WITH_EXCHANGING_KEYS,
                authServiceFnErrorWrapper(
                    communicationAPI.authenticateInstanceWithExchangingPublicKeys()
                )
            );

            // TODO: first I need to know that the authentication is completed and inside
            //  pairing information I have memorised the correct public keys and I no longer
            //  have the connection tag (which is a random generated string)
            senderPubKey = communicationAPI.getPairingInformation().publicKeyRemote;
            authenticationResponse = await communicationAPI.firtsAuthentication();
        }

        if (authenticationResponse) {
            websocketPromisifierAPI.removeService(
                0,
                MESSAGE_TYPES.AUTHENTICATION_WITH_EXCHANGING_KEYS
            );

            return await exchangeSigningKeysService(thisPersonIdHash, senderPubKey);
        }

        return;
    }

    async function exchangeSigningKeysService(
        thisPersonIdHash: SHA256IdHash<Person>,
        senderPubKey: string
    ): Promise<AuthenticatedContact | undefined> {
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

        const thisPersonKeyLink = await getAllValues(thisPersonIdHash, true, 'Keys');
        const thisPersonKeys = await getObjectWithType(thisPersonKeyLink[0].toHash, 'Keys');
        const encryptedPersonKeyObject = encryptWithInstancePublicKey(
            toByteArray(senderPubKey),
            stringToUint8Array(JSON.stringify(thisPersonKeys))
        );

        const keysExchangeResponse = await communicationAPI.exchangePersonKeys(
            fromByteArray(encryptedPersonKeyObject),
            senderPubKey
        );

        // when the exchange of the person keys is successfully, the service is being removed
        if (keysExchangeResponse) {
            websocketPromisifierAPI.removeService(0, MESSAGE_TYPES.EXCHANGE_PERSON_KEYS);
            // ad the service for exchanging the symmetric key
            addExchangeSymmetricKeyService();

            return communicationAPI.getAuthenticatedContact();
        }

        return;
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

        const encryptedAuthenticationTag = encryptWithInstancePublicKey(
            toByteArray(pairingInformation.publicKeyRemote),
            toByteArray(pairingInformation.authenticationTag)
        );

        const authenticationResponse = await communicationAPI.nextAuthentication(
            authenticatedContact,
            fromByteArray(encryptedAuthenticationTag),
            pairingInformation.publicKeyRemote
        );

        // when the authentication is successfully, the authentication service is being removed
        if (authenticationResponse) {
            websocketPromisifierAPI.removeService(
                0,
                MESSAGE_TYPES.AUTHENTICATION_WITHOUT_EXCHANGING_KEYS
            );
            addExchangeSymmetricKeyService();
        }
    }

    /**
     * After the authentication is being done, the two instances need to exchange a symmetric
     * key which will be used in the future steps for encrypting and decrypting messages. The
     * encryption using instance public key is used only in the connection and authentication steps.
     * @param {string} otherInstancePubKey
     * @returns {Promise<void>}
     */
    async function exchangeSymmetricKey(otherInstancePubKey?: string): Promise<void> {
        const symmetricKey = randomBytes(secretbox.keyLength);
        const symmetricKeyExchanged = await communicationAPI.sendSymmetricKey(
            symmetricKey,
            otherInstancePubKey
        );

        if (symmetricKeyExchanged) {
            websocketPromisifierAPI.removeService(0, MESSAGE_TYPES.EXCHANGE_SYMMETRIC_KEY);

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

    return {
        getFirstPairingInformation,
        connectFirstTime,
        connectNextTime,
        exchangeSymmetricKey,
        sendEncryptedMessage,
        closeConnection
    };
}
