import {toByteArray} from 'base64-js';
import * as Logger from '../lib/logger';
import {
    connect,
    generateFirstPairingInformation,
    generateNextPairingInformation,
    PairingInformation
} from '../lib/communication-manager';
import {closeInstance, initInstance} from '../lib/instance';
import {calculateIdHashOfObj} from '../lib/util/object';
import {
    encryptWithInstancePublicKey,
    getPublicInstanceEncryptionKeyAsBase64,
    decryptWithInstancePublicKey
} from '../lib/instance-crypto';
import {expect} from 'chai';
import {createRandomString} from '../lib/system/crypto-helpers';

Logger.start({includeInstanceName: true});

describe('Establish a connection between two instances using web sockets', function() {
    const instance1Options = {
        name: 'personA',
        email: 'personA',
        secret: 'personA',
        directory: 'OneStorage'
    };
    const instance2Options = {
        name: 'personB',
        email: 'personB',
        secret: 'personB',
        directory: 'OneStorage'
    };
    const commServerUrl = 'ws://localhost:8000/';
    let firstGeneratedPairingInformation: PairingInformation;
    let nextGeneratedPairingInformation: PairingInformation;

    /*
     * creates 2 instances: Instance1 and Instance2
     */
    before(async () => {
        // initialise Instance1
        await initInstance(instance1Options);

        // close Instance1
        closeInstance();

        // initialise Instance2
        await initInstance(instance2Options);

        // close Instance2
        closeInstance();
    });
    /*
     * connection establishment for the cases when the public keys of the instances need to
     *  be exchanged:
     * --- Instance1 ---
     * 1. generateFirstPairingInformation()
     * 2. opens a connection using the commServer with the connection tag and it's
     *  instance public key as communication group name (connect function)
     *
     * --- Instance2 ---
     * opens a connection using the commServer with the connection tag and the other
     *  instance public key as communication group name
     *
     * tests if the connection between the two instances is being established - sends a
     *  simple object from Instance2 and verifies if the Instance1 receives it
     */
    it('connect when the public keys need to be exchanged', async function() {
        // initialise Instance1
        await initInstance(instance1Options);

        firstGeneratedPairingInformation = await generateFirstPairingInformation();

        await connect(commServerUrl, firstGeneratedPairingInformation);

        closeInstance();

        // we assume that the pairing information were sent from Instance1 to Instance2 via QR code
        // initialise Instance2
        await initInstance(instance2Options);

        await connect(commServerUrl, firstGeneratedPairingInformation);

        closeInstance();

        // TODO: tests if the connection between the two instances is being established - sends
        //  a simple object from Instance1 and verifies if the Instance2 receives it
    });
    /*
     * connection establishment for the cases when the public keys of the instances don't
     *  need to be exchanged:
     * --- Instance1 ---
     * 1. generate
     * opens a connection using the commServer with the other instance public key and it's
     *  instance public key as communication group name
     *
     * --- Instance2 ---
     * opens a connection using the commServer with the other instance public key and it's
     *  instance public key as communication group name
     *
     * tests if the connection between the two instances is being established - sends a
     *  simple object from Instance1 and verifies if the Instance2 receives it
     */
    it('connect when the public keys are already known', async function() {
        // initialise Instance1
        await initInstance(instance1Options);

        const otherPersonIdHash = await calculateIdHashOfObj({
            type: 'Person',
            email: instance2Options.email
        });
        nextGeneratedPairingInformation = await generateNextPairingInformation(otherPersonIdHash);

        await connect(commServerUrl, nextGeneratedPairingInformation);

        closeInstance();

        // we assume that the pairing information were sent from Instance1 to Instance2 via QR code
        // initialise Instance2
        await initInstance(instance2Options);

        await connect(commServerUrl, nextGeneratedPairingInformation);

        closeInstance();

        // TODO: tests if the connection between the two instances is being established - sends
        //  a simple object from Instance1 and verifies if the Instance2 receives it
    });
    /*
     * authentication for the cases when the public keys of the instances need to
     *  be exchanged:
     * --- Instance2 ---
     * 1. extract the authentication tag from the pairing information
     * 2. encrypt the authentication tag using Instance1 public key and Instance2 private key
     *      encryptWithInstancePublicKey(pairingInformation.senderPublicKey,
     *          pairingInformation.authenticationTag)
     * 3. sends the encrypted authentication tag together with Instance2 public key to Instance1
     *
     * --- Instance1 ---
     * 1. from the message received from Instance2 decrypts the authentication tag
     *      decryptWithInstancePublicKey(receivedPublicKey, receivedMessage)
     * 2. compares if the decrypted authentication tag is the same with the memorised one
     * 3. if the verification is successful then the authentication tag is being encrypted
     *  with the Instance2 public key and Instance1 private key
     *        encryptWithInstancePublicKey(receivedPublicKey, authenticationTag)
     * 4. sends the encrypted authentication tag to Instance2
     *
     * --- Instance2 ---
     * 4. from the message received from Instance1 decrypts the authentication tag
     *      decryptWithInstancePublicKey(pairingInformation.senderPublicKey, receivedMessage)
     * 5. compares if the decrypted authentication tag is the same with the memorised one
     * 6. if the verification is successful then the authentication is finished
     */
    it('authenticate when the public keys need to be exchanged', async function() {
        // initialise Instance2
        await initInstance(instance2Options);

        const encryptedAuthTag = encryptWithInstancePublicKey(
            toByteArray(firstGeneratedPairingInformation.publicKeyLocal),
            toByteArray(firstGeneratedPairingInformation.authenticationTag)
        );

        const instance2PubKey = toByteArray(getPublicInstanceEncryptionKeyAsBase64());

        closeInstance();

        // initialise Instance1
        await initInstance(instance1Options);

        const decryptedAuthTag = decryptWithInstancePublicKey(instance2PubKey, encryptedAuthTag);
        const arrayAuthTag = toByteArray(firstGeneratedPairingInformation.authenticationTag);

        closeInstance();

        expect(decryptedAuthTag).to.be.not.null;
        expect(decryptedAuthTag).to.deep.equal(arrayAuthTag);
    });
    /*
     * authentication for the cases when the public keys of the instances don't need to
     *  be exchanged:
     * --- Instance2 ---
     * 1. generates the authentication tag
     * 2. encrypt the authentication tag using Instance1 public key and Instance2 private key
     *      encryptWithInstancePublicKey(Instance1PublicKey, generatedAuthenticationTag)
     * 3. sends the encrypted authentication tag to Instance1
     *
     * --- Instance1 ---
     * 1. from the message received from Instance2 decrypts the authentication tag
     *      decryptWithInstancePublicKey(Instance2PublicKey, receivedMessage)
     * 2. the decrypted authentication tag is being encrypted with the Instance2 public key
     *  and Instance1 private key
     *        encryptWithInstancePublicKey(Instance2PublicKey, authenticationTag)
     * 3. sends the encrypted authentication tag to Instance2
     *
     * --- Instance2 ---
     * 1. from the message received from Instance1 decrypts the authentication tag
     *      decryptWithInstancePublicKey(Instance1PublicKey, receivedMessage)
     * 2. compares if the decrypted authentication tag is the same with the memorised one
     * 3. if the verification is successful then the authentication is finished
     */
    it('authenticate when the public keys are already known', async function() {
        // initialise Instance2
        await initInstance(instance2Options);

        const authenticationTag = toByteArray(await createRandomString());
        const encryptedAuthTagInstance2 = encryptWithInstancePublicKey(
            toByteArray(nextGeneratedPairingInformation.publicKeyLocal),
            authenticationTag
        );

        closeInstance();

        // initialise Instance1
        await initInstance(instance1Options);

        const decryptedAuthTagInstance1 = decryptWithInstancePublicKey(
            toByteArray(nextGeneratedPairingInformation.publicKeyRemote),
            encryptedAuthTagInstance2
        );
        const encryptedAuthTagInstance1 = encryptWithInstancePublicKey(
            toByteArray(nextGeneratedPairingInformation.publicKeyRemote),
            decryptedAuthTagInstance1
        );

        closeInstance();

        // initialise Instance2
        await initInstance(instance2Options);

        const decryptedAuthTagInstance2 = decryptWithInstancePublicKey(
            toByteArray(nextGeneratedPairingInformation.publicKeyLocal),
            encryptedAuthTagInstance1
        );

        closeInstance();

        expect(decryptedAuthTagInstance2).to.be.not.null;
        expect(decryptedAuthTagInstance2).to.deep.equal(authenticationTag);
    });
});
