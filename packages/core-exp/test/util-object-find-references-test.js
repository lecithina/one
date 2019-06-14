"use strict";

var _chai = require("chai");

var sinon = require("sinon");

var _microdataToObject = require("../lib/microdata-to-object");

var StorageUnversionedObjects = require("../lib/storage-unversioned-objects");

var CryptoHelpers = require("../lib/system/crypto-helpers");

var ObjectFindReferences = require("../lib/util/object-find-links");

var _typeChecks = require("../lib/util/type-checks");

var TestTypes = require("./_register-types");

const files = {};
const testMicrodata = ['<span itemscope itemtype="http://refin.io/OneTest$Email">', '<span itemprop="messageID">dummy-123.123@dummy.com</span>', '<span itemprop="from" itemscope itemtype="http://refin.io/ReferenceToId">', '<a itemprop="idHash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' + 'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' + '</a>', '</span>', '<span itemprop="to" itemscope itemtype="http://refin.io/ReferenceToId">', '<a itemprop="idHash" href="1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' + '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' + '</a>', '</span>', '<span itemprop="to" itemscope itemtype="http://refin.io/ReferenceToId">', '<a itemprop="idHash" href="aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208">' + 'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208' + '</a>', '</span>', '<span itemprop="date">1438418318000</span>', '<span itemprop="subject">Zwei Anhänge</span>', '<span itemprop="html" itemscope itemtype="http://refin.io/ReferenceToClob">', '<a itemprop="hash" href="7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4">' + '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4' + '</a>', '</span>', '<span itemprop="text" itemscope itemtype="http://refin.io/ReferenceToBlob">', '<a itemprop="hash" href="0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a">' + '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' + '</a>', '</span>', '<span itemprop="attachment" itemscope itemtype="http://refin.io/ReferenceToBlob">', '<a itemprop="hash" href="7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71">' + '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71' + '</a>', '</span>', '<span itemprop="attachment" itemscope itemtype="http://refin.io/ReferenceToBlob">', '<a itemprop="hash" href="d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965">' + 'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965' + '</a>', '</span>', '<span itemprop="rawEmail" itemscope itemtype="http://refin.io/ReferenceToBlob">', '<a itemprop="hash" href="59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95">' + '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' + '</a>', '</span>', '</span>'].join('');
let testMicrodataHash;
const refTestObj = {
  type: 'OneTest$ReferenceTest',
  versionedRef: [{
    type: 'Reference',
    hash: (0, _typeChecks.ensureHash)('96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544')
  }],
  unversionedRef: [{
    type: 'Reference',
    hash: (0, _typeChecks.ensureHash)('63458d0ffd052c2dae1283a86f443be67ffc55544382d4c5cc28946c5725d0d1')
  }, {
    type: 'Reference',
    hash: (0, _typeChecks.ensureHash)('b434d5c0b11d867a54a14d50e3ec476e3e806d4b133f1a96deed518af853b784')
  }, {
    type: 'Reference',
    hash: (0, _typeChecks.ensureHash)('5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e')
  }],
  idRef: [{
    type: 'ReferenceToId',
    idHash: (0, _typeChecks.ensureHash)('7097aa8204cd91f066331795ec33fc0d837ab72ff75e5f9b949927f12e34b1e3')
  }, {
    type: 'ReferenceToId',
    idHash: (0, _typeChecks.ensureHash)('51bb2ec3a48532dbf8922cc73b10638c2698783eee4ee9cb081328093b09fb45')
  }],
  clob: [{
    type: 'ReferenceToClob',
    hash: (0, _typeChecks.ensureHash)('f146357922940cac14f7d7854d7644785d4b30d570e4b1e74bfe08b09b0f80f6')
  }, {
    type: 'ReferenceToClob',
    hash: (0, _typeChecks.ensureHash)('8a00bb61caa1a995d45fa82f8061af9e1c6daf384e46e43166b6876fd6d25219')
  }],
  blob: [{
    type: 'ReferenceToBlob',
    hash: (0, _typeChecks.ensureHash)('4a2094ab1418294f1856e63f77e63d867b1f938e8c5e25129dc50b15f3807803')
  }, {
    type: 'ReferenceToBlob',
    hash: (0, _typeChecks.ensureHash)('7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71')
  }, {
    type: 'ReferenceToBlob',
    hash: (0, _typeChecks.ensureHash)('d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965')
  }]
};
describe('Object find references tests', () => {
  before(async () => {
    sinon.stub(StorageUnversionedObjects, 'getObject').callsFake(hash => Promise.resolve((0, _microdataToObject.convertMicrodataToObject)(files[hash])));
    TestTypes.addTestTypes();
    testMicrodataHash = await CryptoHelpers.createCryptoHash(testMicrodata);
    files[testMicrodataHash] = testMicrodata;
  });
  it('should find all links in a OneTest$ReferenceTest object', () => {
    (0, _chai.expect)(ObjectFindReferences.findLinkedHashesInObject(refTestObj)).to.deep.equal({
      references: [(0, _typeChecks.ensureHash)('96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544'), (0, _typeChecks.ensureHash)('63458d0ffd052c2dae1283a86f443be67ffc55544382d4c5cc28946c5725d0d1'), (0, _typeChecks.ensureHash)('b434d5c0b11d867a54a14d50e3ec476e3e806d4b133f1a96deed518af853b784'), (0, _typeChecks.ensureHash)('5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e')],
      idReferences: [(0, _typeChecks.ensureHash)('7097aa8204cd91f066331795ec33fc0d837ab72ff75e5f9b949927f12e34b1e3'), (0, _typeChecks.ensureHash)('51bb2ec3a48532dbf8922cc73b10638c2698783eee4ee9cb081328093b09fb45')],
      blobs: [(0, _typeChecks.ensureHash)('4a2094ab1418294f1856e63f77e63d867b1f938e8c5e25129dc50b15f3807803'), (0, _typeChecks.ensureHash)('7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71'), (0, _typeChecks.ensureHash)('d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965')],
      clobs: [(0, _typeChecks.ensureHash)('f146357922940cac14f7d7854d7644785d4b30d570e4b1e74bfe08b09b0f80f6'), (0, _typeChecks.ensureHash)('8a00bb61caa1a995d45fa82f8061af9e1c6daf384e46e43166b6876fd6d25219')]
    });
  });
  it('should find all links in a Plan object', () => {
    (0, _chai.expect)(ObjectFindReferences.findLinkedHashesInObject({
      type: 'Plan',
      parameters: '',
      moduleName: 'nothing',
      startTime: 1522098919543,
      endTime: 1522098919575,
      child: [],
      object: [{
        reference: {
          type: 'Reference',
          hash: (0, _typeChecks.ensureHash)('96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544')
        },
        type: 'Person',
        status: 'new',
        timestamp: 1522098919563
      }, {
        reference: {
          type: 'Reference',
          hash: (0, _typeChecks.ensureHash)('5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e')
        },
        type: 'OneTest$KeyValueMap',
        status: 'new'
      }, {
        reference: {
          type: 'Reference',
          hash: (0, _typeChecks.ensureHash)('d16431b5e357d403df5c0721810745f962fa0cc23d52f225bd2072f31b6a0e1b')
        },
        type: 'OneTest$ReferenceTest',
        status: 'new'
      }],
      clob: [{
        reference: {
          type: 'ReferenceToClob',
          hash: (0, _typeChecks.ensureHash)('123456789012345678901234567890f962fa0cc23d52f225bd2072f31b6a0e1b')
        },
        status: 'new'
      }],
      blob: [{
        reference: {
          type: 'ReferenceToBlob',
          hash: (0, _typeChecks.ensureHash)('1962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890')
        },
        status: 'new'
      }, {
        reference: {
          type: 'ReferenceToBlob',
          hash: (0, _typeChecks.ensureHash)('2962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890')
        },
        status: 'new'
      }, {
        reference: {
          type: 'ReferenceToBlob',
          hash: (0, _typeChecks.ensureHash)('3962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890')
        },
        status: 'new'
      }],
      errors: [],
      returns: [(0, _typeChecks.ensureHash)('96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544')]
    })).to.deep.equal({
      references: [(0, _typeChecks.ensureHash)('96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544'), (0, _typeChecks.ensureHash)('5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e'), (0, _typeChecks.ensureHash)('d16431b5e357d403df5c0721810745f962fa0cc23d52f225bd2072f31b6a0e1b')],
      idReferences: [],
      blobs: [(0, _typeChecks.ensureHash)('1962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890'), (0, _typeChecks.ensureHash)('2962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890'), (0, _typeChecks.ensureHash)('3962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890')],
      clobs: [(0, _typeChecks.ensureHash)('123456789012345678901234567890f962fa0cc23d52f225bd2072f31b6a0e1b')]
    });
  });
  it('should extract Reference objects from OneTest$Email object', async () => {
    const obj = await StorageUnversionedObjects.getObject(testMicrodataHash);
    const allLinks = ObjectFindReferences.findLinkedHashesInObject(obj);
    (0, _chai.expect)(allLinks.idReferences).to.deep.equal([(0, _typeChecks.ensureHash)('cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184'), (0, _typeChecks.ensureHash)('1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184'), (0, _typeChecks.ensureHash)('aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208')]);
  });
  after(() => {
    StorageUnversionedObjects.getObject.restore();
  });
});