import * as Logger from '../lib/logger';

Logger.start({includeInstanceName: true});

describe('Establish a connection between two instances using web sockets', function() {
    before(async () => {
        /*
         * creates 2 instances: Instance1 and Instance2
         *
         * --- Instance1 ---
         * 1. generates authentication tag -> a random generated string
         * 2. generates connection tag -> a random generated string
         *
         * --- Instance2 ---
         * receives the pairing information containing:
         *      - Instance1 public key
         *      - authentication tag -> a random generated string
         *      - connection tag -> a random generated string
         *
         */
    });
    it('connect when the public keys need to be exchanged', function() {
        /*
         * connection establishment for the cases when the public keys of the instances need to
         *  be exchanged:
         * --- Instance1 ---
         * opens a connection using the commServer with the connection tag and it's
         *  instance public key as communication group name
         *
         * --- Instance2 ---
         * opens a connection using the commServer with the connection tag and the other
         *  instance public key as communication group name
         *
         * tests if the connection between the two instances is being established - sends a
         *  simple object from Instance1 and verifies if the Instance2 receives it
         */
    });
    it('connect when the public keys are already known', function() {
        /*
         * connection establishment for the cases when the public keys of the instances don't
         *  need to be exchanged:
         * --- Instance1 ---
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
    });
    it('authenticate when the public keys need to be exchanged', function() {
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
    });
    it('authenticate when the public keys are already known', function() {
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
    });
});
