"use strict";

var _chai = require("chai");

var _logger = require("../lib/logger");

var _microdataToObject = require("../lib/microdata-to-object");

var _objectRecipes = require("../lib/object-recipes");

var _planHash = require("../lib/plan-hash");

var ReverseMapQuery = require("../lib/reverse-map-query");

var _storage = require("../lib/storage");

var StorageBaseCommon = require("../lib/storage-base-common");

var CryptoHelpers = require("../lib/system/crypto-helpers");

var StorageBase = require("../lib/system/storage-base");

var StorageTestInit = require("./_storage-helpers");

(0, _logger.start)({
  types: ['error']
});

function createRefObj(o) {
  return {
    type: 'Reference',
    hash: o.hash
  };
}

const identity = {
  module: '@one/identity',
  versionMapPolicy: {
    Person: _storage.VERSION_UPDATES.NONE
  }
};

async function fn(WriteStorage) {
  const kvMap = await WriteStorage.storeUnversionedObject({
    type: 'OneTest$KeyValueMap',
    name: 'Demo Map',
    keyJsType: 'string',
    valueJsType: 'string',
    item: [{
      key: 'key 1',
      value: ['value 1']
    }, {
      key: 'key 2',
      value: ['value 2']
    }, {
      key: 'key 3',
      value: ['value 3']
    }]
  });
  const versionedObj = {
    type: 'Person',
    email: 'reference-test@plan.com',
    name: 'Mr. Reference Test'
  };
  const person = await WriteStorage.storeVersionedObject(versionedObj);
  const clobResult = await WriteStorage.storeUTF8Clob(`
<h2>5.3 Somatosensory Neurons have Receptive Fields</h2>h2>

<p>Each subcortical somatosensory neuron responds to modality-specific stimuli applied to a specific
region of the body or face.</p>

<p>For example, an axon in the medial lemniscus (i.e., the fiber tract) that responds to tactile
stimulation of the right index finger pad will not respond to tactile stimulation of any other
area in the hand, body or face. The stimulated area producing the response is called the neuron’s
receptive field (Figure 5.3). The neuron’s receptive field can also be defined anatomically as
that area of the sense organ (i.e., skin, muscles or joints) innervated directly or indirectly by
the neuron. Consequently, a somatosensory neuron can be described to channel information about
stimulus location - as well as stimulus modality. Furthermore, the size of a neuron’s receptive
field is related to the body area innervated/represented. The receptive fields of neurons
innervating/representing the finger pads, lips, and tongue are the smallest, whereas those of
neurons innervating/representing the shoulders, back and legs are the largest. For greater
accuracy in locating the point of stimulus contact or movement, smaller cutaneous receptive fields
are required. For fine motor control, as in playing the piano or speaking, small proprioceptive
receptive fields are required.</p>

`.repeat(4));
  const blob1Stream = WriteStorage.createFileWriteStream();
  blob1Stream.promise.catch(err => console.log(err));

  for (let i = 1; i < 2; i++) {
    const uint8Array = new Uint8Array(256);

    for (let j = 0; j < uint8Array.byteLength; j++) {
      uint8Array[j] = i * j % 255;
    }

    blob1Stream.write(uint8Array.buffer);
  }

  const blob1Result = await blob1Stream.end();
  const blob2Stream = WriteStorage.createFileWriteStream();
  blob2Stream.promise.catch(err => console.log(err));
  const uint8Array = new Uint8Array(256);

  for (let j = 0; j < uint8Array.byteLength; j++) {
    uint8Array[j] = j * j % 255;
  }

  blob2Stream.write(uint8Array.buffer);
  const blob2Result = await blob2Stream.end();
  const refParent = await WriteStorage.storeUnversionedObject({
    type: 'OneTest$ReferenceTest',
    versionedRef: [{
      type: 'Reference',
      hash: person.hash
    }],
    unversionedRef: [{
      type: 'Reference',
      hash: kvMap.hash
    }],
    idRef: [{
      type: 'ReferenceToId',
      idHash: person.idHash
    }],
    clob: [{
      type: 'ReferenceToClob',
      hash: clobResult.hash
    }],
    blob: [{
      type: 'ReferenceToBlob',
      hash: blob1Result.hash
    }, {
      type: 'ReferenceToBlob',
      hash: blob2Result.hash
    }]
  });
  return [kvMap, person, refParent];
}

describe('Storage reverse map test', () => {
  before(() => StorageTestInit.init());
  it('should create cross-referencing versioned and unversioned objects and reverse maps"', async () => {
    const moduleCodeForReferenceTestPlan = `'use strict;'
            module.exports.createObjects = ${fn.toString()}`;
    const codeCreationResult = await StorageTestInit.createCodeModule('ReferenceTestPlan', moduleCodeForReferenceTestPlan);
    (0, _chai.expect)(codeCreationResult.obj.type).to.equal('Module');
    (0, _chai.expect)(codeCreationResult.obj.name).to.equal('@module/ReferenceTestPlan');
    (0, _chai.expect)(codeCreationResult.obj.requires.length).to.equal(0);
    (0, _chai.expect)(codeCreationResult.obj.code).to.deep.equal({
      type: 'ReferenceToClob',
      hash: await CryptoHelpers.createCryptoHash(moduleCodeForReferenceTestPlan)
    });
    const filesBeforePlan = new Set((await StorageBase.listAllObjectHashes()));
    const versionMapFilesBeforePlan = new Set((await StorageBase.listAllIdHashes()));
    const reverseMapFilesBeforePlan = new Set((await StorageBase.listAllReverseMapNames()));
    const [kvMap,, refParent] = await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@module/ReferenceTestPlan',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE
      }
    });
    const filesAfterPlan = await (async () => {
      const s = new Set((await StorageBase.listAllObjectHashes()));
      filesBeforePlan.forEach(file => s.delete(file));
      return Array.from(s);
    })();
    const versionMapFilesAfterPlan = await (async () => {
      const s = new Set((await StorageBase.listAllIdHashes()));
      versionMapFilesBeforePlan.forEach(file => s.delete(file));
      return Array.from(s);
    })();
    const reverseMapFilesAfterPlan = await (async () => {
      const s = new Set((await StorageBase.listAllReverseMapNames()));
      reverseMapFilesBeforePlan.forEach(file => s.delete(file));
      return Array.from(s);
    })();
    const actualObjects = new Map((await Promise.all(filesAfterPlan.map(async file => {
      try {
        return await StorageBase.readUTF8TextFile(file);
      } catch (err) {
        if (err.message.startsWith('Requested file is not a string')) {
          return StorageBaseCommon.readBlobAsArrayBuffer(file);
        }

        throw err;
      }
    }))).map((obj, index) => [filesAfterPlan[index], obj]));
    const actualVersionMaps = new Map((await Promise.all(versionMapFilesAfterPlan.map(file => StorageBase.readUTF8TextFile(file, 'version-maps')))).map((obj, index) => [versionMapFilesAfterPlan[index], obj]));
    const actualReverseMaps = new Map((await Promise.all(reverseMapFilesAfterPlan.map(file => StorageBase.readUTF8TextFile(file, 'reverse-maps')))).map((obj, index) => [reverseMapFilesAfterPlan[index], obj]));
    const [idx1, idx2] = refParent.obj.blob[0].hash < refParent.obj.blob[1].hash ? [0, 1] : [1, 0];
    const expectedPlanObjHash = await (0, _planHash.calculatePlanHash)({
      type: 'Plan',
      parameters: '[]',
      moduleName: '@module/ReferenceTestPlan',
      moduleHash: {
        type: 'Reference',
        hash: codeCreationResult.hash
      }
    });
    const expectedKeyValueMapObj = '<span itemscope itemtype="http://refin.io/OneTest$KeyValueMap">' + '<span itemprop="name">Demo Map</span>' + '<span itemprop="keyJsType">string</span>' + '<span itemprop="valueJsType">string</span>' + '<span itemprop="item">' + '<span itemprop="key">key 1</span>' + '<span itemprop="value">value 1</span>' + '</span>' + '<span itemprop="item">' + '<span itemprop="key">key 2</span>' + '<span itemprop="value">value 2</span>' + '</span>' + '<span itemprop="item">' + '<span itemprop="key">key 3</span>' + '<span itemprop="value">value 3</span>' + '</span>' + '</span>';
    const expectedKeyValueMapObjHash = await CryptoHelpers.createCryptoHash(expectedKeyValueMapObj);
    (0, _chai.expect)(actualObjects.get(expectedKeyValueMapObjHash)).to.equal(expectedKeyValueMapObj);
    actualObjects.delete(expectedKeyValueMapObjHash);
    const expectedPersonObj = '<span itemscope itemtype="http://refin.io/Person">' + '<span itemprop="email">reference-test@plan.com</span>' + '<span itemprop="name">Mr. Reference Test</span>' + '</span>';
    const expectedPersonObjHash = await CryptoHelpers.createCryptoHash(expectedPersonObj);
    (0, _chai.expect)(actualObjects.get(expectedPersonObjHash)).to.equal(expectedPersonObj);
    actualObjects.delete(expectedPersonObjHash);
    const expectedPersonIdHash = await CryptoHelpers.createCryptoHash('<span data-id-object="true" itemscope itemtype="http://refin.io/Person">' + '<span itemprop="email">reference-test@plan.com</span>' + '</span>');
    const expectedPersonVersionMapObj = expectedPlanObjHash + ',' + expectedPersonObjHash + '\n';
    (0, _chai.expect)(actualVersionMaps.get(expectedPersonIdHash).substr(17)).to.equal(expectedPersonVersionMapObj);
    actualVersionMaps.delete(expectedPersonIdHash);
    const expectedReferenceTestObj = '<span itemscope itemtype="http://refin.io/OneTest$ReferenceTest">' + '<span itemprop="versionedRef" itemscope itemtype="http://refin.io/Reference">' + '<a itemprop="hash" href="' + expectedPersonObjHash + '">' + expectedPersonObjHash + '</a>' + '</span>' + '<span itemprop="unversionedRef" itemscope itemtype="http://refin.io/Reference">' + '<a itemprop="hash" href="' + expectedKeyValueMapObjHash + '">' + expectedKeyValueMapObjHash + '</a>' + '</span>' + '<span itemprop="idRef" itemscope itemtype="http://refin.io/ReferenceToId">' + '<a itemprop="idHash" href="' + expectedPersonIdHash + '">' + expectedPersonIdHash + '</a>' + '</span>' + '<span itemprop="clob" itemscope itemtype="http://refin.io/ReferenceToClob">' + '<a itemprop="hash" href="' + refParent.obj.clob[0].hash + '">' + refParent.obj.clob[0].hash + '</a>' + '</span>' + '<span itemprop="blob" itemscope itemtype="http://refin.io/ReferenceToBlob">' + '<a itemprop="hash" href="' + refParent.obj.blob[idx1].hash + '">' + refParent.obj.blob[idx1].hash + '</a>' + '</span>' + '<span itemprop="blob" itemscope itemtype="http://refin.io/ReferenceToBlob">' + '<a itemprop="hash" href="' + refParent.obj.blob[idx2].hash + '">' + refParent.obj.blob[idx2].hash + '</a>' + '</span>' + '</span>';
    const expectedReferenceTestObjHash = await CryptoHelpers.createCryptoHash(expectedReferenceTestObj);
    (0, _chai.expect)(actualObjects.get(expectedReferenceTestObjHash)).to.equal(expectedReferenceTestObj);

    if (!actualObjects.delete(expectedReferenceTestObjHash)) {
      console.log('Could not delete expectedReferenceTestObjHash');
    }

    (0, _chai.expect)(actualObjects.get(refParent.obj.clob[0].hash)).to.equal((await StorageBase.readUTF8TextFile(refParent.obj.clob[0].hash)));

    if (!actualObjects.delete(refParent.obj.clob[0].hash)) {
      console.log('Could not delete CLOB');
    }

    if (!actualObjects.delete(refParent.obj.blob[0].hash)) {
      console.log('Could not delete BLOB0');
    }

    if (!actualObjects.delete(refParent.obj.blob[1].hash)) {
      console.log('Could not delete BLOB1');
    }

    const expectedReverseMap1Obj = expectedPersonIdHash + ',,' + expectedReferenceTestObjHash + '\n' + expectedPersonObjHash + ',,' + expectedReferenceTestObjHash + '\n';
    const expectedReverseMap1ObjHash = expectedPersonIdHash + '.I.to.OneTest$ReferenceTest';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap1ObjHash)).to.equal(expectedReverseMap1Obj);
    actualReverseMaps.delete(expectedReverseMap1ObjHash);
    const expectedReverseMap2Obj = expectedKeyValueMapObjHash + ',,' + expectedReferenceTestObjHash + '\n';
    const expectedReverseMap2ObjHash = expectedKeyValueMapObjHash + '.H.to.OneTest$ReferenceTest';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap2ObjHash)).to.equal(expectedReverseMap2Obj);
    actualReverseMaps.delete(expectedReverseMap2ObjHash);
    const actualPlanObj = (0, _microdataToObject.convertMicrodataToObject)((await StorageBase.readUTF8TextFile(expectedPlanObjHash)), 'Plan');
    const expectedPlanObj = '<span itemscope itemtype="http://refin.io/Plan">' + '<span itemprop="parameters">[]</span>' + '<span itemprop="moduleName">@module/ReferenceTestPlan</span>' + '<span itemprop="moduleHash" itemscope itemtype="http://refin.io/Reference">' + '<a itemprop="hash" href="' + codeCreationResult.hash + '">' + codeCreationResult.hash + '</a>' + '</span>' + '<span itemprop="startTime">' + actualPlanObj.startTime + '</span>' + '<span itemprop="endTime">' + actualPlanObj.endTime + '</span>' + '<span itemprop="object">' + '<span itemprop="reference" itemscope itemtype="http://refin.io/Reference">' + '<a itemprop="hash" href="' + expectedReferenceTestObjHash + '">' + expectedReferenceTestObjHash + '</a>' + '</span>' + '<span itemprop="type">OneTest$ReferenceTest</span>' + '<span itemprop="status">new</span>' + '</span>' + '<span itemprop="object">' + '<span itemprop="reference" itemscope itemtype="http://refin.io/Reference">' + '<a itemprop="hash" href="' + expectedKeyValueMapObjHash + '">' + expectedKeyValueMapObjHash + '</a>' + '</span>' + '<span itemprop="type">OneTest$KeyValueMap</span>' + '<span itemprop="status">new</span>' + '</span>' + '<span itemprop="object">' + '<span itemprop="reference" itemscope itemtype="http://refin.io/Reference">' + '<a itemprop="hash" href="' + expectedPersonObjHash + '">' + expectedPersonObjHash + '</a>' + '</span>' + '<span itemprop="type">Person</span>' + '<span itemprop="status">new</span>' + '<span itemprop="idHash">' + actualPlanObj.object[2].idHash + '</span>' + '<span itemprop="timestamp">' + actualPlanObj.object[2].timestamp + '</span>' + '</span>' + '<span itemprop="blob">' + '<span itemprop="reference" itemscope itemtype="http://refin.io/ReferenceToBlob">' + '<a itemprop="hash" href="' + refParent.obj.blob[idx1].hash + '">' + refParent.obj.blob[idx1].hash + '</a>' + '</span>' + '<span itemprop="status">new</span>' + '</span>' + '<span itemprop="blob">' + '<span itemprop="reference" itemscope itemtype="http://refin.io/ReferenceToBlob">' + '<a itemprop="hash" href="' + refParent.obj.blob[idx2].hash + '">' + refParent.obj.blob[idx2].hash + '</a>' + '</span>' + '<span itemprop="status">new</span>' + '</span>' + '<span itemprop="clob">' + '<span itemprop="reference" itemscope itemtype="http://refin.io/ReferenceToClob">' + '<a itemprop="hash" href="' + refParent.obj.clob[0].hash + '">' + refParent.obj.clob[0].hash + '</a>' + '</span>' + '<span itemprop="status">new</span>' + '</span>' + '<span itemprop="returns">' + kvMap.hash + '</span>' + '<span itemprop="returns">' + expectedPersonObjHash + '</span>' + '<span itemprop="returns">' + refParent.hash + '</span>' + '</span>';
    (0, _chai.expect)(actualObjects.get(expectedPlanObjHash)).to.equal(expectedPlanObj);
    actualObjects.delete(expectedPlanObjHash);
    const expectedReverseMap3Obj = expectedReferenceTestObjHash + ',,' + expectedPlanObjHash + '\n';
    const expectedReverseMap3ObjHash = expectedReferenceTestObjHash + '.H.to.Plan';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap3ObjHash)).to.equal(expectedReverseMap3Obj);

    if (!actualReverseMaps.delete(expectedReverseMap3ObjHash)) {
      console.log('Could not delete expectedReferenceTestObjHash');
    }

    const expectedReverseMap4Obj = expectedKeyValueMapObjHash + ',,' + expectedPlanObjHash + '\n';
    const expectedReverseMap4ObjHash = expectedKeyValueMapObjHash + '.H.to.Plan';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap4ObjHash)).to.equal(expectedReverseMap4Obj);
    actualReverseMaps.delete(expectedReverseMap4ObjHash);
    const expectedReverseMap5Obj = expectedPersonObjHash + ',,' + expectedPlanObjHash + '\n';
    const expectedReverseMap5ObjHash = expectedPersonIdHash + '.I.to.Plan';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap5ObjHash)).to.equal(expectedReverseMap5Obj);
    actualReverseMaps.delete(expectedReverseMap5ObjHash);
    const expectedReverseMap6Obj = refParent.obj.clob[0].hash + ',,' + expectedPlanObjHash + '\n';
    const expectedReverseMap6ObjHash = refParent.obj.clob[0].hash + '.H.to.Plan';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap6ObjHash)).to.equal(expectedReverseMap6Obj);
    actualReverseMaps.delete(expectedReverseMap6ObjHash);
    const expectedReverseMap7Obj = refParent.obj.blob[0].hash + ',,' + expectedPlanObjHash + '\n';
    const expectedReverseMap7ObjHash = refParent.obj.blob[0].hash + '.H.to.Plan';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap7ObjHash)).to.equal(expectedReverseMap7Obj);
    actualReverseMaps.delete(expectedReverseMap7ObjHash);
    const expectedReverseMap8Obj = refParent.obj.blob[1].hash + ',,' + expectedPlanObjHash + '\n';
    const expectedReverseMap8ObjHash = refParent.obj.blob[1].hash + '.H.to.Plan';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap8ObjHash)).to.equal(expectedReverseMap8Obj);
    actualReverseMaps.delete(expectedReverseMap8ObjHash);
    const expectedReverseMap9Obj = refParent.obj.clob[0].hash + ',,' + expectedReferenceTestObjHash + '\n';
    const expectedReverseMap9ObjHash = refParent.obj.clob[0].hash + '.H.to.OneTest$ReferenceTest';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap9ObjHash)).to.equal(expectedReverseMap9Obj);
    actualReverseMaps.delete(expectedReverseMap9ObjHash);
    const expectedReverseMap10Obj = refParent.obj.blob[0].hash + ',,' + expectedReferenceTestObjHash + '\n';
    const expectedReverseMap10ObjHash = refParent.obj.blob[0].hash + '.H.to.OneTest$ReferenceTest';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap10ObjHash)).to.equal(expectedReverseMap10Obj);
    actualReverseMaps.delete(expectedReverseMap10ObjHash);
    const expectedReverseMap11Obj = refParent.obj.blob[1].hash + ',,' + expectedReferenceTestObjHash + '\n';
    const expectedReverseMap11ObjHash = refParent.obj.blob[1].hash + '.H.to.OneTest$ReferenceTest';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap11ObjHash)).to.equal(expectedReverseMap11Obj);
    actualReverseMaps.delete(expectedReverseMap11ObjHash);

    if (actualObjects.size > 0) {
      console.log('Unaccounted objects:\n', actualObjects);
    }

    if (actualVersionMaps.size > 0) {
      console.log('Unaccounted version maps:\n', actualVersionMaps);
    }

    if (actualReverseMaps.size > 0) {
      console.log('Unaccounted reverse maps:\n', actualReverseMaps);
    }

    (0, _chai.expect)(actualObjects.size).to.equal(0);
    (0, _chai.expect)(actualVersionMaps.size).to.equal(0);
    (0, _chai.expect)(actualReverseMaps.size).to.equal(0);
  });
  it('should read all values of reverse maps"', async () => {
    const reverseMapFiles = new Set((await StorageBase.listAllReverseMapNames()));

    for (const name of reverseMapFiles.keys()) {
      const allValues = await ReverseMapQuery.getAllValues(name);
      (0, _chai.expect)(Array.isArray(allValues)).to.be.true;
    }
  });
  it('should read all entries of reverse maps"', async () => {
    const reverseMapFiles = new Set((await StorageBase.listAllReverseMapNames()));

    for (const name of reverseMapFiles.keys()) {
      const allEntries = await ReverseMapQuery.getAllEntries(name);
      (0, _chai.expect)(allEntries instanceof Map).to.be.true;
    }
  });
  it('should read entries of reverse maps linking most current version"', async () => {
    const versionedTypes = new Set((0, _objectRecipes.getKnownTypes)().filter(t => (0, _objectRecipes.isVersionedObjectType)(t)));
    const [person1, person2, person3] = await (0, _storage.createManyObjectsThroughPurePlan)(identity, {
      type: 'Person',
      email: 'Asomeone@somewhere.org'
    }, {
      type: 'Person',
      email: 'Bsomeother@someother.com'
    }, {
      type: 'Person',
      email: 'Cyetanother@somewhereelse.com'
    });
    await (0, _storage.createManyObjectsThroughPurePlan)(identity, {
      type: 'OneTest$VersionedReferenceTest',
      name: 'Test',
      versionedRef: [createRefObj(person1), createRefObj(person2), createRefObj(person3)]
    });
    const reverseMapFiles = new Set((await StorageBase.listAllReverseMapNames()));

    for (const name of reverseMapFiles.keys()) {
      if (versionedTypes.has(name.split('.').pop())) {
        const onlyToLatest = await ReverseMapQuery.getAllValuesLinkingMostCurrent(name);
        (0, _chai.expect)(onlyToLatest.length).to.equal(1);
      }
    }
  });
  after(() => StorageTestInit.deleteTestDB());
});