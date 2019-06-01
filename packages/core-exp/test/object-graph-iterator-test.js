'use strict';

var _chai = require("chai");

var CryptoHelpers = require("../lib/system/crypto-helpers");

var ObjectUtils = require("../lib/util/object");

var Storage = require("../lib/storage");

var _objectGraphIterator = require("../lib/object-graph-iterator");

var StorageTestInit = require("./_storage-helpers");

var _logger = require("../lib/logger");

(0, _logger.start)({
  types: ['error']
});

async function createTestObjects(WriteStorage) {
  const o = {
    type: 'OneTest$VersionedReferenceTest',
    name: '',
    versionedRef: [],
    unversionedRef: [],
    idRef: []
  };
  const o111 = clone(o);
  o111.name = 'o111';
  const o11 = clone(o);
  o11.name = 'o11';
  o11.versionedRef = [{
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o111)
  }];
  o11.idRef = [{
    type: 'ReferenceToId',
    idHash: await ObjectUtils.calculateIdHashOfObj({
      type: 'OneTest$VersionedReferenceTest',
      name: 'o1'
    })
  }];
  const o12 = clone(o);
  o12.name = 'o12';
  const o1 = clone(o);
  o1.name = 'o1';
  o1.versionedRef = [{
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o11)
  }, {
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o12)
  }];
  const o21111 = clone(o);
  o21111.name = 'o21111';
  o21111.idRef = [{
    type: 'ReferenceToId',
    idHash: await ObjectUtils.calculateIdHashOfObj(o1)
  }];
  const o2111 = clone(o);
  o2111.name = 'o2111';
  o2111.versionedRef = [{
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o21111)
  }];
  o2111.idRef = [{
    type: 'ReferenceToId',
    idHash: await ObjectUtils.calculateIdHashOfObj(o2111)
  }];
  const o211 = clone(o);
  o211.name = 'o211';
  o211.versionedRef = [{
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o2111)
  }];
  const o21 = clone(o);
  o21.name = 'o21';
  o21.versionedRef = [{
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o211)
  }];
  const o22 = clone(o);
  o22.name = 'o22';
  const o23 = clone(o);
  o23.name = 'o23';
  o23.idRef = [{
    type: 'ReferenceToId',
    idHash: await ObjectUtils.calculateIdHashOfObj(o21111)
  }];
  const o24 = clone(o);
  o24.name = 'o24';
  o24.versionedRef = [{
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o1)
  }];
  o24.idRef = [{
    type: 'ReferenceToId',
    idHash: await ObjectUtils.calculateIdHashOfObj(o1)
  }];
  const o2 = clone(o);
  o2.name = 'o2';
  o2.versionedRef = [{
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o21)
  }, {
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o22)
  }, {
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o23)
  }, {
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o24)
  }];
  const o3111 = clone(o);
  o3111.name = 'o3111';
  const o3112 = clone(o);
  o3112.name = 'o3112';
  const o3113SemiOrphan = clone(o);
  o3113SemiOrphan.name = 'o3113-semiOrphan';
  const o311v1 = clone(o);
  o311v1.name = 'o311';
  o311v1.versionedRef = [{
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o3113SemiOrphan)
  }, {
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o3111)
  }, {
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o3112)
  }];
  const o311v2 = clone(o311v1);
  o311v2.versionedRef = [{
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o3111)
  }, {
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o3112)
  }];
  const o312 = clone(o);
  o312.name = 'o312';
  const o31 = clone(o);
  o31.name = 'o31';
  o31.versionedRef = [{
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o312)
  }];
  o31.idRef = [{
    type: 'ReferenceToId',
    idHash: await ObjectUtils.calculateIdHashOfObj(o2111)
  }, {
    type: 'ReferenceToId',
    idHash: await ObjectUtils.calculateIdHashOfObj(o311v1)
  }];
  const o3 = clone(o);
  o3.name = 'o3';
  o3.versionedRef = [{
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o31)
  }];
  const root = clone(o);
  root.name = 'root';
  root.versionedRef = [{
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o1)
  }, {
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o2)
  }, {
    type: 'Reference',
    hash: await ObjectUtils.calculateHashOfObj(o3)
  }];
  const objs = [o3113SemiOrphan, o3111, o3112, o312, o22, o111, o12, o311v1, o311v2, o21111, o2111, o211, o21, o23, o11, o1, o24, o2, o31, o3, root];
  const results = [];

  for (const oo of objs) {
    results.push((await WriteStorage.storeVersionedObject(oo)));
  }

  return results;
}

describe('Object graph iterator test', () => {
  const testObjsByName = new Map();
  const testObjsByHash = new Map();

  const getHash = (name, idx = 0) => {
    const objects = testObjsByName.get(name);
    return Array.isArray(objects) ? objects[idx].hash : null;
  };

  const getName = hash => testObjsByHash.get(hash);

  before(() => StorageTestInit.init());
  it('Should create test object graph', async () => {
    const moduleCode = '"use strict;"\n' + 'const {clone} = require(\'@one/util/clone-object.js\');\n' + 'const ObjectUtils = require(\'@one/util/object.js\');\n' + 'module.exports.createObjects = ' + (await createTestObjects.toString());
    const result = await StorageTestInit.createCodeModule('CreateTestObjects', moduleCode);
    (0, _chai.expect)(result.obj.type).to.equal('Module');
    (0, _chai.expect)(result.obj.name).to.equal('@module/CreateTestObjects');
    (0, _chai.expect)(result.obj.requires).to.deep.equal(['@one/util/clone-object.js', '@one/util/object.js']);
    (0, _chai.expect)(result.obj.code).to.deep.equal({
      type: 'ReferenceToClob',
      hash: await CryptoHelpers.createCryptoHash(moduleCode)
    });
    const planResults = await Storage.createManyObjectsThroughPurePlan({
      module: '@module/CreateTestObjects',
      versionMapPolicy: {
        '*': Storage.VERSION_UPDATES.NONE
      }
    });
    (0, _chai.expect)(planResults.length).to.equal(21);
    planResults.forEach(res => {
      const newItem = {
        hash: res.hash,
        idHash: res.idHash
      };
      const previousByNameEntry = testObjsByName.get(res.obj.name);

      if (Array.isArray(previousByNameEntry)) {
        previousByNameEntry.push(newItem);
      } else {
        testObjsByName.set(res.obj.name, [newItem]);
      }

      testObjsByHash.set(res.hash, res.obj.name);
    });
  });
  it('Should ignore duplicates and use all versions of versioned objects', async () => {
    const rootIdHash = await ObjectUtils.calculateIdHashOfObj({
      type: 'OneTest$VersionedReferenceTest',
      name: 'root'
    });
    const rootHash = await Storage.getHashByIdHash(rootIdHash);
    const seqBottomUp = [];
    const status1 = await (0, _objectGraphIterator.iterateGraphFromObject)(rootHash, ({
      hash,
      obj,
      links,
      path,
      hashesForIdReferences
    }) => {
      seqBottomUp.push([hash, path.map(h => getName(h)), hashesForIdReferences]);

      for (const h of links.references) {
        (0, _chai.expect)(seqBottomUp.findIndex(item => item[0] === h)).to.be.above(-1);
      }
    }, {
      topDown: false,
      idObjectsLatestOnly: false
    });
    (0, _chai.expect)(status1).to.be.true;
    const seqTopDown = [];
    const status2 = await (0, _objectGraphIterator.iterateGraphFromObject)(rootHash, ({
      hash,
      obj,
      path,
      hashesForIdReferences
    }) => {
      seqTopDown.push([hash, path.map(h => getName(h)), hashesForIdReferences]);
    }, {
      topDown: true,
      idObjectsLatestOnly: false
    });
    (0, _chai.expect)(status2).to.be.true;
    (0, _chai.expect)(seqBottomUp.length).to.equal(21);
    (0, _chai.expect)(seqBottomUp.map(([_hash, path, hashesForIdRefs]) => [path, hashesForIdRefs])).to.deep.equal([[['root', 'o1', 'o11', 'o111'], []], [['root', 'o1', 'o11'], [getHash('o1')]], [['root', 'o1', 'o12'], []], [['root', 'o1'], []], [['root', 'o2', 'o21', 'o211', 'o2111', 'o21111'], [getHash('o1')]], [['root', 'o2', 'o21', 'o211', 'o2111'], [getHash('o2111')]], [['root', 'o2', 'o21', 'o211'], []], [['root', 'o2', 'o21'], []], [['root', 'o2', 'o22'], []], [['root', 'o2', 'o23'], [getHash('o21111')]], [['root', 'o2', 'o24'], [getHash('o1')]], [['root', 'o2'], []], [['root', 'o3', 'o31', 'o312'], []], [['root', 'o3', 'o31', 'o311', 'o3113-semiOrphan'], []], [['root', 'o3', 'o31', 'o311', 'o3111'], []], [['root', 'o3', 'o31', 'o311', 'o3112'], []], [['root', 'o3', 'o31', 'o311'], []], [['root', 'o3', 'o31', 'o311'], []], [['root', 'o3', 'o31'], [getHash('o2111'), getHash('o311', 0), getHash('o311', 1)]], [['root', 'o3'], []], [['root'], []]]);
    (0, _chai.expect)(seqTopDown.length).to.equal(21);
    (0, _chai.expect)(seqTopDown.map(([_hash, path, hashesForIdRefs]) => [path, hashesForIdRefs])).to.deep.equal([[['root'], []], [['root', 'o1'], []], [['root', 'o1', 'o11'], [getHash('o1')]], [['root', 'o1', 'o11', 'o111'], []], [['root', 'o1', 'o12'], []], [['root', 'o2'], []], [['root', 'o2', 'o21'], []], [['root', 'o2', 'o21', 'o211'], []], [['root', 'o2', 'o21', 'o211', 'o2111'], [getHash('o2111')]], [['root', 'o2', 'o21', 'o211', 'o2111', 'o21111'], [getHash('o1')]], [['root', 'o2', 'o22'], []], [['root', 'o2', 'o23'], [getHash('o21111')]], [['root', 'o2', 'o24'], [getHash('o1')]], [['root', 'o3'], []], [['root', 'o3', 'o31'], [getHash('o2111'), getHash('o311', 0), getHash('o311', 1)]], [['root', 'o3', 'o31', 'o312'], []], [['root', 'o3', 'o31', 'o311'], []], [['root', 'o3', 'o31', 'o311', 'o3113-semiOrphan'], []], [['root', 'o3', 'o31', 'o311', 'o3111'], []], [['root', 'o3', 'o31', 'o311', 'o3112'], []], [['root', 'o3', 'o31', 'o311'], []]]);
  });
  it('Should ignore duplicates and use only the latest version of versioned objects', async () => {
    const idObj = {
      type: 'OneTest$VersionedReferenceTest',
      name: 'root'
    };
    const rootIdHash = await ObjectUtils.calculateIdHashOfObj(idObj);
    const rootHash = await Storage.getHashByIdHash(rootIdHash);
    const seqBottomUp = [];
    const status1 = await (0, _objectGraphIterator.iterateGraphFromObject)(rootHash, ({
      hash,
      obj,
      path
    }) => {
      seqBottomUp.push([hash, path.map(h => getName(h))]);
    }, {
      topDown: false,
      idObjectsLatestOnly: true
    });
    (0, _chai.expect)(status1).to.be.true;
    const seqTopDown = [];
    const status2 = await (0, _objectGraphIterator.iterateGraphFromObject)(rootHash, ({
      hash,
      obj,
      path
    }) => {
      seqTopDown.push([hash, path.map(h => getName(h))]);
    }, {
      topDown: true,
      idObjectsLatestOnly: true
    });
    (0, _chai.expect)(status2).to.be.true;
    (0, _chai.expect)(seqBottomUp.length).to.equal(19);
    (0, _chai.expect)(seqBottomUp).to.deep.equal([[getHash('o111'), ['root', 'o1', 'o11', 'o111']], [getHash('o11'), ['root', 'o1', 'o11']], [getHash('o12'), ['root', 'o1', 'o12']], [getHash('o1'), ['root', 'o1']], [getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111']], [getHash('o2111'), ['root', 'o2', 'o21', 'o211', 'o2111']], [getHash('o211'), ['root', 'o2', 'o21', 'o211']], [getHash('o21'), ['root', 'o2', 'o21']], [getHash('o22'), ['root', 'o2', 'o22']], [getHash('o23'), ['root', 'o2', 'o23']], [getHash('o24'), ['root', 'o2', 'o24']], [getHash('o2'), ['root', 'o2']], [getHash('o312'), ['root', 'o3', 'o31', 'o312']], [getHash('o3111'), ['root', 'o3', 'o31', 'o311', 'o3111']], [getHash('o3112'), ['root', 'o3', 'o31', 'o311', 'o3112']], [getHash('o311', 1), ['root', 'o3', 'o31', 'o311']], [getHash('o31'), ['root', 'o3', 'o31']], [getHash('o3'), ['root', 'o3']], [getHash('root'), ['root']]]);
    (0, _chai.expect)(seqTopDown.length).to.equal(19);
    (0, _chai.expect)(seqTopDown).to.deep.equal([[getHash('root'), ['root']], [getHash('o1'), ['root', 'o1']], [getHash('o11'), ['root', 'o1', 'o11']], [getHash('o111'), ['root', 'o1', 'o11', 'o111']], [getHash('o12'), ['root', 'o1', 'o12']], [getHash('o2'), ['root', 'o2']], [getHash('o21'), ['root', 'o2', 'o21']], [getHash('o211'), ['root', 'o2', 'o21', 'o211']], [getHash('o2111'), ['root', 'o2', 'o21', 'o211', 'o2111']], [getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111']], [getHash('o22'), ['root', 'o2', 'o22']], [getHash('o23'), ['root', 'o2', 'o23']], [getHash('o24'), ['root', 'o2', 'o24']], [getHash('o3'), ['root', 'o3']], [getHash('o31'), ['root', 'o3', 'o31']], [getHash('o312'), ['root', 'o3', 'o31', 'o312']], [getHash('o311', 1), ['root', 'o3', 'o31', 'o311']], [getHash('o3111'), ['root', 'o3', 'o31', 'o311', 'o3111']], [getHash('o3112'), ['root', 'o3', 'o31', 'o311', 'o3112']]]);
  });
  it('Should stop iteration with rejection when the callback function throws', async () => {
    const idObj = {
      type: 'OneTest$VersionedReferenceTest',
      name: 'root'
    };
    const rootIdHash = await ObjectUtils.calculateIdHashOfObj(idObj);
    const rootHash = await Storage.getHashByIdHash(rootIdHash);
    const seqBottomUp = [];
    let status;

    try {
      let count = 0;
      status = await (0, _objectGraphIterator.iterateGraphFromObject)(rootHash, ({
        hash,
        obj,
        path
      }) => {
        if (count === 10) {
          throw new Error('Stop after 10 iterations');
        }

        seqBottomUp.push(path.map(h => getName(h)));
        count += 1;
      }, {
        topDown: false,
        idObjectsLatestOnly: true
      });
    } catch (err) {
      (0, _chai.expect)(err).to.be.an.instanceof(Error);
      (0, _chai.expect)(err.name).to.equal('Error');
      (0, _chai.expect)(err.message).to.equal('Stop after 10 iterations');
    }

    (0, _chai.expect)(status).to.be.undefined;
    (0, _chai.expect)(seqBottomUp.length).to.equal(10);
    (0, _chai.expect)(seqBottomUp).to.deep.equal([['root', 'o1', 'o11', 'o111'], ['root', 'o1', 'o11'], ['root', 'o1', 'o12'], ['root', 'o1'], ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111'], ['root', 'o2', 'o21', 'o211', 'o2111'], ['root', 'o2', 'o21', 'o211'], ['root', 'o2', 'o21'], ['root', 'o2', 'o22'], ['root', 'o2', 'o23']]);
  });
  it('Should stop iteration without rejection using special Error name in callback', async () => {
    const idObj = {
      type: 'OneTest$VersionedReferenceTest',
      name: 'root'
    };
    const rootIdHash = await ObjectUtils.calculateIdHashOfObj(idObj);
    const rootHash = await Storage.getHashByIdHash(rootIdHash);
    const seqBottomUp = [];
    let status;

    try {
      let count = 0;
      status = await (0, _objectGraphIterator.iterateGraphFromObject)(rootHash, ({
        hash,
        obj,
        path
      }) => {
        if (count === 10) {
          const err = new Error();
          err.name = 'StopIteratorError';
          throw err;
        }

        seqBottomUp.push(path.map(h => getName(h)));
        count += 1;
      }, {
        topDown: false,
        idObjectsLatestOnly: true
      });
    } catch (err) {
      (0, _chai.expect)(true, err).to.equal(false);
    }

    (0, _chai.expect)(status).to.be.false;
    (0, _chai.expect)(seqBottomUp.length).to.equal(10);
    (0, _chai.expect)(seqBottomUp).to.deep.equal([['root', 'o1', 'o11', 'o111'], ['root', 'o1', 'o11'], ['root', 'o1', 'o12'], ['root', 'o1'], ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111'], ['root', 'o2', 'o21', 'o211', 'o2111'], ['root', 'o2', 'o21', 'o211'], ['root', 'o2', 'o21'], ['root', 'o2', 'o22'], ['root', 'o2', 'o23']]);
  });
  after(() => StorageTestInit.deleteTestDB());
});