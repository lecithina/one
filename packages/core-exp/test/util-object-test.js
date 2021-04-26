"use strict";

var _chai = require("chai");

var sinon = require("sinon");

var _microdataToObject = require("../lib/microdata-to-object");

var _objectToMicrodata = require("../lib/object-to-microdata");

var StorageUnversionedObjects = require("../lib/storage-unversioned-objects");

var CryptoHelpers = require("../lib/system/crypto-helpers");

var _object = require("../lib/util/object");

var _registerTypes = require("./_register-types");

const files = {};
const imapAcctObj = {
  $type$: 'OneTest$ImapAccount',
  DUMMY: 42,
  email: 'hasenstein@yahoo.com',
  host: 'demo.somewhere.com',
  user: 'testuser',
  password: 'fcfbfb1301e2cd426744d8d8f81794547f9225371b8c4e122ecea1596b441d81',
  port: 42
};
const testMicrodata = ['<span itemscope itemtype="//refin.io/OneTest$Email">', '<span itemprop="messageID">dummy-123.123@dummy.com</span>', '<a itemprop="from" data-type="obj"' + ' href="3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a">' + '3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' + '</a>', '<a itemprop="to" data-type="obj"' + ' href="4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a">' + '4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' + '</a>', '<a itemprop="to" data-type="obj"' + ' href="0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a">' + '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' + '</a>', '<span itemprop="date">Sat Apr 01 1910 10:38:38 GMT+0200 (Mitteleuropäische Sommerzeit)</span>', '<span itemprop="subject">UNIQUE SUBJECT MAKES THIS FILE UNIQUE f6932c2374dcae897b03e3702d71dde1ba2465bce592dba4083219b9aabbd320</span>', '<a itemprop="html" data-type="clob" href="7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4">' + '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4' + '</a>', '<a itemprop="text" data-type="blob" href="0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a">' + '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' + '</a>', '<a itemprop="attachment" data-type="blob" href="7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71">' + '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71' + '</a>', '<a itemprop="attachment" data-type="blob" href="d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965">' + 'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965' + '</a>', '<a itemprop="rawEmail" data-type="blob" href="59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95">' + '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' + '</a>', '</span>'].join('');
let testMicrodataHash;
const personMicrodata = ['<span itemscope itemtype="//refin.io/Person">', '<span itemprop="email">winfried@mail.com</span>', '</span>'].join('');
let personHash;
describe('Object helpers tests', () => {
  before(async () => {
    sinon.stub(StorageUnversionedObjects, 'getObject').callsFake(hash => Promise.resolve((0, _microdataToObject.convertMicrodataToObject)(files[hash])));
    (0, _registerTypes.addTestTypes)();
    testMicrodataHash = await CryptoHelpers.createCryptoHash(testMicrodata);
    personHash = await CryptoHelpers.createCryptoHash(personMicrodata);
    files[testMicrodataHash] = testMicrodata;
    files[personHash] = personMicrodata;
    (0, _chai.expect)(testMicrodataHash).to.equal('a78c61c511e6362ec21cbf56c414a066722b520b6bfe33597b538f50ffc0193b');
    (0, _chai.expect)(personHash).to.equal('c829eef3ecc94adcac540a215382b412f93bb5d9df157ffd49f961e694aea74b');
  });
  it('calculateIdHashOfObj should create ID obj. different from one with only ID properties', async () => {
    const emailObj = {
      $type$: 'OneTest$Email',
      messageID: 'randomMsgId@email',
      date: Date.now(),
      subject: 'Subject line'
    };
    (0, _chai.expect)(await (0, _object.calculateIdHashOfObj)(emailObj)).to.not.equal(await (0, _object.calculateHashOfObj)(emailObj));
  });
  it('calculateObjIdHash should create object ID', async () => {
    (0, _chai.expect)(await (0, _object.calculateIdHashOfObj)(imapAcctObj)).to.equal(await CryptoHelpers.createCryptoHash((0, _objectToMicrodata.convertObjToIdMicrodata)(imapAcctObj)));
  });
  it('calculateIdHashOfObj should throw an error when given an imploded object', async () => {
    try {
      await (0, _object.calculateIdHashOfObj)({
        $type$: 'Instance',
        name: 'Instance Name',
        owner: {
          $type$: 'Person',
          email: 'someone@somewhere.org'
        },
        recipe: [],
        module: []
      });
      (0, _chai.expect)(false, 'Function should have thrown an error').to.be.true;
    } catch (error) {
      (0, _chai.expect)(error, error).to.be.instanceof(Error);
      (0, _chai.expect)(error.message).to.include('O2M-CBAS0: Value for hash-link itemprop "owner" should be SHA-256 hash');
    }
  });
  it('calculateHashOfObj should throw an error when given an imploded object', async () => {
    try {
      await (0, _object.calculateHashOfObj)({
        $type$: 'OneTest$Email',
        messageID: 'dummy-123.123@dummy.com',
        from: [{
          $type$: 'Person',
          email: 'Asomeone@somewhere.org'
        }],
        to: [{
          $type$: 'Person',
          email: 'Bsomeother@someother.com'
        }],
        subject: 'Imploded dummy email',
        date: 1438424218122
      });
      (0, _chai.expect)(false, 'Function should have thrown an error').to.be.true;
    } catch (error) {
      (0, _chai.expect)(error, error).to.be.instanceof(Error);
      (0, _chai.expect)(error.message).to.include('O2M-CBAS0: Value for hash-link itemprop "from" should be SHA-256 hash');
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
    const trackingObj = (0, _object.createReadonlyTrackingObj)(o);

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
    const trackingObjWithReferences = (0, _object.createReadonlyTrackingObj)(o, true);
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