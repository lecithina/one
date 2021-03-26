"use strict";

var _base64Js = require("base64-js");

var _tweetnacl = require("tweetnacl");

var _instance = require("../lib/instance");

var _instanceCrypto = require("../lib/instance-crypto");

var _chai = require("chai");

var Logger = require("../lib/logger");

Logger.start({
  includeInstanceName: true,
  types: ['error']
});
describe('Send encrypted message and decrypt it at destination', function cryptoTests() {
  let personAPublicEncKey;
  let personBPublicEncKey;
  let symmetricKeyA;
  let symmetricKeyB;
  let instanceAPublicEncKey;
  let instanceBPublicEncKey;
  let instanceACrypto;
  let instanceBCrypto;
  const instanceAOptions = {
    name: 'personA',
    email: 'personA',
    secret: 'personA',
    directory: 'OneStorage'
  };
  const instanceBOptions = {
    name: 'personB',
    email: 'personB',
    secret: 'personB',
    directory: 'OneStorage'
  };
  before(async () => {
    await (0, _instance.initInstance)(instanceAOptions);
    const instanceAIdHash = (0, _instance.getInstanceIdHash)();

    if (instanceAIdHash === undefined) {
      return;
    }

    instanceACrypto = (0, _instanceCrypto.createCryptoAPI)(instanceAIdHash);
    personAPublicEncKey = instanceACrypto.getPublicEncryptionKeyAsUint8Array();
    instanceAPublicEncKey = (0, _base64Js.toByteArray)(instanceACrypto.getPublicInstanceEncryptionKeyAsBase64());
    (0, _instance.closeInstance)();
    await (0, _instance.initInstance)(instanceBOptions);
    const instanceBIdHash = (0, _instance.getInstanceIdHash)();

    if (instanceBIdHash === undefined) {
      return;
    }

    instanceBCrypto = (0, _instanceCrypto.createCryptoAPI)(instanceBIdHash);
    personBPublicEncKey = instanceBCrypto.getPublicEncryptionKeyAsUint8Array();
    instanceBPublicEncKey = (0, _base64Js.toByteArray)(instanceBCrypto.getPublicInstanceEncryptionKeyAsBase64());
    (0, _instance.closeInstance)();
  });
  it('should transfer symmetric keys using public key encryption', async function test25() {
    await (0, _instance.initInstance)(instanceAOptions);
    symmetricKeyA = (0, _tweetnacl.randomBytes)(_tweetnacl.secretbox.keyLength);
    const encryptedSymmetricKey = instanceACrypto.encryptWithPersonPublicKey(personBPublicEncKey, symmetricKeyA);
    (0, _instance.closeInstance)();
    await (0, _instance.initInstance)(instanceBOptions);
    symmetricKeyB = instanceBCrypto.decryptWithPersonPublicKey(personAPublicEncKey, encryptedSymmetricKey);
    (0, _instance.closeInstance)();
    (0, _chai.expect)(symmetricKeyA).to.deep.equal(symmetricKeyB);
  });
  it('should transfer message using symmetric key encription', function test26() {
    const obj = {
      hello: 'world'
    };
    const encrypted = (0, _instanceCrypto.encryptWithSymmetricKey)(symmetricKeyB, obj);
    const decrypted = (0, _instanceCrypto.decryptWithSymmetricKey)(symmetricKeyA, encrypted);
    (0, _chai.expect)(decrypted).to.deep.equal((0, _instanceCrypto.stringToUint8Array)(JSON.stringify(obj)));
  });
  it('should sign, transfer and validate a message', async function test27() {
    const message = {
      hello: 'world'
    };
    const messageUint8 = (0, _instanceCrypto.stringToUint8Array)(JSON.stringify(message));
    await (0, _instance.initInstance)(instanceAOptions);
    const personAPublicSignKey = (0, _base64Js.toByteArray)(instanceACrypto.getPublicSignKeyAsBase64());
    const signedMessage = instanceACrypto.createSignature(messageUint8);
    (0, _instance.closeInstance)();

    const encryptedMessage = _tweetnacl.sign.open(signedMessage, personAPublicSignKey);

    (0, _chai.expect)(encryptedMessage).to.be.not.null;
    (0, _chai.expect)(encryptedMessage).to.deep.equal(messageUint8);
  });
  it('should sign, transfer and validate an encrypted message', async function test28() {
    const message = {
      hello: 'world'
    };
    const encrypted = (0, _instanceCrypto.encryptWithSymmetricKey)(symmetricKeyB, message);
    await (0, _instance.initInstance)(instanceAOptions);
    const personAPublicSignKey = (0, _base64Js.toByteArray)(instanceACrypto.getPublicSignKeyAsBase64());
    const signedMessage = instanceACrypto.createSignature(encrypted);
    (0, _instance.closeInstance)();

    const encryptedMessage = _tweetnacl.sign.open(signedMessage, personAPublicSignKey);

    (0, _chai.expect)(encryptedMessage).to.be.not.null;
    (0, _chai.expect)(encryptedMessage).to.deep.equal(encrypted);
  });
  it('should send an encrypted message with insce key and decrypt it at destination', async function test29() {
    const message = {
      hello: 'world'
    };
    const messageUint8 = (0, _instanceCrypto.stringToUint8Array)(JSON.stringify(message));
    await (0, _instance.initInstance)(instanceAOptions);
    const encrypted = instanceACrypto.encryptWithInstancePublicKey(instanceBPublicEncKey, messageUint8);
    (0, _instance.closeInstance)();
    await (0, _instance.initInstance)(instanceBOptions);
    const decrypted = instanceBCrypto.decryptWithInstancePublicKey(instanceAPublicEncKey, encrypted);
    (0, _instance.closeInstance)();
    (0, _chai.expect)(decrypted).to.be.not.null;
    (0, _chai.expect)(decrypted).to.deep.equal(messageUint8);
  });
});