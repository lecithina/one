import {AuthenticatedContact, Keys, Person, SHA256Hash, SHA256IdHash} from '@OneCoreTypes';
import {fromByteArray, toByteArray} from 'base64-js';
import {randomBytes, secretbox, sign} from 'tweetnacl';
import {createError} from './errors';
import {getInstanceIdHash} from './instance';
import {
    createSignature,
    decryptWithInstancePublicKey,
    decryptWithPersonPublicKey,
    decryptWithSymmetricKey,
    encryptWithInstancePublicKey,
    encryptWithSymmetricKey,
    getPublicInstanceEncryptionKeyAsBase64,
    stringToUint8Array,
    Uint8ArrayToString
} from './instance-crypto';
import {createMessageBus} from './message-bus';
import {getAllValues} from './reverse-map-query';
import {
    FileCreationStatus,
    getObject,
    getObjectByIdHash,
    getObjectWithType,
    WriteStorageApi
} from './storage';
import {storeUnversionedObject} from './storage-unversioned-objects';
import {scrypt, deriveBinaryKey} from './system/crypto-scrypt';
import {createRandomString} from './system/crypto-helpers';
import {readUTF8TextFile, writeUTF8TextFile} from './system/storage-base';
import {createWebsocketPromisifier, WebsocketPromisifierAPI} from './websocket-promisifier';
import * as StorageStreams from '../lib/system/storage-streams';

const MessageBus = createMessageBus('communication-creator');

/**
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
    SHARE_PERSON_KEY_PAIR: 16
};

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
    storePSK: (saltString: string, encryptedEmail: string) => Promise<string>;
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
    sendPSKToOtherInstance: () => Promise<unknown>;
    setPassword: (password: string) => void;
    sendPersonKeyPairs: () => Promise<unknown>;
    storePersonKeyPairs: (
        encryptedPubKeys: string,
        encryptedPrivateKey: string,
        encryptedPrivateSignKey: string
    ) => Promise<void>;
    consumeMessage: () => Promise<string | undefined>;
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

    let websocketPromisifierAPI: WebsocketPromisifierAPI;
    let pairingInformationObject: PairingInformation;

    let minimalWritestorageApiObj: WriteStorageApi;

    let symmetricKey: Uint8Array;

    let authenticatedContact: AuthenticatedContact = {
        type: 'AuthenticatedContact',
        instanceKeysHash: '' as SHA256Hash<Keys>,
        personIdHash: '' as SHA256IdHash<Person>,
        invited: true
    };

    // eslint-disable-next-line func-style
    let otherInstanceKeysResolveFn = (): void => {
        // function used for resolving promise when the other instance keys are stored
    };
    const otherInstanceKeysStored = new Promise(resolve => {
        otherInstanceKeysResolveFn = resolve;
    });

    // eslint-disable-next-line func-style
    let otherInstancePersonKeysResolveFn = (): void => {
        // function used for resolving promise when the other instance person keys are stored
    };
    const otherInstancePersonKeysStored = new Promise(resolve => {
        otherInstancePersonKeysResolveFn = resolve;
    });

    // eslint-disable-next-line func-style
    let symmetricKeyExchangedResolveFn = (): void => {
        // function used for resolving promise when the symmetric key exchange is done
    };
    const symmetricKeyExchanged = new Promise(resolve => {
        symmetricKeyExchangedResolveFn = resolve;
    });

    // eslint-disable-next-line func-style
    let personKeyPairsOverwrittenResolveFn = (): void => {
        // function used for resolving promise when the person keys were overwritten (take over)
    };
    const personKeyPairsOverwritten = new Promise(resolve => {
        personKeyPairsOverwrittenResolveFn = resolve;
    });

    // eslint-disable-next-line func-style
    let receivedMessageResolveFn = (): void => {
        // function used for resolving promise when the person keys were overwritten (take over)
    };
    let receivedMessagePromise = new Promise(resolve => {
        receivedMessageResolveFn = resolve;
    });
    const receivedMessagesList: string[] = [];

    let preSharedKey: Uint8Array;
    let password: Uint8Array;

    let otherInstancePersonKeysObj: Keys;
    let verifyOtherInstancePersonKeys: Uint8Array;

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
     * @param {SHA256Hash<Keys>} partnerInstanceKeysHash
     * @returns {Promise<PairingInformation>}
     */
    async function generateNextPairingInformation(
        partnerInstanceKeysHash: SHA256Hash<Keys>
    ): Promise<PairingInformation> {
        authenticatedContact.instanceKeysHash = partnerInstanceKeysHash;

        const partnerInstanceKeys = await getObject(authenticatedContact.instanceKeysHash);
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

        minimalWritestorageApiObj = {
            createFileWriteStream: StorageStreams.createFileWriteStream,
            storeUnversionedObject
        } as WriteStorageApi;

        websocketPromisifierAPI = createWebsocketPromisifier(minimalWritestorageApiObj);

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
        const otherInstanceKeys = JSON.parse(otherInstanceKeysObject) as Keys;
        authenticatedContact.invited = invited;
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
                const keysObj = await minimalWritestorageApiObj.storeUnversionedObject(
                    otherInstanceKeys
                );
                authenticatedContact.instanceKeysHash = keysObj.hash;

                otherInstanceKeysResolveFn();
            }

            // encrypt the authentication tag with the other instance public key in order for
            // the other instance to authenticate my instance
            return fromByteArray(
                encryptWithInstancePublicKey(otherInstancePublicKeyAsUint8Array, authenticationTag)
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
        // decrypt the keys object
        const decryptedMessageAsUint8Array = decryptWithInstancePublicKey(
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

        const encryptedResponse = encryptWithInstancePublicKey(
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
        // decrypt the verification string
        const decryptedMessageAsUint8Array = decryptWithInstancePublicKey(
            otherInstancePublicKeyAsUint8Array,
            encryptedVerificationStringAsUint8Array
        );
        const decryptedMessage = fromByteArray(decryptedMessageAsUint8Array);

        // If the decrypted verification string is the same with the one generated in the
        // previous step (verifyOtherInstancePersonKeys), the the other instance has confirm
        // that the person keys that I received (otherInstancePersonKeysObj) belong to him.
        if (decryptedMessageAsUint8Array.toString() === verifyOtherInstancePersonKeys.toString()) {
            await minimalWritestorageApiObj.storeUnversionedObject(otherInstancePersonKeysObj);
            authenticatedContact.personIdHash = otherInstancePersonKeysObj.owner as SHA256IdHash<
                Person
            >;
            await minimalWritestorageApiObj.storeUnversionedObject(authenticatedContact);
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
                partnerPersonKeyLink[0].toHash,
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

    async function storePSK(saltString: string, encryptedEmailString: string): Promise<string> {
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

        personKeyPairsOverwrittenResolveFn();

        MessageBus.send('log', 'Instance has been taken over.');
    }

    /**
     * Sends the authentication message for exchanging instances public keys.
     * @param {boolean} invited
     * @returns {Promise<void>}
     */
    async function firtsAuthentication(invited: boolean): Promise<unknown> {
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
        const encryptedAuthenticationTag = encryptWithInstancePublicKey(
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
        const verificationString = await websocketPromisifierAPI.send(
            MESSAGE_TYPES.VERIFY_PERSON_KEYS,
            encryptedPersonKeyObject
        );
        const encryptedVerificationStringAsUint8Array = toByteArray(verificationString as string);
        const otherInstancePublicKeyAsUint8Array = toByteArray(
            pairingInformationObject.publicKeyRemote
        );
        // decrypt the verification string
        const decryptedMessageAsUint8Array = decryptWithPersonPublicKey(
            otherInstancePublicKeyAsUint8Array,
            encryptedVerificationStringAsUint8Array
        );
        const encryptedResponse = encryptWithInstancePublicKey(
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

        const encryptedSymmetricKey = fromByteArray(
            encryptWithInstancePublicKey(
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
            messageAsUint8Array = createSignature(messageAsUint8Array);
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

        return await websocketPromisifierAPI.send(
            MESSAGE_TYPES.VERIFY_PRE_SHARED_KEYS,
            generatedSaltString,
            fromByteArray(encryptedEmail)
        );
    }

    function setPassword(passwordString: string): void {
        password = stringToUint8Array(passwordString);
    }

    /**
     * --- IMPORTANT ---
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
        storePSK,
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
        sendPSKToOtherInstance,
        setPassword,
        sendPersonKeyPairs,
        storePersonKeyPairs,
        personKeyPairsOverwritten,
        consumeMessage
    };
}
