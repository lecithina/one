"use strict";

var _access = require("../lib/access");

var _instance = require("../lib/instance");

var _logger = require("../lib/logger");

var _storage = require("../lib/storage");

var _storageBaseCommon = require("../lib/storage-base-common");

var _storageUnversionedObjects = require("../lib/storage-unversioned-objects");

var _storageVersionedObjects = require("../lib/storage-versioned-objects");

var _cryptoHelpers = require("../lib/system/crypto-helpers");

var _storageBase = require("../lib/system/storage-base");

var _storageStreams = require("../lib/system/storage-streams");

var _typeChecksBasic = require("../lib/util/type-checks-basic");

var _chumSyncCommon = require("./_chum-sync-common");

var _helpers = require("./_helpers");

const FAKE_STORAGE_WRITE_API = {
  storeUnversionedObject: _storageUnversionedObjects.storeUnversionedObject,
  createFileWriteStream: _storageStreams.createFileWriteStream,
  storeVersionedObject: obj => (0, _storageVersionedObjects.storeVersionedObject)(obj, '0'.repeat(64)),
  storeUTF8Clob: _storageBase.storeUTF8Clob,
  createManyObjectsThroughPureSubPlan: (planOptions, ...args) => (0, _storage.createManyObjectsThroughPurePlan)(planOptions, args)
};

async function createTestFiles(WriteStorage, moduleCreateRandomString, depth = 1000, previousLastRoot) {
  function createRandKVMapObj() {
    return WriteStorage.storeUnversionedObject({
      $type$: 'OneTest$KeyValueMap',
      name: `Demo Map ${Math.floor(Math.random() * 10000)}`,
      keyJsType: 'string',
      valueJsType: 'string',
      item: Array.from({
        length: Math.floor(Math.random() * 26) + 2
      }, (_x, i) => ({
        key: String(i * 10),
        value: [String(i * 100)]
      }))
    });
  }

  async function createRandEmailObj(versionCount = 1) {
    const messageId = await moduleCreateRandomString(64);

    for (let i = 0; i < versionCount - 1; i++) {
      await WriteStorage.storeVersionedObject({
        $type$: 'OneTest$Email',
        messageID: messageId,
        date: Date.now() - Math.floor(Math.random() * 10000),
        subject: await moduleCreateRandomString(100)
      });
    }

    return await WriteStorage.storeVersionedObject({
      $type$: 'OneTest$Email',
      messageID: messageId,
      date: Date.now() - Math.floor(Math.random() * 10000),
      subject: await moduleCreateRandomString(100)
    });
  }

  async function createRandomBlob() {
    const blob1Stream = WriteStorage.createFileWriteStream();
    blob1Stream.promise.catch(err => console.log(err));

    for (let i = 1; i < Math.floor(Math.random() * 32) + 2; i++) {
      const uint8Array = new Uint8Array(256);

      for (let j = 0; j < uint8Array.byteLength; j++) {
        uint8Array[j] = i * j % 255;
      }

      blob1Stream.write(uint8Array.buffer);
    }

    return await blob1Stream.end();
  }

  async function createRandomClob() {
    return await WriteStorage.storeUTF8Clob(await moduleCreateRandomString(Math.floor(Math.random() * 2049) + 100));
  }

  let lastRoot = previousLastRoot;

  for (let i = 0; i < depth; i++) {
    lastRoot = await WriteStorage.storeUnversionedObject({
      $type$: 'OneTest$ReferenceTest',
      versionedRef: Math.random() < 0.6 ? [(await createRandEmailObj()).hash] : undefined,
      unversionedRef: lastRoot ? [lastRoot.hash] : [(await createRandKVMapObj()).hash],
      idRef: Math.random() < 0.01 ? [(await createRandEmailObj(Math.floor(Math.random() * 100))).idHash] : undefined,
      blob: Math.random() < 0.1 ? [(await createRandomBlob()).hash] : undefined,
      clob: Math.random() < 0.1 ? [(await createRandomClob()).hash] : undefined
    });
  }

  if (lastRoot === undefined) {
    throw new Error('lastRoot is undefined, "depth": ' + depth);
  }

  return lastRoot;
}

(0, _logger.start)({
  includeInstanceName: true,
  types: ['alert', 'error']
});
let reportInterval;

async function setupStorage(dir, nrOfTrees, depthOfTrees) {
  if (!(0, _typeChecksBasic.isString)(dir) || !(0, _typeChecksBasic.isNumber)(nrOfTrees) || !(0, _typeChecksBasic.isNumber)(depthOfTrees)) {
    throw new Error('Function requires a string and two numeric parameters');
  }

  await (0, _helpers.init)({
    email: _chumSyncCommon.CONFIGURATION.alice.initialDataObj.email,
    name: _chumSyncCommon.CONFIGURATION.alice.initialDataObj.instanceName,
    dbKey: dir,
    deleteDb: false,
    initiallyEnabledReverseMapTypes: []
  });
  const idHashes = await (0, _storageBase.listAllIdHashes)();

  if (idHashes.length > 20) {
    console.log('Test files already exist');
    return;
  }

  const [, bobCreationResult] = await (0, _storage.createManyObjectsThroughPurePlan)({
    module: '@one/identity',
    versionMapPolicy: {
      '*': _storage.VERSION_UPDATES.NONE_IF_LATEST
    }
  }, _chumSyncCommon.CONFIGURATION.alice.person, _chumSyncCommon.CONFIGURATION.bob.person);
  const fileCreationCode = `'use strict;'
            module.exports.createObjects = ${createTestFiles.toString()}`;
  await (0, _helpers.createCodeModule)('LargeTestFileCreation', fileCreationCode);
  console.log('TEST FILE CREATION [START]: ', (0, _helpers.objWithNumberValuesToReadableStr)(process.memoryUsage()));
  reportInterval = setInterval(() => {
    console.log('ALICE: ', (0, _helpers.objWithNumberValuesToReadableStr)(process.memoryUsage()));
  }, 1000);
  const testFileCreationStart = Date.now();

  for (let nrAccessibleGraphs = 0; nrAccessibleGraphs < nrOfTrees; nrAccessibleGraphs++) {
    const root = await createTestFiles(FAKE_STORAGE_WRITE_API, _cryptoHelpers.createRandomString, depthOfTrees);
    await (0, _access.createObjects)(FAKE_STORAGE_WRITE_API, [{
      object: root.hash,
      person: [bobCreationResult.idHash],
      group: [],
      mode: _storageBaseCommon.SET_ACCESS_MODE.REPLACE
    }]);
  }

  clearInterval(reportInterval);
  console.log(`TEST FILE CREATION [DONE]: ${Math.round((Date.now() - testFileCreationStart) / 1000)} s\n`, (0, _helpers.objWithNumberValuesToReadableStr)(process.memoryUsage()));
  (0, _instance.closeInstance)();
}

async function run() {
  await setupStorage(_chumSyncCommon.CONFIGURATION.alice.initialDataObj.directory + '-large-deep', 10, 2500);
  await setupStorage(_chumSyncCommon.CONFIGURATION.alice.initialDataObj.directory + '-large-shallow', 2500, 10);
}

run().then(console.log).catch(err => {
  if (reportInterval !== undefined) {
    clearInterval(reportInterval);
  }

  console.error(err);
});