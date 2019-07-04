"use strict";

var _chai = require("chai");

var MicrodataToIdHash = require("../lib/microdata-to-id-hash");

var _storage = require("../lib/storage");

var CryptoHelpers = require("../lib/system/crypto-helpers");

var ObjectUtils = require("../lib/util/object");

var StorageTestInit = require("./_storage-helpers");

async function fn(WriteStorage) {
  const p1 = await WriteStorage.storeVersionedObject({
    type: 'Person',
    email: 'Asomeone@somewhere.org'
  });
  const p2 = await WriteStorage.storeVersionedObject({
    type: 'Person',
    email: 'Bsomeother@someother.com'
  });
  const p3 = await WriteStorage.storeVersionedObject({
    type: 'Person',
    email: 'Cyetanother@somewhereelse.com'
  });
  const v1 = await WriteStorage.storeVersionedObject({
    type: 'OneTest$Email',
    messageID: 'dummy-123.123@dummy.com',
    from: [{
      type: 'ReferenceToId',
      idHash: p1.idHash
    }],
    to: [{
      type: 'ReferenceToId',
      idHash: p2.idHash
    }, {
      type: 'ReferenceToId',
      idHash: p3.idHash
    }],
    subject: 'Dummy email',
    date: 1438418318011
  });
  const v2 = await WriteStorage.storeVersionedObject({
    type: 'Instance',
    name: 'Instance Name',
    ownerId: {
      type: 'ReferenceToId',
      idHash: p1.idHash
    },
    recipe: [],
    module: []
  });
  const v3 = await WriteStorage.storeVersionedObject({
    type: 'OneTest$TestVersioned',
    id: ['id item 1', 'id item 2', 'id item 3'],
    data: ['item 1', 'item 2', 'item 3']
  });
  const r1 = await WriteStorage.storeVersionedObject({
    type: 'OneTest$VersionedReferenceTest',
    name: 'Test',
    versionedRef: [{
      type: 'Reference',
      hash: p1.hash
    }, {
      type: 'Reference',
      hash: p2.hash
    }, {
      type: 'Reference',
      hash: p3.hash
    }]
  });
  const nestedIdPropName1 = await WriteStorage.storeVersionedObject({
    type: 'OneTest$IdPropNestedNames',
    propertyName: ['something', 'something two'],
    otherName: 'something else',
    nested: [{
      nestedItem: 'foo',
      propertyName: 'name1'
    }],
    thirdIdProp: ['nothing', 'more nothing']
  });
  const nestedIdPropName2 = await WriteStorage.storeVersionedObject({
    type: 'OneTest$IdPropNestedNames',
    propertyName: ['something'],
    otherName: 'something else',
    nested: [{
      nestedItem: 'foo',
      propertyName: 'name1'
    }],
    thirdIdProp: ['nothing']
  });
  const u1 = await WriteStorage.storeUnversionedObject({
    type: 'OneTest$TestUnversioned',
    data: ['Lorem ipsum...']
  });
  return [p1, p2, p3, v1, v2, v3, r1, nestedIdPropName1, nestedIdPropName2, u1];
}

describe('Microdata to ID-hash tests', () => {
  let testObjs;
  before(async () => {
    await StorageTestInit.init();
    const moduleCode = `'use strict;'
            module.exports.createObjects = ${fn.toString()}`;
    const codeCreationResult = await StorageTestInit.createCodeModule('TestObjsCreation', moduleCode);
    (0, _chai.expect)(codeCreationResult.obj.type).to.equal('Module');
    (0, _chai.expect)(codeCreationResult.obj.name).to.equal('@module/TestObjsCreation');
    (0, _chai.expect)(codeCreationResult.obj.requires.length).to.equal(0);
    (0, _chai.expect)(codeCreationResult.obj.code).to.deep.equal({
      type: 'ReferenceToClob',
      hash: await CryptoHelpers.createCryptoHash(moduleCode)
    });
    testObjs = await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@module/TestObjsCreation',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE
      }
    });
  });
  it('should convert object microdata to ID representation and calculate the ID hash', async () => {
    const idHashOrig = [];
    const idHashToTest = [];

    for (let i = 0; i < testObjs.length - 1; i++) {
      idHashOrig[i] = await ObjectUtils.calculateIdHashOfObj(testObjs[i].obj);
      idHashToTest[i] = await MicrodataToIdHash.calculateIdHash(testObjs[i].hash);
    }

    (0, _chai.expect)(idHashToTest).to.deep.equal(idHashOrig);
  });
  it('should return undefined for unversioned objects', async () => {
    const idHash1 = await MicrodataToIdHash.calculateIdHash(testObjs[testObjs.length - 1].hash);
    (0, _chai.expect)(idHash1).to.be.undefined;
  });
  it.skip('should throw an error when used on imploded objects', async () => {
    const imploded = ['<span itemscope itemtype="http://refin.io/OneTest$IdPropIsReference">', '<span itemprop="id1" itemscope itemtype="http://refin.io/Person">', '<span itemprop="email">Asomeone@somewhere.org</span>', '</span>', '<span itemprop="id2">', '<span itemprop="inner" itemscope itemtype="http://refin.io/Reference">', '<a itemprop="hash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">', 'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184', '</a>', '</span>', '</span>', '<span itemprop="data">Random data</span>', '<span itemprop="data">More random data</span>', '</span>'].join('');

    try {
      await MicrodataToIdHash.extractIdObject(imploded);
      (0, _chai.expect)(false, 'Function should have thrown an error').to.be.true;
    } catch (error) {
      (0, _chai.expect)(error, error).to.be.instanceof(TypeError);
      (0, _chai.expect)(error.message).to.equal('Boo!');
    }
  });
  it.skip('should throw an error when used on imploded objects with nested ID property', async () => {
    const imploded = ['<span itemscope itemtype="http://refin.io/OneTest$IdPropIsReference">', '<span itemprop="id1" itemscope itemtype="http://refin.io/Reference">', '<a itemprop="hash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">', 'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184', '</a>', '</span>', '<span itemprop="id2">', '<span itemprop="inner" itemscope itemtype="http://refin.io/Person">', '<span itemprop="email">Asomeone@somewhere.org</span>', '</span>', '</span>', '<span itemprop="data">Random data</span>', '<span itemprop="data">More random data</span>', '</span>'].join('');

    try {
      await MicrodataToIdHash.extractIdObject(imploded);
      (0, _chai.expect)(false, 'Function should have thrown an error').to.be.true;
    } catch (error) {
      (0, _chai.expect)(error, error).to.be.instanceof(TypeError);
      (0, _chai.expect)(error.message).to.equal('Boo!');
    }
  });
  after(() => StorageTestInit.deleteTestDB());
});