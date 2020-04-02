import {AuthenticatedContact, Instance, Keys, Person, SHA256IdHash} from '@OneCoreTypes';
import {fromByteArray, toByteArray} from 'base64-js';
import {randomBytes, secretbox, sign} from 'tweetnacl';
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
import {FileCreationStatus, getObjectByIdHash, getObjectWithType, WriteStorageApi} from './storage';
import {storeUnversionedObject} from './storage-unversioned-objects';
import {scrypt, deriveBinaryKey} from './system/crypto-scrypt';
import {createRandomString} from './system/crypto-helpers';
import {readUTF8TextFile, writeUTF8TextFile} from './system/storage-base';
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
    SEND_MESSAGE: 13,

    // Encrypt with PSK and send the email with the kdfNonce. Decrypt it and generate the PSK
    // using the received kdfNonce. Verify the decrypted email with the current one.
    VERIFY_PRE_SHARED_KEYS: 14,

    // sending the person key for other instance to memorise them
    SHARE_PERSON_KEY_PAIR: 15
};

// Type of the function called for AUTHENTICATION_WITH_EXCHANGING_KEYS messages.
export type FirstAuthenticateFn = (
    encryptedAuthenticationTagString: string,
    otherInstanceKeysObject: string
) => Promise<string>;

// Type of the function called for AUTHENTICATION_WITHOUT_EXCHANGING_KEYS messages.
export type NextAuthenticateFn = (encryptedAuthenticationTag: string) => string;

// Type of the function called for EXCHANGE_PERSON_KEYS messages.
export type StoreOtherPersonKeysFn = (encryptedPersonKeyObject: string) => Promise<string>;

// Type of the function called for EXCHANGE_SYMMETRIC_KEY messages.
export type StoreSymmetricKeyFn = (encryptedSymmetricKey: string) => string;

// Type of the function called for SEND_MESSAGE messages.
export type ReceivedEncryptedMessageFn = (
    encrypted: boolean,
    signed: boolean,
    encryptedMessage: string
) => Promise<unknown>;

// Type of the function called for VERIFY_PRE_SHARED_KEYS messages.
export type StorePSKFn = (saltString: string, encryptedEmail: string) => Promise<string>;

export type StorePersonKeyPairsFn = (
    encryptedPubKeys: string,
    encryptedPrivateKey: string,
    encryptedPrivateSignKey: string
) => Promise<void>;

// The information needed to establish a connection.
export interface PairingInformation {
    authenticationTag: string;
    publicKeyLocal: string;
    publicKeyRemote: string;
    takeOver: boolean;
}

/**
 * The exported interface for the communication API.
 * This interface is used inside communication manager to implement the connection and
 * authentication process, to add and remove the needed services at a specific time and to
 * exchange symmetric key, person keys object and encrypted and signed messages.
 */
export interface CommunicationAPI {
    generateFirstPairingInformation: (takeOver: boolean) => Promise<PairingInformation>;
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
    storePSK: () => StorePSKFn;
    firtsAuthentication: () => Promise<unknown>;
    nextAuthentication: (authenticatedContact: AuthenticatedContact) => Promise<unknown>;
    exchangePersonKeys: () => Promise<unknown>;
    sendSymmetricKey: () => Promise<unknown>;
    sendMessage: (message: string, encrypted: boolean, signed: boolean) => Promise<unknown>;
    closeConnection: () => void;
    getAuthenticatedContact: () => AuthenticatedContact;
    getPairingInformation: () => PairingInformation;
    otherInstanceKeysStored: Promise<unknown>;
    symmetricKeyExchanged: Promise<unknown>;
    personKeyPairsOverwritten: Promise<unknown>;
    sendPSKToOtherInstance: () => Promise<unknown>;
    setPassword: (password: string) => void;
    sendPersonKeyPairs: () => Promise<unknown>;
    storePersonKeyPairs: () => StorePersonKeyPairsFn;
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

    let authenticatedContact: AuthenticatedContact = {
        type: 'AuthenticatedContact',
        instanceIdHash: '' as SHA256IdHash<Instance>,
        personIdHash: '' as SHA256IdHash<Person>
    };

    // eslint-disable-next-line func-style
    let otherInstanceKeysResolveFn = (): void => {
        // function used for resolving promise when the other instance keys are stored
    };

    const otherInstanceKeysStored = new Promise(resolve => {
        otherInstanceKeysResolveFn = resolve;
    });

    // eslint-disable-next-line func-style
    let symmetricKeyExchangedResolveFn = (): void => {
        // function used for resolving promise when the other instance keys are stored
    };

    const symmetricKeyExchanged = new Promise(resolve => {
        symmetricKeyExchangedResolveFn = resolve;
    });

    // eslint-disable-next-line func-style
    let personKeyPairsOverwrittenResolveFn = (): void => {
        // function used for resolving promise when the other instance keys are stored
    };

    const personKeyPairsOverwritten = new Promise(resolve => {
        personKeyPairsOverwrittenResolveFn = resolve;
    });

    let preSharedKey: Uint8Array;
    let password: Uint8Array;

    /**
     * Generates the pairing information for the first connection, when the instances don't know any
     * information about each other.
     * @param {boolean} takeOver
     * @returns {Promise<PairingInformation>}
     */
    async function generateFirstPairingInformation(takeOver: boolean): Promise<PairingInformation> {
        const pairingInformation = {
            authenticationTag: await createRandomString(),
            publicKeyRemote: await createRandomString(),
            publicKeyLocal: getPublicInstanceEncryptionKeyAsBase64(),
            takeOver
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
            publicKeyLocal: getPublicInstanceEncryptionKeyAsBase64(),
            takeOver: false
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
            otherInstanceKeysObject: string
        ) {
            const otherInstanceKeys = JSON.parse(otherInstanceKeysObject) as Keys;
            authenticatedContact.instanceIdHash = otherInstanceKeys.owner as SHA256IdHash<Instance>;
            pairingInformationObject.publicKeyRemote = otherInstanceKeys.publicKey;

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
                    await minimalWritestorageApiObj.storeUnversionedObject(otherInstanceKeys);

                    otherInstanceKeysResolveFn();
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
        return function NextAuthenticateFn(encryptedAuthenticationTagString: string) {
            const encryptedAuthenticationTag = toByteArray(encryptedAuthenticationTagString);
            const otherInstancePublicKeyAsUint8Array = toByteArray(
                pairingInformationObject.publicKeyRemote
            );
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
            encryptedPersonKeyObject: string
        ): Promise<string> {
            const encryptedPersonKeyObjectAsUint8Array = toByteArray(encryptedPersonKeyObject);
            const otherInstancePublicKeyAsUint8Array = toByteArray(
                pairingInformationObject.publicKeyRemote
            );
            // decrypt the keys object
            const decryptedMessageAsUint8Array = decryptWithInstancePublicKey(
                otherInstancePublicKeyAsUint8Array,
                encryptedPersonKeyObjectAsUint8Array
            );
            const decryptedMessage = Uint8ArrayToString(decryptedMessageAsUint8Array);
            const otherPersonKeys = JSON.parse(decryptedMessage) as Keys;

            await minimalWritestorageApiObj.storeUnversionedObject(otherPersonKeys);

            authenticatedContact.personIdHash = otherPersonKeys.owner as SHA256IdHash<Person>;

            await minimalWritestorageApiObj.storeUnversionedObject(authenticatedContact);

            MessageBus.send('log', 'Other person keys stored.');

            return decryptedMessage;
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
        return function StoreSymmetricKeyFn(encryptedSymmetricKey: string) {
            const encryptedSymmetricKeyAsUint8Array = toByteArray(encryptedSymmetricKey);
            const otherInstancePublicKeyAsUint8Array = toByteArray(
                pairingInformationObject.publicKeyRemote
            );

            const symmetricKeyObject = decryptWithInstancePublicKey(
                otherInstancePublicKeyAsUint8Array,
                encryptedSymmetricKeyAsUint8Array
            );

            if (symmetricKey === undefined) {
                symmetricKey = symmetricKeyObject;
            }

            symmetricKeyExchangedResolveFn();

            MessageBus.send('log', 'Symmetric key stored');

            return fromByteArray(symmetricKey);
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

            if (signed && partnerSignKey) {
                const unsiggnedEncryptedMessageAsUint8Array = sign.open(
                    encryptedMessageAsUint8Array,
                    toByteArray(partnerSignKey)
                );

                if (unsiggnedEncryptedMessageAsUint8Array) {
                    encryptedMessageAsUint8Array = unsiggnedEncryptedMessageAsUint8Array;
                }
            }

            if (encrypted) {
                encryptedMessageAsUint8Array = decryptWithSymmetricKey(
                    symmetricKey,
                    encryptedMessageAsUint8Array
                );
            }

            MessageBus.send(
                'log',
                'Received message:',
                encryptedMessageAsUint8Array
                    ? Uint8ArrayToString(encryptedMessageAsUint8Array)
                    : undefined
            );

            return encryptedMessageAsUint8Array
                ? Uint8ArrayToString(encryptedMessageAsUint8Array)
                : undefined;
        };
    }

    function storePSK(): StorePSKFn {
        return async function StorePSKFn(saltString: string, encryptedEmailString: string) {
            const salt = stringToUint8Array(saltString);
            const encryptedEmail = toByteArray(encryptedEmailString);

            preSharedKey = await keyDerivationFunction(salt);

            const decryptedEmail = decryptWithSymmetricKey(preSharedKey, encryptedEmail);
            const thisInsanceIdHash = getInstanceIdHash();

            if (!thisInsanceIdHash) {
                throw createError('STORE-PSK-INSTANCE-ERROR');
            }

            const thisInstance = await getObjectByIdHash(thisInsanceIdHash);
            const thisPersonIdHash = thisInstance.obj.owner;
            const thisPerson = await getObjectByIdHash(thisPersonIdHash);

            if (fromByteArray(decryptedEmail) === thisPerson.obj.email) {
                return fromByteArray(encryptWithSymmetricKey(preSharedKey, thisPerson.obj.email));
            } else {
                throw createError('STORE-PSK');
            }
        };
    }

    /**
     * Duplicated function in instance-creator.
     * We need this function in order to overwrite person secret keys and we can not export it,
     * because that will introduce into the system serious security problems.
     * @param {string} secret
     * @param {Uint8Array} key
     * @param {string} filename
     * @returns {Promise<FileCreationStatus>}
     */
    async function writePrivateKey(
        secret: string,
        key: Uint8Array,
        filename: string
    ): Promise<FileCreationStatus> {
        const nonce = randomBytes(secretbox.nonceLength);
        const derivedKey = await deriveBinaryKey(secret, nonce, secretbox.keyLength);
        const encrypted = secretbox(key, nonce, derivedKey);
        const encryptedKey = new Uint8Array(secretbox.nonceLength + encrypted.byteLength);
        encryptedKey.set(nonce, 0);
        encryptedKey.set(encrypted, nonce.byteLength);
        return await writeUTF8TextFile(fromByteArray(encryptedKey), filename, 'private');
    }

    function storePersonKeyPairs(): StorePersonKeyPairsFn {
        return async function StorePersonKeyPairsFn(personKeyPairsString: string) {
            MessageBus.send('log', 'Overwriting person key pairs.');

            const personKeyPairs = JSON.parse(personKeyPairsString);
            const encryptedPubKeysAsUint8Array = toByteArray(personKeyPairs.pubKeys);
            const encryptedPrivateKeyAsUint8Array = toByteArray(personKeyPairs.privateKey);
            const encryptedPrivateSignKeyAsUint8Array = toByteArray(personKeyPairs.privateSignKey);

            const decryptedPubKeys = decryptWithSymmetricKey(
                symmetricKey,
                encryptedPubKeysAsUint8Array
            );
            const privateKey = decryptWithSymmetricKey(
                symmetricKey,
                encryptedPrivateKeyAsUint8Array
            );
            const privateSignKey = decryptWithSymmetricKey(
                symmetricKey,
                encryptedPrivateSignKeyAsUint8Array
            );

            const pubKeys = JSON.parse(Uint8ArrayToString(decryptedPubKeys)) as Keys;

            const personKeys = await minimalWritestorageApiObj.storeUnversionedObject(pubKeys);

            const secret = fromByteArray(password);

            await Promise.all([
                writePrivateKey(secret, privateKey, `${personKeys.hash}.owner.encrypt`),
                writePrivateKey(secret, privateSignKey, `${personKeys.hash}.owner.sign`)
            ]);

            personKeyPairsOverwrittenResolveFn();

            MessageBus.send('log', 'Instance has been taken over.');
        };
    }

    /**
     * Sends the authentication message for exchanging instances public keys.
     * @returns {Promise<void>}
     */
    async function firtsAuthentication(): Promise<unknown> {
        const thisInstanceIdHash = getInstanceIdHash();

        if (!thisInstanceIdHash) {
            throw createError('CONNECT-FIRST-TIME');
        }

        const thisInstanceKeyLink = await getAllValues(thisInstanceIdHash, true, 'Keys');
        const thisInstanceKeys = await getObjectWithType(thisInstanceKeyLink[0].toHash, 'Keys');

        const encryptedAuthenticationTag = encryptWithInstancePublicKey(
            toByteArray(pairingInformationObject.publicKeyRemote),
            toByteArray(pairingInformationObject.authenticationTag)
        );

        return await webSocketObject.send(
            MESSAGE_TYPES.AUTHENTICATION_WITH_EXCHANGING_KEYS,
            fromByteArray(encryptedAuthenticationTag),
            JSON.stringify(thisInstanceKeys)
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
        const encryptedAuthenticationTag = encryptWithInstancePublicKey(
            toByteArray(pairingInformationObject.publicKeyRemote),
            toByteArray(pairingInformationObject.authenticationTag)
        );

        authenticatedContact = availableAuthenticatedContact;
        return await webSocketObject.send(
            MESSAGE_TYPES.AUTHENTICATION_WITHOUT_EXCHANGING_KEYS,
            fromByteArray(encryptedAuthenticationTag)
        );
    }

    /**
     * Send the current Person Keys object to the other instance.
     * @returns {Promise<unknown>}
     */
    async function exchangePersonKeys(): Promise<unknown> {
        const thisInsanceIdHash = getInstanceIdHash();

        if (!thisInsanceIdHash) {
            throw createError('EXCHANGE-PERSON-KEYS');
        }

        const thisInstance = await getObjectByIdHash(thisInsanceIdHash);
        const thisPersonIdHash = thisInstance.obj.owner;

        const thisPersonKeyLink = await getAllValues(thisPersonIdHash, true, 'Keys');
        const thisPersonKeys = await getObjectWithType(thisPersonKeyLink[0].toHash, 'Keys');
        const encryptedPersonKeyObject = fromByteArray(
            encryptWithInstancePublicKey(
                toByteArray(pairingInformationObject.publicKeyRemote),
                stringToUint8Array(JSON.stringify(thisPersonKeys))
            )
        );
        return await webSocketObject.send(
            MESSAGE_TYPES.EXCHANGE_PERSON_KEYS,
            encryptedPersonKeyObject
        );
    }

    /**
     * Memorise the received symmetric key and sends it to the other instance. The symmetric key
     * will be used for encrypting and decrypting message from this point forward.
     * @returns {Promise<unknown>}
     */
    async function sendSymmetricKey(): Promise<unknown> {
        MessageBus.send('log', 'Generating and sending symmetric key.');
        symmetricKey = randomBytes(secretbox.keyLength);

        const encryptedSymmetricKey = fromByteArray(
            encryptWithInstancePublicKey(
                toByteArray(pairingInformationObject.publicKeyRemote),
                symmetricKey
            )
        );

        return await webSocketObject.send(
            MESSAGE_TYPES.EXCHANGE_SYMMETRIC_KEY,
            encryptedSymmetricKey,
            pairingInformationObject.publicKeyRemote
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
        messageAsUint8Array = stringToUint8Array(message);

        if (encrypted && symmetricKey) {
            messageAsUint8Array = encryptWithSymmetricKey(symmetricKey, message);
        }

        if (signed) {
            messageAsUint8Array = createSignature(messageAsUint8Array);
        }

        return await webSocketObject.send(
            MESSAGE_TYPES.SEND_MESSAGE,
            encrypted,
            signed,
            fromByteArray(messageAsUint8Array)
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

    async function keyDerivationFunction(salt: Uint8Array): Promise<Uint8Array> {
        return await scrypt(password, salt);
    }

    /**
     * @returns {Promise<unknown>}
     */
    async function sendPSKToOtherInstance(): Promise<unknown> {
        const generatedSaltString = await createRandomString();
        const generatedSalt = stringToUint8Array(generatedSaltString);

        preSharedKey = await keyDerivationFunction(generatedSalt);

        const thisInsanceIdHash = getInstanceIdHash();

        if (!thisInsanceIdHash) {
            throw createError('STORE-PSK-TO-OTHER-INSTANCE');
        }

        const thisInstance = await getObjectByIdHash(thisInsanceIdHash);
        const thisPersonIdHash = thisInstance.obj.owner;
        const thisPerson = await getObjectByIdHash(thisPersonIdHash);

        const encryptedEmail = encryptWithSymmetricKey(preSharedKey, thisPerson.obj.email);

        return await webSocketObject.send(
            MESSAGE_TYPES.VERIFY_PRE_SHARED_KEYS,
            generatedSaltString,
            fromByteArray(encryptedEmail)
        );
    }

    function setPassword(passwordString: string): void {
        password = toByteArray(passwordString);
    }

    /**
     * Duplicated function in instance-crypto.
     * We need this function in order to access person secret keys and we can not export it,
     * because that will introduce into the system serious security problems.
     * @param {string} secret
     * @param {string} filename
     * @returns {Promise<Uint8Array | null>}
     */
    async function decryptSecretKey(secret: string, filename: string): Promise<Uint8Array | null> {
        const encryptedBase64Key = await readUTF8TextFile(filename, 'private');
        const nonceAndencryptedKey = toByteArray(encryptedBase64Key);

        const nonce = nonceAndencryptedKey.slice(0, secretbox.nonceLength);
        const encryptedSecretKey = nonceAndencryptedKey.slice(secretbox.nonceLength);
        const derivedKey = await deriveBinaryKey(secret, nonce, secretbox.keyLength);

        return secretbox.open(encryptedSecretKey, nonce, derivedKey);
    }

    async function sendPersonKeyPairs(): Promise<unknown> {
        MessageBus.send(
            'log',
            'Sending person key pairs for overwriteing them in the other instance.'
        );

        const thisInsanceIdHash = getInstanceIdHash();

        if (!thisInsanceIdHash) {
            throw createError('SEND-PERSON-KEY-PAIRS');
        }

        const thisInstance = await getObjectByIdHash(thisInsanceIdHash);
        const thisPersonIdHash = thisInstance.obj.owner;

        const personKeyLink = await getAllValues(thisPersonIdHash, true, 'Keys');
        const pubKeys = await getObjectWithType(personKeyLink[0].toHash, 'Keys');

        const encryptedPubKeys = encryptWithSymmetricKey(symmetricKey, pubKeys);

        const secret = fromByteArray(password);
        const [secretEncryptionKey, secretSignKey] = await Promise.all([
            decryptSecretKey(
                secret,
                `${personKeyLink[personKeyLink.length - 1].toHash}.owner.encrypt`
            ),
            decryptSecretKey(secret, `${personKeyLink[personKeyLink.length - 1].toHash}.owner.sign`)
        ]);

        if (secretEncryptionKey === null || secretSignKey === null) {
            throw createError('INVALID-PRIVATE-KEY');
        }

        const encryptedPrivateKey = encryptWithSymmetricKey(
            symmetricKey,
            Uint8ArrayToString(secretEncryptionKey)
        );
        const encryptedPrivateSignKey = encryptWithSymmetricKey(
            symmetricKey,
            Uint8ArrayToString(secretSignKey)
        );

        const personKeyPairs = {
            pubKeys: fromByteArray(encryptedPubKeys),
            privateKey: fromByteArray(encryptedPrivateKey),
            privateSignKey: fromByteArray(encryptedPrivateSignKey)
        };

        return await webSocketObject.send(
            MESSAGE_TYPES.SHARE_PERSON_KEY_PAIR,
            JSON.stringify(personKeyPairs)
        );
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
        storePSK,
        firtsAuthentication,
        nextAuthentication,
        exchangePersonKeys,
        sendSymmetricKey,
        sendMessage,
        closeConnection,
        getAuthenticatedContact,
        getPairingInformation,
        otherInstanceKeysStored,
        symmetricKeyExchanged,
        sendPSKToOtherInstance,
        setPassword,
        sendPersonKeyPairs,
        storePersonKeyPairs,
        personKeyPairsOverwritten
    };
}
