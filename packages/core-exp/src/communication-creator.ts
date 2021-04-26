/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2020
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @module
 */

import {fromByteArray, toByteArray} from 'base64-js';
import {randomBytes, secretbox, sign} from 'tweetnacl';

import {createError} from './errors';
import {getInstanceIdHash} from './instance';
import {
    createCryptoAPI,
    decryptSecretKey,
    decryptWithSymmetricKey,
    encryptWithSymmetricKey,
    reloadPersonKeys,
    stringToUint8Array,
    Uint8ArrayToString
} from './instance-crypto';
import {createMessageBus} from './message-bus';
import type {Instance, Keys, Person} from './recipes';
import {getAllValues} from './reverse-map-query';
import type {FileCreationStatus, WriteStorageApi} from './storage';
import {getObject, getObjectByIdHash, getObjectWithType} from './storage';
import {storeUnversionedObject} from './storage-unversioned-objects';
import {createRandomString} from './system/crypto-helpers';
import {deriveBinaryKey, scrypt} from './system/crypto-scrypt';
import {writeUTF8TextFile} from './system/storage-base';
import {createFileWriteStream} from './system/storage-streams';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks';
import type {WebsocketPromisifierAPI} from './websocket-promisifier';
import {createWebsocketPromisifier} from './websocket-promisifier';

const MessageBus = createMessageBus('communication-creator');

/*
 * --- IMPORTANT ---
 * These values need to be different from the ones from chum-base.
 */
export const MESSAGE_TYPES = {
    // Authenticates two instances by exchanging their public keys.
    AUTHENTICATION_WITH_EXCHANGING_KEYS: 9,

    // Authenticates two instances when they already know each others public keys.
    AUTHENTICATION_WITHOUT_EXCHANGING_KEYS: 10,

    // Send the Person key object from one instance to the other.
    VERIFY_PERSON_KEYS: 11,

    // Verify if the other person has the keys which I received in STORE_PERSON_KEYS step.
    STORE_PERSON_KEYS: 12,

    // Send the symmetric key.
    EXCHANGE_SYMMETRIC_KEY: 13,

    // Send a message from one instance to the other one.
    SEND_MESSAGE: 14,

    // Encrypt with PSK and send the email with the kdfNonce. Decrypt it and generate the PSK
    // using the received kdfNonce. Verify the decrypted email with the current one.
    VERIFY_PRE_SHARED_KEYS: 15,

    // sending the person key for other instance to memorise them
    SHARE_PERSON_KEY_PAIR: 16,

    // authenticate two instance using kdf key encryption and generated authentication tag
    AUTHENTICATE_VIA_KEY_DERIVATION: 17,

    EXCHANGE_INSTANCE_KEYS: 18
};

// The information needed to establish a connection.
export interface PairingInformation {
    authenticationTag: string;
    publicKeyLocal: string;
    publicKeyRemote: string;
    takeOver: boolean;
}

export interface AuthenticatedContact {
    instanceKeysHash: SHA256Hash<Keys>;
    personIdHash: SHA256IdHash<Person>;
    invited: boolean;
}

/*
 * The exported interface for the communication API.
 * This interface is used inside communication manager to implement the connection and
 * authentication process, to add and remove the needed services at a specific time and to
 * exchange symmetric key, person keys object and encrypted and signed messages.
 */
export interface CommunicationAPI {
    generateFirstPairingInformation: (takeOver: boolean) => Promise<PairingInformation>;
    generateNextPairingInformation: (
        partnerInstanceKeysHash: SHA256Hash<Keys>
    ) => Promise<PairingInformation>;
    connect: (
        url: string,
        pairingInformation: PairingInformation
    ) => Promise<WebsocketPromisifierAPI>;
    authenticateInstanceWithExchangingPublicKeys: (
        encryptedAuthenticationTagString: string,
        otherInstanceKeysObject: string,
        invited: boolean
    ) => Promise<string>;
    authenticateInstanceWithoutExchangingPublicKeys: (encryptedAuthenticationTag: string) => string;
    verifyOtherPersonKeys: (encryptedPersonKeyObject: string) => Promise<string>;
    storeOtherPersonKeys: (encryptedPersonKeyObject: string) => Promise<string>;
    storeSymmetricKey: (encryptedSymmetricKey: string) => string;
    receivedEncryptedMessage: (
        encrypted: boolean,
        signed: boolean,
        encryptedMessage: string
    ) => Promise<void>;
    firtsAuthentication: (invited: boolean) => Promise<unknown>;
    nextAuthentication: (authenticatedContact: AuthenticatedContact) => Promise<unknown>;
    sendThisInstancePersonKeys: () => Promise<unknown>;
    sendSymmetricKey: () => Promise<unknown>;
    sendMessage: (message: string, encrypted: boolean, signed: boolean) => Promise<unknown>;
    closeConnection: () => void;
    getAuthenticatedContact: () => AuthenticatedContact;
    getPairingInformation: () => PairingInformation;
    otherInstanceKeysStored: Promise<unknown>;
    otherInstancePersonKeysStored: Promise<unknown>;
    symmetricKeyExchanged: Promise<unknown>;
    personKeyPairsOverwritten: Promise<unknown>;
    setPassword: (password: string) => void;
    sendPersonKeyPairs: () => Promise<unknown>;
    storePersonKeyPairs: (
        encryptedPubKeys: string,
        encryptedPrivateKey: string,
        encryptedPrivateSignKey: string
    ) => Promise<void>;
    consumeMessage: () => Promise<string | undefined>;
    // connect using KDF
    generateSalt: () => Promise<Uint8Array>;
    keyDerivationFunction: (salt: Uint8Array) => Promise<Uint8Array>;
    authenticateInstanceWithKDF: (encryptedAuthenticationTagString: string) => void;
    sendEncryptedAuthenticationTag: () => Promise<unknown>;
    authenticateWithKDF: Promise<unknown>;
    sendInstanceKeys: (
        invited: boolean,
        thisInstanceIdHash: SHA256IdHash<Instance>
    ) => Promise<unknown>;
    storeOtherInstanceKeys: (otherInstanceKeysObject: string, invited: boolean) => Promise<void>;
    storePersonKeysForInstanceOwner: (personKeyPairsString: string) => Promise<void>;
    sendPersonKeyPairsForInstanceOwner: (
        thisInstanceIdHash: SHA256IdHash<Instance>
    ) => Promise<unknown>;
    createInstanceCrypto: (thisInstanceIdHash: SHA256IdHash<Instance>) => void;
}

/**
 * Generates a communication API object which will have the connection and authentication
 * functions integrated.
 * @static
 * @param {SHA256IdHash<Instance>} [instanceIdHash]
 * @returns {CommunicationAPI}
 */
export function communicationCreator(instanceIdHash?: SHA256IdHash<Instance>): CommunicationAPI {
    const pairingInformations = new Map<
        PairingInformation['publicKeyRemote'],
        {pairingInformation: PairingInformation; creationTimestamp: number}
    >();

    const isValidFor = 60000; // 1 minute

    let websocketPromisifierAPI: WebsocketPromisifierAPI;
    let pairingInformationObject: PairingInformation;

    const minimalWritestorageApiObj = {
        createFileWriteStream,
        storeUnversionedObject
    } as WriteStorageApi;

    let symmetricKey: Uint8Array;

    let authenticatedContact: AuthenticatedContact = {
        instanceKeysHash: '' as SHA256Hash<Keys>,
        personIdHash: '' as SHA256IdHash<Person>,
        invited: true
    };

    // eslint-disable-next-line func-style
    let otherInstanceKeysResolveFn = (): void => {
        // function used for resolving promise when the other instance keys are stored
    };
    const otherInstanceKeysStored = new Promise<void>(resolve => {
        otherInstanceKeysResolveFn = resolve;
    });

    // eslint-disable-next-line func-style
    let otherInstancePersonKeysResolveFn = (): void => {
        // function used for resolving promise when the other instance person keys are stored
    };
    const otherInstancePersonKeysStored = new Promise<void>(resolve => {
        otherInstancePersonKeysResolveFn = resolve;
    });

    // eslint-disable-next-line func-style
    let symmetricKeyExchangedResolveFn = (): void => {
        // function used for resolving promise when the symmetric key exchange is done
    };
    const symmetricKeyExchanged = new Promise<void>(resolve => {
        symmetricKeyExchangedResolveFn = resolve;
    });

    // eslint-disable-next-line func-style
    let personKeyPairsOverwrittenResolveFn = (): void => {
        // function used for resolving promise when the person keys were overwritten (take over)
    };
    const personKeyPairsOverwritten = new Promise<void>(resolve => {
        personKeyPairsOverwrittenResolveFn = resolve;
    });

    // eslint-disable-next-line func-style
    let receivedMessageResolveFn = (): void => {
        // function used for resolving promise when the person keys were overwritten (take over)
    };
    let receivedMessagePromise = new Promise<void>(resolve => {
        receivedMessageResolveFn = resolve;
    });
    const receivedMessagesList: string[] = [];

    let generatedKDF: Uint8Array;
    let password: Uint8Array;

    let otherInstancePersonKeysObj: Keys;
    let verifyOtherInstancePersonKeys: Uint8Array;

    let instanceCrypto = instanceIdHash ? createCryptoAPI(instanceIdHash) : undefined;

    // eslint-disable-next-line func-style
    let authenticateWithKDFResolveFn = (): void => {
        // function used for resolving promise when the person keys were overwritten (take over)
    };
    const authenticateWithKDF = new Promise<void>(resolve => {
        authenticateWithKDFResolveFn = resolve;
    });

    /**
     * Generates the pairing information for the first connection, when the instances don't know any
     * information about each other.
     * @param {boolean} takeOver
     * @returns {Promise<PairingInformation>}
     */
    async function generateFirstPairingInformation(takeOver: boolean): Promise<PairingInformation> {
        if (instanceCrypto === undefined) {
            throw createError('INCRYPTO: undefined instance');
        }

        const pairingInformation = {
            authenticationTag: await createRandomString(),
            publicKeyRemote: await createRandomString(),
            publicKeyLocal: instanceCrypto.getPublicInstanceEncryptionKeyAsBase64(),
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
     * @param {SHA256Hash<Keys>} partnerInstanceKeysHash
     * @returns {Promise<PairingInformation>}
     */
    async function generateNextPairingInformation(
        partnerInstanceKeysHash: SHA256Hash<Keys>
    ): Promise<PairingInformation> {
        authenticatedContact.instanceKeysHash = partnerInstanceKeysHash;

        if (instanceCrypto === undefined) {
            throw createError('INCRYPTO: undefined instance');
        }

        const partnerInstanceKeys = await getObject(authenticatedContact.instanceKeysHash);
        const pairingInformation = {
            authenticationTag: await createRandomString(),
            publicKeyRemote: partnerInstanceKeys.publicKey,
            publicKeyLocal: instanceCrypto.getPublicInstanceEncryptionKeyAsBase64(),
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

        let isValid = false;

        if (thisPairingInformation) {
            isValid = thisPairingInformation.creationTimestamp <= Date.now() - isValidFor;

            if (isValid) {
                pairingInformations.delete(id);
            }
        }

        return isValid;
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
        if (validateInvitation(pairingInformation.publicKeyRemote)) {
            throw createError('INVALID-PAIRING-INFORMATION');
        }

        pairingInformationObject = pairingInformation;

        websocketPromisifierAPI = createWebsocketPromisifier(
            minimalWritestorageApiObj,
            instanceIdHash
        );

        // send just partner public key because in web socket connect function is being taken my
        // public key and with both keys is being open the connection
        await websocketPromisifierAPI.connect(
            url,
            pairingInformation.publicKeyRemote,
            120000,
            pairingInformation.publicKeyLocal
        );
        return websocketPromisifierAPI;
    }

    /**
     * This function is called when the service AUTHENTICATION_WITH_EXCHANGING_KEYS is being found.
     * The function takes an encrypted authentication tag, the partners public key and instance
     * id hash. Decrypts the authentication tag and compares it to the authentication tag from
     * the generated paired information. If the two authentications tags are equal, then the
     * instance public key is being memorised and the authentication tag is being encrypted in
     * order to be sent to partner for him to authenticate my instance. In this case I have
     * authenticated partner's instance.
     * @param {string} encryptedAuthenticationTagString
     * @param {string} otherInstanceKeysObject
     * @param {boolean} invited
     * @returns {Promise<string>}
     */
    async function authenticateInstanceWithExchangingPublicKeys(
        encryptedAuthenticationTagString: string,
        otherInstanceKeysObject: string,
        invited: boolean
    ): Promise<string> {
        if (instanceCrypto === undefined) {
            throw createError('INCRYPTO: undefined instance');
        }

        const otherInstanceKeys = JSON.parse(otherInstanceKeysObject) as Keys;
        authenticatedContact.invited = invited;
        pairingInformationObject.publicKeyRemote = otherInstanceKeys.publicKey;

        const encryptedAuthenticationTag = toByteArray(encryptedAuthenticationTagString);
        const authenticationTag = toByteArray(pairingInformationObject.authenticationTag);
        const otherInstancePublicKeyAsUint8Array = toByteArray(
            pairingInformationObject.publicKeyRemote
        );

        // decrypt the authentication tag
        const decryptedMessage = instanceCrypto.decryptWithInstancePublicKey(
            otherInstancePublicKeyAsUint8Array,
            encryptedAuthenticationTag
        );

        // compare the decrypted authentication tag with the already known authentication tag
        if (decryptedMessage.toString() === authenticationTag.toString()) {
            MessageBus.send('log', 'Other instance pub key stored.');

            if (otherInstanceKeys) {
                const keysObj = await minimalWritestorageApiObj.storeUnversionedObject(
                    otherInstanceKeys
                );
                authenticatedContact.instanceKeysHash = keysObj.hash;

                otherInstanceKeysResolveFn();
            }

            // encrypt the authentication tag with the other instance public key in order for
            // the other instance to authenticate my instance
            return fromByteArray(
                instanceCrypto.encryptWithInstancePublicKey(
                    otherInstancePublicKeyAsUint8Array,
                    authenticationTag
                )
            );
        } else {
            throw createError('COMM-AUTH-FIRST-TIME');
        }
    }

    /**
     * This function is called when the service AUTHENTICATION_WITHOUT_EXCHANGING_KEYS is being
     * found. The function takes an encrypted authentication tag and the partners public key.
     * Decrypts the authentication tag, then the authentication tag is being encrypted in
     * order to be sent to partner for him to authenticate my instance. In this case I have
     * authenticated partner's instance.
     * @param {string} encryptedAuthenticationTagString
     * @returns {string}
     */
    function authenticateInstanceWithoutExchangingPublicKeys(
        encryptedAuthenticationTagString: string
    ): string {
        const encryptedAuthenticationTag = toByteArray(encryptedAuthenticationTagString);
        const otherInstancePublicKeyAsUint8Array = toByteArray(
            pairingInformationObject.publicKeyRemote
        );

        if (instanceCrypto === undefined) {
            throw createError('INCRYPTO: undefined instance');
        }

        // decrypt the authentication tag
        const decryptedMessage = instanceCrypto.decryptWithInstancePublicKey(
            otherInstancePublicKeyAsUint8Array,
            encryptedAuthenticationTag
        );
        // encrypt the received authentication tag with other instance public key and send it so
        // that the other instance can authenticate my instance
        return fromByteArray(
            instanceCrypto.encryptWithInstancePublicKey(
                otherInstancePublicKeyAsUint8Array,
                decryptedMessage
            )
        );
    }

    /**
     * This function is called when the service VERIFY_PERSON_KEYS is being found.
     * Beside the encrypted person keys object, the other instance public key is needed for
     * decrypting the received object. After the object is being decrypted, it is memorised and
     * a random string is being generated. The random string is being encrypted with the
     * received person encryption key and sent to the other instance.
     * @param {string} encryptedPersonKeyObject
     * @returns {Promise<string>}
     */
    async function verifyOtherPersonKeys(encryptedPersonKeyObject: string): Promise<string> {
        const encryptedPersonKeyObjectAsUint8Array = toByteArray(encryptedPersonKeyObject);
        const otherInstancePublicKeyAsUint8Array = toByteArray(
            pairingInformationObject.publicKeyRemote
        );

        if (instanceCrypto === undefined) {
            throw createError('INCRYPTO: undefined instance');
        }

        // decrypt the keys object
        const decryptedMessageAsUint8Array = instanceCrypto.decryptWithInstancePublicKey(
            otherInstancePublicKeyAsUint8Array,
            encryptedPersonKeyObjectAsUint8Array
        );
        const decryptedMessage = Uint8ArrayToString(decryptedMessageAsUint8Array);
        // keep keys object in memory until the verification is done
        otherInstancePersonKeysObj = JSON.parse(decryptedMessage) as Keys;

        // Generate a random string which will be encrypted using the received person
        // public encryption key and sent to the other instance to verify if indeed the other
        // instance person keys are the ones that I received.
        verifyOtherInstancePersonKeys = toByteArray(await createRandomString());

        const encryptedResponse = instanceCrypto.encryptWithInstancePublicKey(
            toByteArray(otherInstancePersonKeysObj.publicKey),
            verifyOtherInstancePersonKeys
        );

        MessageBus.send('log', 'Other person keys received.');

        return fromByteArray(encryptedResponse);
    }

    /**
     * This function is called when the service STORE_PERSON_KEYS is being found.
     * After the verification string is being decrypted, if the decrypted string is the same
     * with the sent string from the verification step, then the person keys object is stored for
     * future use: the next messages that the instances will exchange will be signed and using
     * the stored person keys object the signature can be verified and ensure that the message
     * comes from the correct person.
     * @param {string} encryptedVerificationString
     * @returns {Promise<string>}
     */
    async function storeOtherPersonKeys(encryptedVerificationString: string): Promise<string> {
        const encryptedVerificationStringAsUint8Array = toByteArray(encryptedVerificationString);
        const otherInstancePublicKeyAsUint8Array = toByteArray(
            pairingInformationObject.publicKeyRemote
        );

        if (instanceCrypto === undefined) {
            throw createError('INCRYPTO: undefined instance');
        }

        // decrypt the verification string
        const decryptedMessageAsUint8Array = instanceCrypto.decryptWithInstancePublicKey(
            otherInstancePublicKeyAsUint8Array,
            encryptedVerificationStringAsUint8Array
        );
        const decryptedMessage = fromByteArray(decryptedMessageAsUint8Array);

        // If the decrypted verification string is the same with the one generated in the
        // previous step (verifyOtherInstancePersonKeys), the the other instance has confirm
        // that the person keys that I received (otherInstancePersonKeysObj) belong to him.
        if (decryptedMessageAsUint8Array.toString() === verifyOtherInstancePersonKeys.toString()) {
            await minimalWritestorageApiObj.storeUnversionedObject(otherInstancePersonKeysObj);
            authenticatedContact.personIdHash = otherInstancePersonKeysObj.owner as SHA256IdHash<Person>;
            MessageBus.send('log', 'Other person keys stored.');
            otherInstancePersonKeysResolveFn();
            return decryptedMessage;
        }

        throw createError('STORE-OTHER-PERSON-PUB-KEYS');
    }

    /**
     * This function is called when the service EXCHANGE_SYMMETRIC_KEY is being found.
     * The symmetric key is used for encrypting and decrypting messages after the authentication
     * step is finished. The symmetric key is being keep in memory, and used in the encryption
     * and decryption of messages.
     * @param {string} encryptedSymmetricKey
     * @returns {string}
     */
    function storeSymmetricKey(encryptedSymmetricKey: string): string {
        const encryptedSymmetricKeyAsUint8Array = toByteArray(encryptedSymmetricKey);
        const otherInstancePublicKeyAsUint8Array = toByteArray(
            pairingInformationObject.publicKeyRemote
        );

        if (instanceCrypto === undefined) {
            throw createError('INCRYPTO: undefined instance');
        }

        const symmetricKeyObject = instanceCrypto.decryptWithInstancePublicKey(
            otherInstancePublicKeyAsUint8Array,
            encryptedSymmetricKeyAsUint8Array
        );

        if (symmetricKey === undefined) {
            symmetricKey = symmetricKeyObject;
        }

        symmetricKeyExchangedResolveFn();

        MessageBus.send('log', 'Symmetric key stored');

        return fromByteArray(symmetricKey);
    }

    /**
     * This function is called when the service SEND_MESSAGE is being found.
     * The encrypted parameter specifies if the received message was encrypted or not and the
     * signed parameter tells if the message was signed or not (by default we consider that teh
     * message was not encrypted nor signed).
     * @param {boolean} encrypted
     * @param {boolean} signed
     * @param {string} encryptedMessage
     * @returns {Promise<unknown>}
     */
    async function receivedEncryptedMessage(
        encrypted = false,
        signed = false,
        encryptedMessage: string
    ): Promise<void> {
        let encryptedMessageAsUint8Array: Uint8Array | null = toByteArray(encryptedMessage);

        if (signed) {
            const partnerPersonKeyLink = await getAllValues(
                authenticatedContact.personIdHash,
                true,
                'Keys'
            );
            const partnerPersonKeys = await getObjectWithType(
                partnerPersonKeyLink[partnerPersonKeyLink.length - 1].toHash,
                'Keys'
            );
            const partnerSignKey = partnerPersonKeys.publicSignKey;

            if (partnerSignKey) {
                const unsiggnedEncryptedMessageAsUint8Array = sign.open(
                    encryptedMessageAsUint8Array,
                    toByteArray(partnerSignKey)
                );

                if (unsiggnedEncryptedMessageAsUint8Array) {
                    encryptedMessageAsUint8Array = unsiggnedEncryptedMessageAsUint8Array;
                }
            }
        }

        if (encrypted) {
            encryptedMessageAsUint8Array = decryptWithSymmetricKey(
                symmetricKey,
                encryptedMessageAsUint8Array
            );
        }

        const receivedMessage = encryptedMessageAsUint8Array
            ? Uint8ArrayToString(encryptedMessageAsUint8Array)
            : undefined;

        if (receivedMessage) {
            receivedMessagesList.push(receivedMessage);
            receivedMessageResolveFn();
        }
    }

    /**
     * --- IMPORTANT ---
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

    async function storePersonKeyPairs(personKeyPairsString: string): Promise<void> {
        MessageBus.send('log', 'Overwriting person key pairs.');

        if (instanceIdHash === undefined) {
            throw createError('INID: undefined instance');
        }

        const personKeyPairs = JSON.parse(personKeyPairsString);
        const encryptedPubKeysAsUint8Array = toByteArray(personKeyPairs.pubKeys);
        const encryptedPrivateKeyAsUint8Array = toByteArray(personKeyPairs.privateKey);
        const encryptedPrivateSignKeyAsUint8Array = toByteArray(personKeyPairs.privateSignKey);

        const decryptedPubKeys = decryptWithSymmetricKey(
            symmetricKey,
            encryptedPubKeysAsUint8Array
        );
        const privateKey = decryptWithSymmetricKey(symmetricKey, encryptedPrivateKeyAsUint8Array);
        const privateSignKey = decryptWithSymmetricKey(
            symmetricKey,
            encryptedPrivateSignKeyAsUint8Array
        );

        const pubKeys = JSON.parse(Uint8ArrayToString(decryptedPubKeys)) as Keys;

        const personKeys = await minimalWritestorageApiObj.storeUnversionedObject(pubKeys);

        const secret = Uint8ArrayToString(password);

        await Promise.all([
            writePrivateKey(secret, privateKey, `${personKeys.hash}.owner.encrypt`),
            writePrivateKey(secret, privateSignKey, `${personKeys.hash}.owner.sign`)
        ]);

        authenticatedContact.personIdHash = pubKeys.owner as SHA256IdHash<Person>;
        await reloadPersonKeys(secret, authenticatedContact.personIdHash, instanceIdHash);

        personKeyPairsOverwrittenResolveFn();

        MessageBus.send('log', 'Instance has been taken over.');
    }

    /**
     * Sends the authentication message for exchanging instances public keys.
     * @param {boolean} invited
     * @returns {Promise<void>}
     */
    async function firtsAuthentication(invited: boolean): Promise<unknown> {
        if (instanceCrypto === undefined) {
            throw createError('INCRYPTO: undefined instance');
        }

        if (instanceIdHash === undefined) {
            throw createError('INID: undefined instance');
        }

        const thisInstanceKeyLink = await getAllValues(instanceIdHash, true, 'Keys');
        const thisInstanceKeys = await getObjectWithType(
            thisInstanceKeyLink[thisInstanceKeyLink.length - 1].toHash,
            'Keys'
        );

        const encryptedAuthenticationTag = instanceCrypto.encryptWithInstancePublicKey(
            toByteArray(pairingInformationObject.publicKeyRemote),
            toByteArray(pairingInformationObject.authenticationTag)
        );

        return await websocketPromisifierAPI.send(
            MESSAGE_TYPES.AUTHENTICATION_WITH_EXCHANGING_KEYS,
            fromByteArray(encryptedAuthenticationTag),
            JSON.stringify(thisInstanceKeys),
            invited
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
        if (instanceCrypto === undefined) {
            throw createError('INCRYPTO: undefined instance');
        }

        const encryptedAuthenticationTag = instanceCrypto.encryptWithInstancePublicKey(
            toByteArray(pairingInformationObject.publicKeyRemote),
            toByteArray(pairingInformationObject.authenticationTag)
        );

        authenticatedContact = availableAuthenticatedContact;
        return await websocketPromisifierAPI.send(
            MESSAGE_TYPES.AUTHENTICATION_WITHOUT_EXCHANGING_KEYS,
            fromByteArray(encryptedAuthenticationTag)
        );
    }

    /**
     * Send the current Person Keys object to the other instance. Using the other instance
     * public key for encryption. After the keys object is send, an confirmation step is
     * required: the random generated string received from the other instance is being
     * decrypted using this instance person encryption key and other instance public key and the
     * decrypted value is being encrypted for the other instance (using instance public key)
     * and sent.
     * @returns {Promise<unknown>}
     */
    async function sendThisInstancePersonKeys(): Promise<unknown> {
        if (instanceCrypto === undefined) {
            throw createError('INCRYPTO: undefined instance');
        }

        if (instanceIdHash === undefined) {
            throw createError('INID: undefined instance');
        }

        const thisInstance = await getObjectByIdHash(instanceIdHash);
        const thisPersonIdHash = thisInstance.obj.owner;
        const thisPersonKeyLink = await getAllValues(thisPersonIdHash, true, 'Keys');
        const thisPersonKeys = await getObjectWithType(
            thisPersonKeyLink[thisPersonKeyLink.length - 1].toHash,
            'Keys'
        );
        const encryptedPersonKeyObject = fromByteArray(
            instanceCrypto.encryptWithInstancePublicKey(
                toByteArray(pairingInformationObject.publicKeyRemote),
                stringToUint8Array(JSON.stringify(thisPersonKeys))
            )
        );
        const verificationString = await websocketPromisifierAPI.send(
            MESSAGE_TYPES.VERIFY_PERSON_KEYS,
            encryptedPersonKeyObject
        );
        const encryptedVerificationStringAsUint8Array = toByteArray(verificationString as string);
        const otherInstancePublicKeyAsUint8Array = toByteArray(
            pairingInformationObject.publicKeyRemote
        );
        // decrypt the verification string
        const decryptedMessageAsUint8Array = instanceCrypto.decryptWithPersonPublicKey(
            otherInstancePublicKeyAsUint8Array,
            encryptedVerificationStringAsUint8Array
        );
        const encryptedResponse = instanceCrypto.encryptWithInstancePublicKey(
            otherInstancePublicKeyAsUint8Array,
            decryptedMessageAsUint8Array
        );
        const response = fromByteArray(encryptedResponse);
        MessageBus.send('log', 'Authentication of my person keys object done.');

        return await websocketPromisifierAPI.send(MESSAGE_TYPES.STORE_PERSON_KEYS, response);
    }

    /**
     * Memorise the received symmetric key and sends it to the other instance. The symmetric key
     * will be used for encrypting and decrypting message from this point forward.
     * @returns {Promise<unknown>}
     */
    async function sendSymmetricKey(): Promise<unknown> {
        MessageBus.send('log', 'Generating and sending symmetric key.');
        symmetricKey = randomBytes(secretbox.keyLength);

        if (instanceCrypto === undefined) {
            throw createError('INCRYPTO: undefined instance');
        }

        const encryptedSymmetricKey = fromByteArray(
            instanceCrypto.encryptWithInstancePublicKey(
                toByteArray(pairingInformationObject.publicKeyRemote),
                symmetricKey
            )
        );

        return await websocketPromisifierAPI.send(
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
            if (instanceCrypto === undefined) {
                throw createError('INCRYPTO: undefined instance');
            }

            messageAsUint8Array = instanceCrypto.createSignature(messageAsUint8Array);
        }

        return await websocketPromisifierAPI.send(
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
        if (websocketPromisifierAPI) {
            websocketPromisifierAPI.close();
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

    function setPassword(passwordString: string): void {
        password = stringToUint8Array(passwordString);
    }

    async function sendPersonKeyPairs(): Promise<unknown> {
        if (instanceIdHash === undefined) {
            throw createError('INID: undefined instance');
        }

        MessageBus.send(
            'log',
            'Sending person key pairs for overwriteing them in the other instance.'
        );

        const thisInstance = await getObjectByIdHash(instanceIdHash);
        const thisPersonIdHash = thisInstance.obj.owner;

        const personKeyLink = await getAllValues(thisPersonIdHash, true, 'Keys');
        const pubKeys = await getObjectWithType(
            personKeyLink[personKeyLink.length - 1].toHash,
            'Keys'
        );

        const encryptedPubKeys = encryptWithSymmetricKey(symmetricKey, pubKeys);

        const secret = Uint8ArrayToString(password);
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

        return await websocketPromisifierAPI.send(
            MESSAGE_TYPES.SHARE_PERSON_KEY_PAIR,
            JSON.stringify(personKeyPairs)
        );
    }

    async function consumeMessage(): Promise<string | undefined> {
        // wait until a message is stored
        await receivedMessagePromise;
        // reinitialise the promise object for waiting until a new message is being received
        receivedMessagePromise = new Promise(resolve => {
            receivedMessageResolveFn = resolve;
        });
        // return the last added message
        return receivedMessagesList.pop();
    }

    /**
     *  --- IMPORTANT ---
     *  KDF functions below.
     */

    /**
     * Generates the KDF.
     * @param {Uint8Array} salt
     * @returns {Promise<Uint8Array>}
     */
    async function keyDerivationFunction(salt: Uint8Array): Promise<Uint8Array> {
        generatedKDF = await scrypt(password, salt);
        return generatedKDF;
    }

    /**
     * @returns {Promise<unknown>}
     */
    async function generateSalt(): Promise<Uint8Array> {
        return stringToUint8Array(await createRandomString());
    }

    /**
     * Verify if the received authentication tag was encrypted using the same kdf, that means
     * that the other instance has used the same secret as me.
     * @param {string} encryptedAuthenticationTagString
     * @returns {undefined}
     */
    function authenticateInstanceWithKDF(encryptedAuthenticationTagString: string): void {
        const encryptedAuthenticationTag = toByteArray(encryptedAuthenticationTagString);

        // decrypt the authentication tag
        const decryptedMessage = Uint8ArrayToString(
            decryptWithSymmetricKey(generatedKDF, encryptedAuthenticationTag)
        );

        const authenticationTag = '"' + pairingInformationObject.authenticationTag + '"';

        if (decryptedMessage === authenticationTag) {
            MessageBus.send('log', 'other instance authenticated');

            authenticateWithKDFResolveFn();
        } else {
            throw createError('COMM-AUTH-INSTANCE-KDF');
        }
    }

    /**
     * Encrypt the authentication tag with the generated kdf
     * @returns {Promise<unknown>}
     */
    async function sendEncryptedAuthenticationTag(): Promise<unknown> {
        return websocketPromisifierAPI.send(
            MESSAGE_TYPES.AUTHENTICATE_VIA_KEY_DERIVATION,
            fromByteArray(
                encryptWithSymmetricKey(generatedKDF, pairingInformationObject.authenticationTag)
            )
        );
    }

    /**
     * Send current instance keys to other instance.
     * @param {boolean} invited
     * @param {SHA256IdHash<Instance>} thisInstanceIdHash
     * @returns {Promise<unknown>}
     */
    async function sendInstanceKeys(
        invited: boolean,
        thisInstanceIdHash: SHA256IdHash<Instance>
    ): Promise<unknown> {
        const thisInstanceKeyLink = await getAllValues(thisInstanceIdHash, true, 'Keys');
        const thisInstanceKeys = await getObjectWithType(
            thisInstanceKeyLink[thisInstanceKeyLink.length - 1].toHash,
            'Keys'
        );

        return await websocketPromisifierAPI.send(
            MESSAGE_TYPES.EXCHANGE_INSTANCE_KEYS,
            fromByteArray(encryptWithSymmetricKey(generatedKDF, thisInstanceKeys)),
            invited
        );
    }

    /**
     * Store other instance keys.
     * @param {string} otherInstanceKeysObject
     * @param {boolean} invited
     * @returns {Promise<void>}
     */
    async function storeOtherInstanceKeys(
        otherInstanceKeysObject: string,
        invited: boolean
    ): Promise<void> {
        const encryptedOtherInstanceKeysObject = toByteArray(otherInstanceKeysObject);

        // decrypt other instance keys object
        const decryptedMessage = Uint8ArrayToString(
            decryptWithSymmetricKey(generatedKDF, encryptedOtherInstanceKeysObject)
        );

        const otherInstanceKeys = JSON.parse(decryptedMessage) as Keys;
        authenticatedContact.invited = invited;
        pairingInformationObject.publicKeyRemote = otherInstanceKeys.publicKey;

        // compare the decrypted authentication tag with the already known authentication tag
        MessageBus.send('log', 'Other instance pub key stored.');

        if (otherInstanceKeys) {
            const keysObj = await minimalWritestorageApiObj.storeUnversionedObject(
                otherInstanceKeys
            );
            authenticatedContact.instanceKeysHash = keysObj.hash;

            otherInstanceKeysResolveFn();
        }
    }

    /**
     * Overwrite current owner keys.
     * @param {string} personKeyPairsString
     * @returns {Promise<void>}
     */
    async function storePersonKeysForInstanceOwner(personKeyPairsString: string): Promise<void> {
        MessageBus.send('log', 'Overwriting person key pairs.');

        const personKeyPairs = JSON.parse(personKeyPairsString);
        const encryptedPubKeysAsUint8Array = toByteArray(personKeyPairs.pubKeys);
        const encryptedPrivateKeyAsUint8Array = toByteArray(personKeyPairs.privateKey);
        const encryptedPrivateSignKeyAsUint8Array = toByteArray(personKeyPairs.privateSignKey);
        const otherInstancePubKey = toByteArray(pairingInformationObject.publicKeyRemote);

        if (instanceCrypto === undefined) {
            throw createError('INCRYPTO: undefined instance');
        }

        const decryptedPubKeys = instanceCrypto.decryptWithInstancePublicKey(
            otherInstancePubKey,
            encryptedPubKeysAsUint8Array
        );
        const privateKey = instanceCrypto.decryptWithInstancePublicKey(
            otherInstancePubKey,
            encryptedPrivateKeyAsUint8Array
        );
        const privateSignKey = instanceCrypto.decryptWithInstancePublicKey(
            otherInstancePubKey,
            encryptedPrivateSignKeyAsUint8Array
        );

        const pubKeys = JSON.parse(Uint8ArrayToString(decryptedPubKeys)) as Keys;

        const personKeys = await minimalWritestorageApiObj.storeUnversionedObject(pubKeys);

        const secret = Uint8ArrayToString(password);

        await Promise.all([
            writePrivateKey(secret, privateKey, `${personKeys.hash}.owner.encrypt`),
            writePrivateKey(secret, privateSignKey, `${personKeys.hash}.owner.sign`)
        ]);

        const thisInstanceIdHash = getInstanceIdHash();
        authenticatedContact.personIdHash = pubKeys.owner as SHA256IdHash<Person>;

        if (thisInstanceIdHash) {
            await reloadPersonKeys(secret, authenticatedContact.personIdHash, thisInstanceIdHash);

            personKeyPairsOverwrittenResolveFn();

            MessageBus.send('log', 'Instance has been taken over.');
        }
    }

    /**
     * Sends the corresponding instance owner keys.
     * used in KDF connection case
     * @param {SHA256IdHash<Instance>} thisInstanceIdHash
     * @returns {Promise<unknown>}
     */
    async function sendPersonKeyPairsForInstanceOwner(
        thisInstanceIdHash: SHA256IdHash<Instance>
    ): Promise<unknown> {
        if (instanceCrypto === undefined) {
            throw createError('INCRYPTO: undefined instance');
        }

        const thisInstance = await getObjectByIdHash(thisInstanceIdHash);
        const thisPersonIdHash = thisInstance.obj.owner;
        const otherInstancePubKey = toByteArray(pairingInformationObject.publicKeyRemote);

        const personKeyLink = await getAllValues(thisPersonIdHash, true, 'Keys');
        const pubKeys = await getObjectWithType(
            personKeyLink[personKeyLink.length - 1].toHash,
            'Keys'
        );

        const encryptedPubKeys = instanceCrypto.encryptWithInstancePublicKey(
            otherInstancePubKey,
            stringToUint8Array(JSON.stringify(pubKeys))
        );

        const secret = Uint8ArrayToString(password);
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

        const encryptedPrivateKey = instanceCrypto.encryptWithInstancePublicKey(
            otherInstancePubKey,
            secretEncryptionKey
        );
        const encryptedPrivateSignKey = instanceCrypto.encryptWithInstancePublicKey(
            otherInstancePubKey,
            secretSignKey
        );

        const personKeyPairs = {
            pubKeys: fromByteArray(encryptedPubKeys),
            privateKey: fromByteArray(encryptedPrivateKey),
            privateSignKey: fromByteArray(encryptedPrivateSignKey)
        };

        return await websocketPromisifierAPI.send(
            MESSAGE_TYPES.SHARE_PERSON_KEY_PAIR,
            JSON.stringify(personKeyPairs)
        );
    }

    /**
     * Creates a crypto object corresponding to the given instance idHash.
     * @param {SHA256IdHash<Instance>} thisInstanceIdHash
     */
    function createInstanceCrypto(thisInstanceIdHash: SHA256IdHash<Instance>): void {
        instanceCrypto = createCryptoAPI(thisInstanceIdHash);
    }

    return {
        generateFirstPairingInformation,
        generateNextPairingInformation,
        connect,
        authenticateInstanceWithExchangingPublicKeys,
        authenticateInstanceWithoutExchangingPublicKeys,
        verifyOtherPersonKeys,
        storeOtherPersonKeys,
        storeSymmetricKey,
        receivedEncryptedMessage,
        firtsAuthentication,
        nextAuthentication,
        sendThisInstancePersonKeys,
        sendSymmetricKey,
        sendMessage,
        closeConnection,
        getAuthenticatedContact,
        getPairingInformation,
        otherInstanceKeysStored,
        otherInstancePersonKeysStored,
        symmetricKeyExchanged,
        setPassword,
        sendPersonKeyPairs,
        storePersonKeyPairs,
        personKeyPairsOverwritten,
        consumeMessage,
        // connect using KDF
        generateSalt,
        keyDerivationFunction,
        authenticateInstanceWithKDF,
        sendEncryptedAuthenticationTag,
        authenticateWithKDF,
        sendInstanceKeys,
        storeOtherInstanceKeys,
        storePersonKeysForInstanceOwner,
        sendPersonKeyPairsForInstanceOwner,
        createInstanceCrypto
    };
}
