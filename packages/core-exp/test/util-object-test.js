"use strict";

var _chai = require("chai");

var sinon = require("sinon");

var _microdataToObject = require("../lib/microdata-to-object");

var _objectToMicrodata = require("../lib/object-to-microdata");

var StorageUnversionedObjects = require("../lib/storage-unversioned-objects");

var CryptoHelpers = require("../lib/system/crypto-helpers");

var ObjectUtils = require("../lib/util/object");

var TestTypes = require("./_register-types");

const files = {};
const obj = {
  type: 'OneTest$ImapAccount',
  DUMMY: 42,
  email: 'hasenstein@yahoo.com',
  host: 'demo.somewhere.com',
  user: 'testuser',
  password: 'secret',
  port: 42
};
const testMicrodata = ['<span itemscope itemtype="http://refin.io/OneTest$Email">', '<span itemprop="messageID">dummy-123.123@dummy.com</span>', '<span itemprop="from" itemscope itemtype="http://refin.io/ReferenceToId">', '<span itemprop="idHash">' + '3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' + '</span>', '</span>', '<span itemprop="to" itemscope itemtype="http://refin.io/ReferenceToId">', '<span itemprop="idHash">' + '4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' + '</span>', '</span>', '<span itemprop="to" itemscope itemtype="http://refin.io/ReferenceToId">', '<span itemprop="idHash">' + '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' + '</span>', '</span>', '<span itemprop="date">Sat Apr 01 1910 10:38:38 GMT+0200 (Mitteleuropäische Sommerzeit)</span>', '<span itemprop="subject">UNIQUE SUBJECT MAKES THIS FILE UNIQUE f6932c2374dcae897b03e3702d71dde1ba2465bce592dba4083219b9aabbd320</span>', '<span itemprop="html">7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4</span>', '<span itemprop="text">0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>', '<span itemprop="attachment">7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71</span>', '<span itemprop="attachment">d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965</span>', '<span itemprop="rawEmail">59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95</span>', '</span>'].join('');
let testMicrodataHash;
const personMicrodata = ['<span itemscope itemtype="http://refin.io/Person">', '<span itemprop="email">winfried@mail.com</span>', '</span>'].join('');
const personIdMicrodata = ['<span data-id-object="true" itemscope itemtype="http://refin.io/Person">', '<span itemprop="email">winfried@mail.com</span>', '</span>'].join('');
let personIdHash;
describe('Object helpers tests', () => {
  before(async () => {
    sinon.stub(StorageUnversionedObjects, 'getObject').callsFake(hash => Promise.resolve((0, _microdataToObject.convertMicrodataToObject)(files[hash])));
    TestTypes.addTestTypes();
    testMicrodataHash = await CryptoHelpers.createCryptoHash(testMicrodata);
    const personHash = await CryptoHelpers.createCryptoHash(personMicrodata);
    personIdHash = await CryptoHelpers.createCryptoHash(personIdMicrodata);
    files[testMicrodataHash] = testMicrodata;
    files[personHash] = personMicrodata;
    (0, _chai.expect)(testMicrodataHash).to.equal('a3fd4c124670303aa6facf9e883d2a0abfee70bc96fb4044ac72991d47511900');
    (0, _chai.expect)(personIdHash).to.equal('b013e4f69fca15a3409ded3936eef8e6af1c4c2010b92a5d1eda21af830f9000');
  });
  it('calculateIdHashOfObj should create ID obj. different from one with only ID properties', async () => {
    const personObj = {
      type: 'Person',
      email: 'dummy@somewehre.org'
    };
    (0, _chai.expect)((await ObjectUtils.calculateIdHashOfObj(personObj))).to.not.equal((await ObjectUtils.calculateHashOfObj(personObj)));
  });
  it('calculateObjIdHash should create object ID', async () => {
    (0, _chai.expect)((await ObjectUtils.calculateIdHashOfObj(obj))).to.equal((await CryptoHelpers.createCryptoHash((0, _objectToMicrodata.convertObjToMicrodata)(obj, true))));
  });
  it('calculateIdHashOfObj should throw an error when given an imploded object', async () => {
    try {
      await ObjectUtils.calculateIdHashOfObj({
        type: 'Instance',
        name: 'Instance Name',
        ownerId: {
          type: 'Person',
          email: 'someone@somewhere.org'
        },
        recipe: [],
        module: []
      });
      (0, _chai.expect)(false, 'Function should have thrown an error').to.be.true;
    } catch (error) {
      (0, _chai.expect)(error, error).to.be.instanceof(TypeError);
      (0, _chai.expect)(error.message).to.include('Expected "ReferenceToId", got "Person"');
    }
  });
  it('calculateHashOfObj should throw an error when given an imploded object', async () => {
    try {
      await ObjectUtils.calculateHashOfObj({
        type: 'OneTest$Email',
        messageID: 'dummy-123.123@dummy.com',
        from: [{
          type: 'Person',
          email: 'Asomeone@somewhere.org'
        }],
        to: [{
          type: 'Person',
          email: 'Bsomeother@someother.com'
        }],
        subject: 'Imploded dummy email',
        date: 1438424218122
      });
      (0, _chai.expect)(false, 'Function should have thrown an error').to.be.true;
    } catch (error) {
      (0, _chai.expect)(error, error).to.be.instanceof(TypeError);
      (0, _chai.expect)(error.message).to.include('Expected "ReferenceToId", got "Person"');
    }
  });
  it('should create a read-only real-time tracking object of an object', () => {
    const o = {
      a: 1,
      b: true,
      c: [1, 2, 3],
      d: {
        foo: 'bar'
      },
      s: Symbol.for('test')
    };
    const trackingObj = ObjectUtils.createReadonlyTrackingObj(o);

    function readFn(key) {
      return () => trackingObj[key];
    }

    function writeFn(key) {
      return () => {
        trackingObj[key] = 'other';
      };
    }

    (0, _chai.expect)(trackingObj.a).to.equal(1);
    (0, _chai.expect)(trackingObj.b).to.equal(true);
    (0, _chai.expect)(readFn('c')).to.throw(Error, 'Access to "c" denied: Reference to a mutable object');
    (0, _chai.expect)(readFn('d')).to.throw(Error, 'Access to "d" denied: Reference to a mutable object');
    (0, _chai.expect)(trackingObj.s).to.equal(Symbol.for('test'));
    (0, _chai.expect)(writeFn('a')).to.throw(Error, 'Write access to "a" denied');
    (0, _chai.expect)(writeFn('b')).to.throw(Error, 'Write access to "b" denied');
    (0, _chai.expect)(writeFn('c')).to.throw(Error, 'Write access to "c" denied');
    (0, _chai.expect)(writeFn('d')).to.throw(Error, 'Write access to "d" denied');
    (0, _chai.expect)(writeFn('s')).to.throw(Error, 'Write access to "s" denied');
    o.a = 42;
    o.b = false;
    o.s = Symbol.for('other');
    (0, _chai.expect)(trackingObj.a).to.equal(42);
    (0, _chai.expect)(trackingObj.b).to.equal(false);
    (0, _chai.expect)(trackingObj.s).to.equal(Symbol.for('other'));
    o.a = [5, 6, 7];
    (0, _chai.expect)(readFn('a')).to.throw(Error, 'Access to "a" denied: Reference to a mutable object');
    o.a = 1;
    o.b = true;
    o.s = Symbol.for('test');
    const trackingObjWithReferences = ObjectUtils.createReadonlyTrackingObj(o, true);
    (0, _chai.expect)(trackingObjWithReferences).to.deep.equal(o);
    o.a = 123;
    o.b = 123;
    o.c = false;
    o.s = Symbol.for('luck');
    trackingObjWithReferences.d.newProp = 1;
    (0, _chai.expect)(trackingObjWithReferences).to.deep.equal(o);
  });
  after(() => {
    StorageUnversionedObjects.getObject.restore();
  });
});