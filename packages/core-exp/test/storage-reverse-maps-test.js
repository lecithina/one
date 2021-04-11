"use strict";

var _chai = require("chai");

var _microdataToIdHash = require("../lib/microdata-to-id-hash");

var _logger = require("../lib/logger");

var _microdataToObject = require("../lib/microdata-to-object");

var _objectRecipes = require("../lib/object-recipes");

var _planHash = require("../lib/plan-hash");

var ReverseMapQuery = require("../lib/reverse-map-query");

var _storage = require("../lib/storage");

var CryptoHelpers = require("../lib/system/crypto-helpers");

var StorageBase = require("../lib/system/storage-base");

var _typeChecks = require("../lib/util/type-checks");

var _typeChecksBasic = require("../lib/util/type-checks-basic");

var StorageTestInit = require("./_helpers");

(0, _logger.start)({
  types: ['error']
});
const identity = {
  module: '@one/identity',
  versionMapPolicy: {
    OneTest$Email: _storage.VERSION_UPDATES.NONE
  }
};

async function fn(WriteStorage) {
  const kvMap = await WriteStorage.storeUnversionedObject({
    $type$: 'OneTest$KeyValueMap',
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
    $type$: 'OneTest$Email',
    messageID: 'randomMsgId@email',
    date: 1573296835671,
    subject: 'Subject line'
  };
  const email = await WriteStorage.storeVersionedObject(versionedObj);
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
    $type$: 'OneTest$ReferenceTest',
    versionedRef: [email.hash],
    unversionedRef: [kvMap.hash],
    idRef: [email.idHash],
    clob: [clobResult.hash],
    blob: [blob1Result.hash, blob2Result.hash]
  });
  return [kvMap, email, refParent];
}

describe('Storage reverse map test', () => {
  before(() => StorageTestInit.init());
  after(() => StorageTestInit.deleteTestDB());
  it('should create cross-referencing versioned and unversioned objects and reverse maps"', async () => {
    const moduleCodeForReferenceTestPlan = `'use strict;'
            module.exports.createObjects = ${fn.toString()}`;
    const codeCreationResult = await StorageTestInit.createCodeModule('StorageReverseMapReferenceTestPlan', moduleCodeForReferenceTestPlan);
    (0, _chai.expect)(codeCreationResult.obj.$type$).to.equal('Module');
    (0, _chai.expect)(codeCreationResult.obj.name).to.equal('@module/StorageReverseMapReferenceTestPlan');
    (0, _chai.expect)(codeCreationResult.obj.requires.length).to.equal(0);
    (0, _chai.expect)(codeCreationResult.obj.code).to.equal(await CryptoHelpers.createCryptoHash(moduleCodeForReferenceTestPlan));
    const filesBeforePlan = new Set(await StorageBase.listAllObjectHashes());
    const versionMapFilesBeforePlan = new Set(await StorageBase.listAllIdHashes());
    const reverseMapFilesBeforePlan = new Set(await StorageBase.listAllReverseMapNames());
    const [kvMap,, refParent] = await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@module/StorageReverseMapReferenceTestPlan',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE
      }
    });

    if (!Array.isArray(refParent.obj.blob) || !Array.isArray(refParent.obj.clob)) {
      throw new Error('Object creation must have failed');
    }

    const filesAfterPlan = await (async () => {
      const s = new Set(await StorageBase.listAllObjectHashes());
      filesBeforePlan.forEach(file => s.delete(file));
      return Array.from(s);
    })();
    const versionMapFilesAfterPlan = await (async () => {
      const s = new Set(await StorageBase.listAllIdHashes());
      versionMapFilesBeforePlan.forEach(file => s.delete(file));
      return Array.from(s);
    })();
    const reverseMapFilesAfterPlan = await (async () => {
      const s = new Set(await StorageBase.listAllReverseMapNames());
      reverseMapFilesBeforePlan.forEach(file => s.delete(file));
      return Array.from(s);
    })();
    const actualObjects = new Map((await Promise.all(filesAfterPlan.map(async file => {
      try {
        return await StorageBase.readUTF8TextFile(file);
      } catch (err) {
        if (err.code === 'SB-RD-NOSTR') {
          return (0, _storage.readBlobAsArrayBuffer)(file);
        }

        throw err;
      }
    }))).map((obj, index) => [filesAfterPlan[index], obj]));
    const actualVersionMaps = new Map((await Promise.all(versionMapFilesAfterPlan.map(file => StorageBase.readUTF8TextFile(file, 'version-maps')))).map((obj, index) => [versionMapFilesAfterPlan[index], obj]));
    const actualReverseMaps = new Map((await Promise.all(reverseMapFilesAfterPlan.map(file => StorageBase.readUTF8TextFile(file, 'reverse-maps')))).map((obj, index) => [reverseMapFilesAfterPlan[index], obj]));
    const [idx1, idx2] = refParent.obj.blob[0] < refParent.obj.blob[1] ? [0, 1] : [1, 0];
    const expectedPlanObjHash = await (0, _planHash.calculatePlanHash)({
      $type$: 'Plan',
      parameters: '[]',
      moduleName: '@module/StorageReverseMapReferenceTestPlan',
      moduleHash: codeCreationResult.hash
    });
    const expectedKeyValueMapObj = '<span itemscope itemtype="http://refin.io/OneTest$KeyValueMap">' + '<span itemprop="name">Demo Map</span>' + '<span itemprop="keyJsType">string</span>' + '<span itemprop="valueJsType">string</span>' + '<span itemprop="item">' + '<span itemprop="key">key 1</span>' + '<span itemprop="value">value 1</span>' + '</span>' + '<span itemprop="item">' + '<span itemprop="key">key 2</span>' + '<span itemprop="value">value 2</span>' + '</span>' + '<span itemprop="item">' + '<span itemprop="key">key 3</span>' + '<span itemprop="value">value 3</span>' + '</span>' + '</span>';
    const expectedKeyValueMapObjHash = await CryptoHelpers.createCryptoHash(expectedKeyValueMapObj);
    (0, _chai.expect)(actualObjects.get(expectedKeyValueMapObjHash)).to.equal(expectedKeyValueMapObj);
    actualObjects.delete(expectedKeyValueMapObjHash);
    const expectedEmailObj = '<span itemscope itemtype="http://refin.io/OneTest$Email">' + '<span itemprop="messageID">randomMsgId@email</span>' + '<span itemprop="date">1573296835671</span>' + '<span itemprop="subject">Subject line</span>' + '</span>';
    const expectedEmailIdObj = (0, _microdataToIdHash.extractIdObject)(expectedEmailObj);

    if (!(0, _typeChecksBasic.isString)(expectedEmailIdObj)) {
      throw new Error('Could not extract ID object from expectedEmailObj');
    }

    const expectedEmailObjHash = await CryptoHelpers.createCryptoHash(expectedEmailObj);
    const expectedEmailIdObjHash = await CryptoHelpers.createCryptoHash(expectedEmailIdObj);
    (0, _chai.expect)(actualObjects.get(expectedEmailObjHash)).to.equal(expectedEmailObj);
    (0, _chai.expect)(actualObjects.get(expectedEmailIdObjHash)).to.equal(expectedEmailIdObj);
    actualObjects.delete(expectedEmailObjHash);
    actualObjects.delete(expectedEmailIdObjHash);
    const expectedEmailIdHash = await CryptoHelpers.createCryptoHash('<span data-id-object="true" itemscope itemtype="http://refin.io/OneTest$Email">' + '<span itemprop="messageID">randomMsgId@email</span>' + '</span>');
    const expectedEmailVersionMapObj = expectedPlanObjHash + ',' + expectedEmailObjHash + '\n';
    (0, _chai.expect)(actualVersionMaps.get(expectedEmailIdHash).substr(17)).to.equal(expectedEmailVersionMapObj);
    actualVersionMaps.delete(expectedEmailIdHash);
    const expectedReferenceTestObj = '<span itemscope itemtype="http://refin.io/OneTest$ReferenceTest">' + `<a itemprop="versionedRef" data-type="obj" href="${expectedEmailObjHash}">` + expectedEmailObjHash + '</a>' + `<a itemprop="unversionedRef" data-type="obj" href="${expectedKeyValueMapObjHash}">` + expectedKeyValueMapObjHash + '</a>' + `<a itemprop="idRef" data-type="id" href="${expectedEmailIdHash}">` + expectedEmailIdHash + '</a>' + `<a itemprop="clob" data-type="clob" href="${refParent.obj.clob[0]}">` + refParent.obj.clob[0] + '</a>' + `<a itemprop="blob" data-type="blob" href="${refParent.obj.blob[idx1]}">` + refParent.obj.blob[idx1] + '</a>' + `<a itemprop="blob" data-type="blob" href="${refParent.obj.blob[idx2]}">` + refParent.obj.blob[idx2] + '</a>' + '</span>';
    const expectedReferenceTestObjHash = await CryptoHelpers.createCryptoHash(expectedReferenceTestObj);
    (0, _chai.expect)(actualObjects.get(expectedReferenceTestObjHash)).to.equal(expectedReferenceTestObj);

    if (!actualObjects.delete(expectedReferenceTestObjHash)) {
      console.log('Could not delete expectedReferenceTestObjHash');
    }

    (0, _chai.expect)(actualObjects.get(refParent.obj.clob[0])).to.equal(await StorageBase.readUTF8TextFile(refParent.obj.clob[0]));

    if (!actualObjects.delete(refParent.obj.clob[0])) {
      console.log('Could not delete CLOB');
    }

    if (!actualObjects.delete(refParent.obj.blob[0])) {
      console.log('Could not delete BLOB0');
    }

    if (!actualObjects.delete(refParent.obj.blob[1])) {
      console.log('Could not delete BLOB1');
    }

    const expectedReverseMap1Obj = expectedEmailIdHash + ',,' + expectedReferenceTestObjHash + '\n' + expectedEmailObjHash + ',,' + expectedReferenceTestObjHash + '\n';
    const expectedReverseMap1ObjHash = expectedEmailIdHash + '.I.OneTest$ReferenceTest';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap1ObjHash)).to.equal(expectedReverseMap1Obj);
    actualReverseMaps.delete(expectedReverseMap1ObjHash);
    const expectedReverseMap2Obj = expectedKeyValueMapObjHash + ',,' + expectedReferenceTestObjHash + '\n';
    const expectedReverseMap2ObjHash = expectedKeyValueMapObjHash + '.H.OneTest$ReferenceTest';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap2ObjHash)).to.equal(expectedReverseMap2Obj);
    actualReverseMaps.delete(expectedReverseMap2ObjHash);
    const actualPlanObj = (0, _microdataToObject.convertMicrodataToObject)(await StorageBase.readUTF8TextFile(expectedPlanObjHash), 'Plan');

    if (!actualPlanObj.object) {
      throw new Error();
    }

    const emailObjIdx = actualPlanObj.object.findIndex(r => r.type === 'OneTest$Email');
    const expectedPlanObj = '<span itemscope itemtype="http://refin.io/Plan">' + '<span itemprop="parameters">[]</span>' + '<span itemprop="moduleName">@module/StorageReverseMapReferenceTestPlan</span>' + `<a itemprop="moduleHash" data-type="obj" href="${codeCreationResult.hash}">` + codeCreationResult.hash + '</a>' + `<span itemprop="startTime">${actualPlanObj.startTime}</span>` + `<span itemprop="endTime">${actualPlanObj.endTime}</span>` + '<span itemprop="object">' + `<a itemprop="reference" data-type="obj" href="${expectedReferenceTestObjHash}">` + expectedReferenceTestObjHash + '</a>' + '<span itemprop="type">OneTest$ReferenceTest</span>' + '<span itemprop="status">new</span>' + '</span>' + '<span itemprop="object">' + `<a itemprop="reference" data-type="obj" href="${expectedKeyValueMapObjHash}">` + expectedKeyValueMapObjHash + '</a>' + '<span itemprop="type">OneTest$KeyValueMap</span>' + '<span itemprop="status">new</span>' + '</span>' + '<span itemprop="object">' + `<a itemprop="reference" data-type="obj" href="${expectedEmailObjHash}">` + expectedEmailObjHash + '</a>' + '<span itemprop="type">OneTest$Email</span>' + '<span itemprop="status">new</span>' + `<span itemprop="idHash">${actualPlanObj.object[emailObjIdx].idHash}</span>` + `<span itemprop="timestamp">${actualPlanObj.object[emailObjIdx].timestamp}</span>` + '</span>' + '<span itemprop="blob">' + `<a itemprop="reference" data-type="blob" href="${refParent.obj.blob[idx1]}">${refParent.obj.blob[idx1]}</a>` + '<span itemprop="status">new</span>' + '</span>' + '<span itemprop="blob">' + `<a itemprop="reference" data-type="blob" href="${refParent.obj.blob[idx2]}">${refParent.obj.blob[idx2]}</a>` + '<span itemprop="status">new</span>' + '</span>' + '<span itemprop="clob">' + `<a itemprop="reference" data-type="clob" href="${refParent.obj.clob[0]}">${refParent.obj.clob[0]}</a>` + '<span itemprop="status">new</span>' + '</span>' + '<span itemprop="errors">[]</span>' + `<span itemprop="returns">${kvMap.hash}</span>` + `<span itemprop="returns">${expectedEmailObjHash}</span>` + `<span itemprop="returns">${refParent.hash}</span>` + '</span>';
    (0, _chai.expect)(actualObjects.get(expectedPlanObjHash)).to.equal(expectedPlanObj);
    actualObjects.delete(expectedPlanObjHash);
    const expectedReverseMap3Obj = expectedReferenceTestObjHash + ',,' + expectedPlanObjHash + '\n';
    const expectedReverseMap3ObjHash = expectedReferenceTestObjHash + '.H.Plan';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap3ObjHash)).to.equal(expectedReverseMap3Obj);

    if (!actualReverseMaps.delete(expectedReverseMap3ObjHash)) {
      console.log('Could not delete expectedReferenceTestObjHash');
    }

    const expectedReverseMap4Obj = expectedKeyValueMapObjHash + ',,' + expectedPlanObjHash + '\n';
    const expectedReverseMap4ObjHash = expectedKeyValueMapObjHash + '.H.Plan';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap4ObjHash)).to.equal(expectedReverseMap4Obj);
    actualReverseMaps.delete(expectedReverseMap4ObjHash);
    const expectedReverseMap5Obj = expectedEmailObjHash + ',,' + expectedPlanObjHash + '\n';
    const expectedReverseMap5ObjHash = expectedEmailIdHash + '.I.Plan';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap5ObjHash)).to.equal(expectedReverseMap5Obj);
    actualReverseMaps.delete(expectedReverseMap5ObjHash);
    const expectedReverseMap6Obj = refParent.obj.clob[0] + ',,' + expectedPlanObjHash + '\n';
    const expectedReverseMap6ObjHash = refParent.obj.clob[0] + '.H.Plan';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap6ObjHash)).to.equal(expectedReverseMap6Obj);
    actualReverseMaps.delete(expectedReverseMap6ObjHash);
    const expectedReverseMap7Obj = refParent.obj.blob[0] + ',,' + expectedPlanObjHash + '\n';
    const expectedReverseMap7ObjHash = refParent.obj.blob[0] + '.H.Plan';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap7ObjHash)).to.equal(expectedReverseMap7Obj);
    actualReverseMaps.delete(expectedReverseMap7ObjHash);
    const expectedReverseMap8Obj = refParent.obj.blob[1] + ',,' + expectedPlanObjHash + '\n';
    const expectedReverseMap8ObjHash = refParent.obj.blob[1] + '.H.Plan';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap8ObjHash)).to.equal(expectedReverseMap8Obj);
    actualReverseMaps.delete(expectedReverseMap8ObjHash);
    const expectedReverseMap9Obj = refParent.obj.clob[0] + ',,' + expectedReferenceTestObjHash + '\n';
    const expectedReverseMap9ObjHash = refParent.obj.clob[0] + '.H.OneTest$ReferenceTest';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap9ObjHash)).to.equal(expectedReverseMap9Obj);
    actualReverseMaps.delete(expectedReverseMap9ObjHash);
    const expectedReverseMap10Obj = refParent.obj.blob[0] + ',,' + expectedReferenceTestObjHash + '\n';
    const expectedReverseMap10ObjHash = refParent.obj.blob[0] + '.H.OneTest$ReferenceTest';
    (0, _chai.expect)(actualReverseMaps.get(expectedReverseMap10ObjHash)).to.equal(expectedReverseMap10Obj);
    actualReverseMaps.delete(expectedReverseMap10ObjHash);
    const expectedReverseMap11Obj = refParent.obj.blob[1] + ',,' + expectedReferenceTestObjHash + '\n';
    const expectedReverseMap11ObjHash = refParent.obj.blob[1] + '.H.OneTest$ReferenceTest';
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
    const reverseMapFiles = new Set(await StorageBase.listAllReverseMapNames());

    for (const name of reverseMapFiles.keys()) {
      const [fromHash,, toType] = name.split('.');
      const allValues = await ReverseMapQuery.getAllValues((0, _typeChecks.ensureHash)(fromHash), true, toType);
      (0, _chai.expect)(Array.isArray(allValues)).to.be.true;
    }
  });
  it('should read all entries of reverse maps"', async () => {
    const reverseMapFiles = new Set(await StorageBase.listAllReverseMapNames());

    for (const name of reverseMapFiles.keys()) {
      const [fromHash,, toType] = name.split('.');
      const allEntries = await ReverseMapQuery.getAllEntries((0, _typeChecks.ensureHash)(fromHash), true, toType);
      (0, _chai.expect)(allEntries instanceof Map).to.be.true;
    }
  });
  it('should read entries of reverse maps linking most current version"', async () => {
    const [email, email2, email3] = await (0, _storage.createManyObjectsThroughPurePlan)(identity, {
      $type$: 'OneTest$Email',
      messageID: '1-randomMsgId@email',
      date: Date.now(),
      subject: 'Subject line 1'
    }, {
      $type$: 'OneTest$Email',
      messageID: '2-randomMsgId@email',
      date: Date.now(),
      subject: 'Subject line 2'
    }, {
      $type$: 'OneTest$Email',
      messageID: '3-randomMsgId@email',
      date: Date.now(),
      subject: 'Subject line 3'
    });
    await (0, _storage.createManyObjectsThroughPurePlan)(identity, {
      $type$: 'OneTest$VersionedReferenceTest',
      name: 'Test',
      versionedRef: [email.hash, email2.hash, email3.hash]
    });
    const reverseMapFiles = await StorageBase.listAllReverseMapNames();
    (0, _chai.expect)(reverseMapFiles.length).to.be.greaterThan(0);

    for (const name of reverseMapFiles) {
      const [fromHash, t, type] = name.split('.');

      if ((0, _objectRecipes.isVersionedObjectType)(type)) {
        const onlyToLatest = await ReverseMapQuery.getAllValuesLinkingMostCurrent((0, _typeChecks.ensureHash)(fromHash), t === 'I', type);
        (0, _chai.expect)(onlyToLatest.length, `Error with reverse map ${name}`).to.equal(1);
      }
    }
  });
});