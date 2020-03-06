import {initInstance, closeInstance} from '../lib/instance';
import {getPublicEncryptionKeyAsUint8Array, encrypt, decrypt} from '../lib/instance-crypto';
import {expect} from 'chai';

describe('Send encrypted message and decrypt it at destination', function() {
    it(
        'should verify if the encrypted sended message is the same as the received one after' +
            ' decryption',
        async function() {
            // message that will be sent encrypted
            const obj = 'Hello World!';
            // initialise PersonA instance
            const instanceAOptions = {
                name: 'personA',
                email: 'personA',
                secret: 'personA',
                directory: 'OneStorage'
            };
            await initInstance(instanceAOptions);

            // get the PersonA public key
            const personAPublicEncKey = getPublicEncryptionKeyAsUint8Array();
            // close PersonA instance
            closeInstance();

            // initialise PersonB instance
            const instanceBOptions = {
                name: 'personB',
                email: 'personB',
                secret: 'personB',
                directory: 'OneStorage'
            };
            await initInstance(instanceBOptions);

            // get the PersonB public key
            const personBPublicEncKey = getPublicEncryptionKeyAsUint8Array();
            // close PersonB instance
            closeInstance();

            // The message will be sent from PersonA to PersonB, so first we ned to reopen
            // PersonA's instance. Then the message will be encrypted and the instance of
            // PersonA will be closed.
            await initInstance(instanceAOptions);

            const encrypted = await encrypt(personBPublicEncKey, obj);

            closeInstance();
            // The message will be received by the PersonB. First we reopen PersonB's instance,
            // decrypt the message and close PersonB's instance.
            await initInstance(instanceBOptions);

            const decrypted = await decrypt(personAPublicEncKey, encrypted);

            closeInstance();

            // verify if the decrypted message is the same as the sent one
            expect(decrypted).to.be.equal(obj);
        }
    );
});
