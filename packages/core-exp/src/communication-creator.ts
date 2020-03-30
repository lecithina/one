import {AuthenticatedContact, Instance, Keys, Person, SHA256IdHash} from '@OneCoreTypes';
import {fromByteArray, toByteArray} from 'base64-js';
import {sign} from 'tweetnacl';
import {createError} from './errors';
import {getInstanceIdHash} from './instance';
import {
    createSignature,
    decryptWithInstancePublicKey,
    decryptWithSymmetricKey,
    encryptWithInstancePublicKey,
    encryptWithSymmetricKey,
    getPublicInstanceEncryptionKeyAsBase64,
    stringToUint8Array,
    Uint8ArrayToString
} from './instance-crypto';
import {createMessageBus} from './message-bus';
import {getAllValues} from './reverse-map-query';
import {getObjectByIdHash, getObjectWithType, WriteStorageApi} from './storage';
import {storeUnversionedObject} from './storage-unversioned-objects';
import {createRandomString} from './system/crypto-helpers';
import {createWebsocketPromisifier, WebsocketPromisifierAPI} from './websocket-promisifier';
import * as StorageStreams from '../lib/system/storage-streams';

const MessageBus = createMessageBus('communication-creator');

/**
 * --- IMPORTANT ---
 * This values need to be different from the ones from chum-base.
 */
export const MESSAGE_TYPES = {
    // Authenticates two instances by exchanging their public keys.
    AUTHENTICATION_WITH_EXCHANGING_KEYS: 9,

    // Authenticates two instances when they already know each others public keys.
    AUTHENTICATION_WITHOUT_EXCHANGING_KEYS: 10,

    // Send the Person key object from one instance to the other.
    EXCHANGE_PERSON_KEYS: 11,

    // Send the symmetric key.
    EXCHANGE_SYMMETRIC_KEY: 12,

    // Send a message from one instance to the other one.
    SEND_MESSAGE: 13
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

/**
 * The exported interface for the communication API.
 * This interface is used inside communication manager to implement the connection and
 * authentication process, to add and remove the needed services at a specific time and to
 * exchange symmetric key, person keys object and encrypted and signed messages.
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
    firtsAuthentication: (thisInstanceKeyObject?: string) => Promise<unknown>;
    nextAuthentication: (authenticatedContact: AuthenticatedContact) => Promise<unknown>;
    exchangePersonKeys: () => Promise<unknown>;
    sendSymmetricKey: (
        symmetricKeyObject: Uint8Array,
        otherInstancePubKey?: string
    ) => Promise<unknown>;
    sendMessage: (message: string, encrypted: boolean, signed: boolean) => Promise<unknown>;
    closeConnection: () => void;
    getAuthenticatedContact: () => AuthenticatedContact;
    getPairingInformation: () => PairingInformation;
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

    let authenticatedContact: AuthenticatedContact;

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
        authenticatedContact.instanceIdHash = partnerInstanceIdHash;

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

    /**
     * This function is called when the service AUTHENTICATION_WITH_EXCHANGING_KEYS is being found.
     * The function takes an encrypted authentication tag, the partners public key and instance
     * id hash. Decrypts the authentication tag and compares it to the authentication tag from
     * the generated paired information. If the two authentications tags are equal, then the
     * instance public key is being memorised and the authentication tag is being encrypted in
     * order to be sent to partner for him to authenticate my instance. In this case I have
     * authenticated partner's instance.
     * @returns {FirstAuthenticateFn}
     */
    function authenticateInstanceWithExchangingPublicKeys(): FirstAuthenticateFn {
        return async function FirstAuthenticateFn(
            encryptedAuthenticationTagString: string,
            otherInstanceKeysObject?: string
        ) {
            let otherInstanceKeys;

            if (otherInstanceKeysObject) {
                otherInstanceKeys = JSON.parse(otherInstanceKeysObject) as Keys;
                authenticatedContact.instanceIdHash = otherInstanceKeys.owner as SHA256IdHash<
                    Instance
                >;
                pairingInformationObject.publicKeyRemote = otherInstanceKeys.publicKey;
            }

            const encryptedAuthenticationTag = toByteArray(encryptedAuthenticationTagString);
            const authenticationTag = toByteArray(pairingInformationObject.authenticationTag);
            const otherInstancePublicKeyAsUint8Array = toByteArray(
                pairingInformationObject.publicKeyRemote
            );
            // decrypt the authentication tag
            const decryptedMessage = decryptWithInstancePublicKey(
                otherInstancePublicKeyAsUint8Array,
                encryptedAuthenticationTag
            );

            // compare the decrypted authentication tag with the already known authentication tag
            if (decryptedMessage.toString() === authenticationTag.toString()) {
                MessageBus.send('log', 'Other instance pub key stored.');

                if (otherInstanceKeys) {
                    await minimalWritestorageApiObj.storeUnversionedObject({
                        type: 'Keys',
                        ...otherInstanceKeys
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

    /**
     * This function is called when the service AUTHENTICATION_WITHOUT_EXCHANGING_KEYS is being
     * found. The function takes an encrypted authentication tag and the partners public key.
     * Decrypts the authentication tag, then the authentication tag is being encrypted in
     * order to be sent to partner for him to authenticate my instance. In this case I have
     * authenticated partner's instance.
     * @returns {NextAuthenticateFn}
     */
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

    /**
     * This function is called when the service EXCHANGE_PERSON_KEYS is being found.
     * Beside the encrypted person keys object, the other instance public key is needed for
     * decrypting the received object. After the object is being decrypted, it is stored for
     * future use: the next messages that the instances will exchange will be signed and using
     * the stored person keys object the signature can be verified and ensure that the message
     * comes from the correct person.
     * @returns {StoreOtherPersonKeysFn}
     */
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

            authenticatedContact.personIdHash = otherPersonKeys.owner as SHA256IdHash<Person>;

            await minimalWritestorageApiObj.storeUnversionedObject({
                type: 'AuthenticatedContact',
                ...authenticatedContact
            });

            MessageBus.send('log', 'Other person pub keys stored.');
        };
    }

    /**
     * This function is called when the service EXCHANGE_SYMMETRIC_KEY is being found.
     * The symmetric key is used for encrypting and decrypting messages after the authentication
     * step is finished. The symmetric key is being keep in memory, and used in the encryption
     * and decryption of messages.
     * @returns {StoreSymmetricKeyFn}
     */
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

    /**
     * This function is called when the service SEND_MESSAGE is being found.
     * The encrypted parameter specifies if the received message was encrypted or not and the
     * signed parameter tells if the message was signed or not (by default we consider that teh
     * message was not encrypted nor signed).
     * @returns {ReceivedEncryptedMessageFn}
     */
    function receivedEncryptedMessage(): ReceivedEncryptedMessageFn {
        return async function ReceivedEncryptedMessageFn(
            encrypted = false,
            signed = false,
            encryptedMessage: string
        ) {
            const partnerPersonKeyLink = await getAllValues(
                authenticatedContact.personIdHash,
                true,
                'Keys'
            );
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
     * @param {string} thisInstanceKeyObject
     * @returns {Promise<void>}
     */
    async function firtsAuthentication(thisInstanceKeyObject?: string): Promise<unknown> {
        MessageBus.send('log', 'first authentication function');

        let encryptedAuthenticationTag;

        if (thisInstanceKeyObject) {
            encryptedAuthenticationTag = encryptWithInstancePublicKey(
                toByteArray(pairingInformationObject.publicKeyRemote),
                toByteArray(pairingInformationObject.authenticationTag)
            );
        }

        return await webSocketObject.send(
            MESSAGE_TYPES.AUTHENTICATION_WITH_EXCHANGING_KEYS,
            encryptedAuthenticationTag,
            thisInstanceKeyObject
        );
    }

    /**
     * Sends the authentication message when the instance public keys are already known by the
     * both parties.
     * @param {AuthenticatedContact} availableAuthenticatedContact
     * @returns {Promise<void>}
     */
    async function nextAuthentication(
        availableAuthenticatedContact: AuthenticatedContact
    ): Promise<unknown> {
        const senderPublicKey = pairingInformationObject.publicKeyRemote;
        const encryptedAuthenticationTag = encryptWithInstancePublicKey(
            toByteArray(pairingInformationObject.publicKeyRemote),
            toByteArray(pairingInformationObject.authenticationTag)
        );

        authenticatedContact = availableAuthenticatedContact;
        return await webSocketObject.send(
            MESSAGE_TYPES.AUTHENTICATION_WITHOUT_EXCHANGING_KEYS,
            encryptedAuthenticationTag,
            senderPublicKey
        );
    }

    /**
     * Send the current Person Keys object to the other instance.
     * @returns {Promise<unknown>}
     */
    async function exchangePersonKeys(): Promise<unknown> {
        const senderPublicKey = pairingInformationObject.publicKeyRemote;
        const thisInsanceIdHash = getInstanceIdHash() as SHA256IdHash<Instance>;
        const thisInstance = await getObjectByIdHash(thisInsanceIdHash);
        const thisPersonIdHash = thisInstance.obj.owner;

        const thisPersonKeyLink = await getAllValues(thisPersonIdHash, true, 'Keys');
        const thisPersonKeys = await getObjectWithType(thisPersonKeyLink[0].toHash, 'Keys');
        const encryptedPersonKeyObject = encryptWithInstancePublicKey(
            toByteArray(senderPublicKey),
            stringToUint8Array(JSON.stringify(thisPersonKeys))
        );
        return await webSocketObject.send(
            MESSAGE_TYPES.EXCHANGE_PERSON_KEYS,
            encryptedPersonKeyObject,
            senderPublicKey
        );
    }

    /**
     * Memorise the received symmetric key and sends it to the other instance. The symmetric key
     * will be used for encrypting and decrypting message from this point forward.
     * @param {Uint8Array} symmetricKeyObject
     * @param {string} otherInstancePubKey
     * @returns {Promise<unknown>}
     */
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

    /**
     * Receives a message and based on the values from encrypted and signed parameters the
     * message can be encrypted using the symmetric key and/or signed using person signing key.
     * By default de values for encrypted and signed parameters is false, so the user has to
     * explicitly specify if he want to encrypt or sign a message.
     * @param {string} message
     * @param {boolean} encrypted
     * @param {boolean} signed
     * @returns {Promise<unknown>}
     */
    async function sendMessage(
        message: string,
        encrypted: boolean,
        signed: boolean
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
            messageAsUint8Array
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

    /**
     * @returns {Promise<UnversionedObjectResult<AuthenticatedContact> | undefined>}
     */
    function getAuthenticatedContact(): AuthenticatedContact {
        return authenticatedContact;
    }

    /**
     *
     * @returns {PairingInformation}
     */
    function getPairingInformation(): PairingInformation {
        return pairingInformationObject;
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
        closeConnection,
        getAuthenticatedContact,
        getPairingInformation
    };
}
