"use strict";

var _base64Js = require("base64-js");

var _chai = require("chai");

var _instance = require("../lib/instance");

var _instanceCrypto = require("../lib/instance-crypto");

var _logger = require("../lib/logger");

var ObjectRecipes = require("../lib/object-recipes");

var _objectToMicrodata = require("../lib/object-to-microdata");

var _platforms = require("../lib/platforms");

var _storage = require("../lib/storage");

var CryptoHelpers = require("../lib/system/crypto-helpers");

var _platform = require("../lib/system/platform");

var _storageBase = require("../lib/system/storage-base");

var _object = require("../lib/util/object");

var _promise = require("../lib/util/promise");

var _typeChecks = require("../lib/util/type-checks");

var _versionMapQuery = require("../lib/version-map-query");

var StorageTestInit = require("./_helpers");

var _registerTypes = require("./_register-types");

(0, _logger.start)({
  types: ['error']
});
const isPlatformNodeJs = _platform.platform === _platforms.PLATFORMS.NODE_JS;

function areArrayBuffersEqual(buf1, buf2) {
  if (buf1.byteLength !== buf2.byteLength) {
    return false;
  }

  const dv1 = new Int8Array(buf1);
  const dv2 = new Int8Array(buf2);

  for (let i = 0; i !== buf1.byteLength; i++) {
    if (dv1[i] !== dv2[i]) {
      return false;
    }
  }

  return true;
}

describe('Storage base test', () => {
  before(() => StorageTestInit.init());
  after(() => StorageTestInit.deleteTestDB());
  it('should create FIRST-RUN bootstrap files', async () => {
    const ownerId = {
      $type$: 'Person',
      email: 'test@test.com'
    };
    const ownerIdHash = await (0, _object.calculateIdHashOfObj)(ownerId);
    const instanceIdHash = await (0, _object.calculateIdHashOfObj)({
      $type$: 'Instance',
      owner: ownerIdHash,
      name: 'test'
    });
    const instanceObjVersionMap = await (0, _versionMapQuery.getAllVersionMapEntries)(instanceIdHash);
    const ownerResult = await (0, _storage.getObjectByIdHash)(ownerIdHash, 'Person');
    const instanceObj = await (0, _storage.getObjectWithType)(instanceObjVersionMap[0].hash, 'Instance');
    (0, _chai.expect)(instanceObj.name).to.equal('test');
    (0, _chai.expect)(instanceObj.owner).to.equal(ownerIdHash);
    (0, _chai.expect)(instanceObj.module).to.deep.equal([]);
    (0, _chai.expect)(instanceObj.$type$).to.equal('Instance');
    const instanceTimestamp = instanceObjVersionMap[0].timestamp;
    (0, _chai.expect)(typeof instanceTimestamp).to.equal('number');
    (0, _chai.expect)(instanceObjVersionMap.length).to.equal(1);
    (0, _chai.expect)(instanceObjVersionMap[0].timestamp).to.equal(instanceTimestamp);
    (0, _chai.expect)(instanceObjVersionMap[0].hash).to.equal(await (0, _object.calculateHashOfObj)({
      $type$: 'Instance',
      name: 'test',
      owner: ownerIdHash,
      recipe: [],
      module: [],
      enabledReverseMapTypes: new Map([['OneTest$Email', null], ['OneTest$ReferenceTest', null], ['Plan', null]])
    }));
    (0, _chai.expect)(ownerResult.obj).to.deep.equal({
      $type$: 'Person',
      email: 'test@test.com'
    });
    (0, _chai.expect)((await (0, _storageBase.listAllIdHashes)()).sort()).to.deep.equal([instanceIdHash, ownerResult.idHash].sort());
  });
  it('should detect file types of the startup files', async () => {
    const files = await (0, _storageBase.listAllObjectHashes)();
    const types = await Promise.all(files.map(_storageBase.getFileType));
    (0, _chai.expect)(types.sort()).to.deep.equal(['Instance', 'Instance [ID]', 'Keys', 'Keys', 'Person', 'Person [ID]', 'Plan'].sort());
  });

  async function objectCreationModule(WriteStorage, readBlobAsBase64PassedIn) {
    const blobStream = WriteStorage.createFileWriteStream();
    blobStream.promise.catch(err => console.log(err));

    for (let i = 0; i < 16; i++) {
      const uint8Array = new Uint8Array(64 * 1002);

      for (let j = 0; j < uint8Array.byteLength; j++) {
        uint8Array[j] = Math.floor(Math.random() * 255) + 1;
      }

      blobStream.write(uint8Array.buffer);
    }

    const blobResult = await blobStream.end();
    const uint8Array2 = new Uint8Array(4096);

    for (let j = 0; j < uint8Array2.byteLength; j++) {
      uint8Array2[j] = j % 256;
    }

    const blobResult2 = await WriteStorage.storeArrayBufferAsBlob(uint8Array2);
    const blob2AsBase64Result = await WriteStorage.storeBase64StringAsBlob(await readBlobAsBase64PassedIn(blobResult2.hash));
    const referencesResult = await WriteStorage.storeUnversionedObject({
      $type$: 'OneTest$ReferenceTest',
      blob: [blobResult.hash, blobResult2.hash, blob2AsBase64Result.hash]
    });
    const unversionedResult = await WriteStorage.storeUnversionedObject({
      $type$: 'OneTest$KeyValueMap',
      name: 'test 1 Obj',
      keyJsType: 'number',
      valueJsType: 'string',
      item: [{
        key: '42',
        value: ['The answer to everything']
      }]
    });
    const person1Result = await WriteStorage.storeVersionedObject({
      $type$: 'Person',
      email: 'winfried@mail.com'
    });
    const person2Result = await WriteStorage.storeVersionedObject({
      $type$: 'Person',
      email: 'manfred@nowhere.org'
    });
    const versionedResult = await WriteStorage.storeVersionedObject({
      $type$: 'OneTest$Email',
      messageID: 'dummy-123.123@dummy.com',
      from: [person1Result.idHash],
      to: [person1Result.idHash, person2Result.idHash],
      subject: 'Zwei Anhänge',
      date: 1438418318001,
      attachment: [blobResult.hash]
    });
    return Promise.all([unversionedResult, versionedResult, referencesResult]);
  }

  async function createTestObjects() {
    const moduleCode = '"use strict;"\nmodule.exports.createObjects = ' + objectCreationModule.toString();
    const codeCreationResult = await StorageTestInit.createCodeModule('StorageBaseTestCreateTestObjects', moduleCode);
    (0, _chai.expect)(codeCreationResult.obj.$type$).to.equal('Module');
    (0, _chai.expect)(codeCreationResult.obj.name).to.equal('@module/StorageBaseTestCreateTestObjects');
    (0, _chai.expect)(codeCreationResult.obj.requires || []).to.deep.equal([]);
    (0, _chai.expect)(codeCreationResult.obj.code || []).to.equal(await CryptoHelpers.createCryptoHash(moduleCode));
    return await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@module/StorageBaseTestCreateTestObjects',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE
      }
    }, _storage.readBlobAsBase64);
  }

  it('should store various objects', async () => {
    const planResults = await createTestObjects();
    (0, _chai.expect)(planResults.length).to.equal(3);
    const [,, refTest] = planResults;
    const [bStream, bBuffer, bBase64] = refTest.obj.blob;
    const bStreamReadAsBuffer = await (0, _storage.readBlobAsArrayBuffer)(bStream);
    (0, _chai.expect)(bStreamReadAsBuffer.byteLength).to.equal(16 * 64 * 1002);
    const origArrBuffer = new Uint8Array(4096);

    for (let j = 0; j < origArrBuffer.byteLength; j++) {
      origArrBuffer[j] = j % 256;
    }

    (0, _chai.expect)(areArrayBuffersEqual(origArrBuffer.buffer, await (0, _storage.readBlobAsArrayBuffer)(bBuffer))).to.be.true;
    (0, _chai.expect)(areArrayBuffersEqual(origArrBuffer.buffer, await (0, _storage.readBlobAsArrayBuffer)(bBase64))).to.be.true;
  });
  it('should FAIL to store a versioned object unversioned', async () => {
    function objectCreationFAILModule(WriteStorage) {
      return WriteStorage.storeUnversionedObject({
        $type$: 'Person',
        email: 'winfried@mail.com'
      });
    }

    const moduleCode = '"use strict;"\n' + 'module.exports.createObjects = ' + objectCreationFAILModule.toString();
    const codeCreationResult = await StorageTestInit.createCodeModule('StorageBaseTestFAILtoCreateVersionedObject', moduleCode);
    (0, _chai.expect)(codeCreationResult.obj.$type$).to.equal('Module');
    (0, _chai.expect)(codeCreationResult.obj.name).to.equal('@module/StorageBaseTestFAILtoCreateVersionedObject');
    (0, _chai.expect)(codeCreationResult.obj.requires).to.deep.equal([]);
    (0, _chai.expect)(codeCreationResult.obj.code).to.equal(await CryptoHelpers.createCryptoHash(moduleCode));

    try {
      await (0, _storage.createSingleObjectThroughPurePlan)({
        module: '@module/StorageBaseTestFAILtoCreateVersionedObject',
        versionMapPolicy: {
          '*': _storage.VERSION_UPDATES.NONE
        }
      });
    } catch (err) {
      (0, _chai.expect)(err).to.be.instanceof(Error);
      (0, _chai.expect)(err.message).to.include('Object type is versioned');
      (0, _chai.expect)(err.message).to.include('"$type$":"Person"');
    }
  });
  it('should FAIL to store an unversioned object versioned', async () => {
    function objectCreationFAILModule(WriteStorage) {
      return WriteStorage.storeVersionedObject({
        $type$: 'OneTest$KeyValueMap',
        name: 'test 1 Obj',
        keyJsType: 'number',
        valueJsType: 'string',
        item: [{
          key: 42,
          value: ['The answer to everything']
        }]
      });
    }

    const moduleCode = '"use strict;"\n' + 'module.exports.createObjects = ' + objectCreationFAILModule.toString();
    const codeCreationResult = await StorageTestInit.createCodeModule('StorageBaseTestFAILtoCreateUnversionedObject', moduleCode);
    (0, _chai.expect)(codeCreationResult.obj.$type$).to.equal('Module');
    (0, _chai.expect)(codeCreationResult.obj.name).to.equal('@module/StorageBaseTestFAILtoCreateUnversionedObject');
    (0, _chai.expect)(codeCreationResult.obj.requires).to.deep.equal([]);
    (0, _chai.expect)(codeCreationResult.obj.code).to.equal(await CryptoHelpers.createCryptoHash(moduleCode));

    try {
      await (0, _storage.createSingleObjectThroughPurePlan)({
        module: '@module/StorageBaseTestFAILtoCreateUnversionedObject',
        versionMapPolicy: {
          '*': _storage.VERSION_UPDATES.NONE
        }
      });
    } catch (err) {
      (0, _chai.expect)(err).to.be.instanceof(Error);
      (0, _chai.expect)(err.message).to.include('SVO-SO2: The given object is not a versioned object type.');
    }
  });
  const finalPlanObj = {
    $type$: 'Plan',
    parameters: '',
    moduleName: '',
    startTime: 1495478035283,
    endTime: 1495478035323,
    object: [{
      type: 'Person',
      reference: '2'.repeat(64),
      status: 'new',
      timestamp: 0
    }],
    returns: ['2'.repeat(64)]
  };
  it('should store system objects using fixed hash (INTERNAL API)', async () => {
    (0, _chai.expect)(await (0, _storageBase.writeUTF8TextFile)((0, _objectToMicrodata.convertObjToMicrodata)(finalPlanObj), '1'.repeat(64))).to.deep.equal(_storage.CREATION_STATUS.NEW);
  });
  it('should load the system objects using fixed hash (INTERNAL API)', async () => {
    (0, _chai.expect)(await (0, _storage.getObjectWithType)('1'.repeat(64), 'Plan')).to.deep.equal(finalPlanObj);
  });
  it('should FAIL to load a non-existing object', async () => {
    (0, _chai.expect)(await (0, _storage.getObject)('INVALID HASH').catch(err => ({
      isFileNotFoundError: err.name === 'FileNotFoundError'
    }))).to.deep.equal({
      isFileNotFoundError: true
    });
  });
  it('should load versioned object by ID object', async () => {
    const [, emailCreationResult] = await createTestObjects();
    const email = await (0, _storage.getObjectByIdObj)({
      $type$: 'OneTest$Email',
      messageID: 'dummy-123.123@dummy.com'
    });
    (0, _chai.expect)(email.obj).to.deep.equal(emailCreationResult.obj);
  });
  it('should load versioned object by ID hash', async () => {
    const [, emailCreationResult] = await createTestObjects();
    const email = await (0, _storage.getObjectByIdHash)(emailCreationResult.idHash, 'OneTest$Email');
    (0, _chai.expect)(email.obj).to.deep.equal(emailCreationResult.obj);
  });
  it('should FAIL to load non-existing versioned object', async () => {
    try {
      await (0, _storage.getObjectByIdObj)({
        $type$: 'OneTest$Email',
        messageID: 'THIS OBJECT DOES NOT EXIST IN STORAGE'
      });
    } catch (err) {
      (0, _chai.expect)(err.name, err.stack).to.equal('FileNotFoundError');
    }
  });
  it('should create 5 versions of a Person object and get objects by ID-object', async () => {
    const testObj = {
      $type$: 'OneTest$Email',
      messageID: 'randomMsgId@email',
      date: 1573296835671,
      subject: 'Subject line'
    };
    const testObjects = [testObj, Object.assign({}, testObj), Object.assign({}, testObj), Object.assign({}, testObj), Object.assign({}, testObj)];
    testObjects[1].date = 1573296835682;
    testObjects[1].subject = 'Subject line 2';
    testObjects[2].date = 1573296835711;
    testObjects[1].subject = 'Subject line 3';
    testObjects[3].date = 1573296835852;
    testObjects[1].subject = 'Subject line 4';
    testObjects[4].date = 1573296835983;
    testObjects[1].subject = 'Subject line 5';
    await Promise.all(testObjects.map(obj => (0, _promise.serializeWithType)('storage-test', () => (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity'
    }, obj))));
    const versions = await (0, _storage.listVersionsByIdObj)(testObjects[0]);
    (0, _chai.expect)(versions.length).to.equal(5);
    const get1stObject = await (0, _storage.getObjectByIdObj)(testObjects[0], 0);
    (0, _chai.expect)(get1stObject.obj).to.deep.equal(testObjects[0]);
    const get2ndObject = await (0, _storage.getObjectByIdObj)(testObjects[0], 1);
    (0, _chai.expect)(get2ndObject.obj).to.deep.equal(testObjects[1]);
    const get3rdObject = await (0, _storage.getObjectByIdObj)(testObjects[0], 2);
    (0, _chai.expect)(get3rdObject.obj).to.deep.equal(testObjects[2]);
    const get4thObject = await (0, _storage.getObjectByIdObj)(testObjects[0], 3);
    (0, _chai.expect)(get4thObject.obj).to.deep.equal(testObjects[3]);
    const get5thObject = await (0, _storage.getObjectByIdObj)(testObjects[0], 4);
    (0, _chai.expect)(get5thObject.obj).to.deep.equal(testObjects[4]);
    const getLastObject = await (0, _storage.getObjectByIdObj)(testObjects[0]);
    (0, _chai.expect)(getLastObject.obj).to.deep.equal(testObjects[4]);
  });
  it('should fail if the same Plan is being run more than once simultaneously', async () => {
    const obj = {
      $type$: 'Person',
      email: 'otherGuy@demo.com',
      name: 'Other Guy'
    };

    try {
      await Promise.all([(0, _storage.createSingleObjectThroughPurePlan)({
        module: '@one/identity'
      }, obj), (0, _storage.createSingleObjectThroughPurePlan)({
        module: '@one/identity'
      }, obj), (0, _storage.createSingleObjectThroughPurePlan)({
        module: '@one/identity'
      }, obj), (0, _storage.createSingleObjectThroughPurePlan)({
        module: '@one/identity'
      }, obj), (0, _storage.createSingleObjectThroughPurePlan)({
        module: '@one/identity'
      }, obj), (0, _storage.createSingleObjectThroughPurePlan)({
        module: '@one/identity'
      }, obj)]);
    } catch (err) {
      (0, _chai.expect)(err.name).to.equal('Error');
      (0, _chai.expect)(err.message).to.include('PL-NP1: Previous tmp. Plan' + ' 53095bf54db2aa9088df11fcd5aad72cafb67ae5d519775808748c359df14104 module ' + '@one/identity already exists');
    }
  });
  it.skip('should handle the same Plan being started more than once simultaneously', async () => {
    const obj = {
      $type$: 'OneTest$Email',
      messageID: 'randomMsgId-1@email',
      date: 1573296835671,
      subject: 'Subject line'
    };
    await Promise.all([(0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity'
    }, obj), (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity'
    }, obj), (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity'
    }, obj), (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity'
    }, obj), (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity'
    }, obj), (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity'
    }, obj)]);
    const versions = await (0, _storage.listVersionsByIdObj)(obj);
    (0, _chai.expect)(versions.length).to.equal(1);
  });
  it('should create new version map entry when returning existing Plan', async () => {
    const obj = {
      $type$: 'OneTest$Email',
      messageID: 'randomMsgId-2@email',
      date: 1573296838682,
      subject: 'Subject line for test'
    };
    await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity'
    }, obj);
    await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity'
    }, obj);
    await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity'
    }, obj);
    await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity'
    }, obj);
    const versions = await (0, _storage.listVersionsByIdObj)(obj);
    (0, _chai.expect)(versions.length).to.equal(4);
    const {
      planHash,
      hash
    } = versions.shift() || {};
    (0, _chai.expect)(versions.reduce((_prev, {
      planHash: planHash2,
      hash: hash2
    }) => planHash2 === planHash && hash2 === hash, true)).to.be.true;
  });
  it('should always create version map entry for new objects even if policy="NONE"', async () => {
    const obj1 = {
      $type$: 'OneTest$Email',
      messageID: 'randomMsgId-3@email',
      date: 1573296838682,
      subject: 'Subject line for test'
    };
    const obj1Result = await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE
      }
    }, obj1);
    const obj2 = {
      $type$: 'OneTest$Email',
      messageID: 'randomMsgId-3@email',
      date: 1573296838891,
      subject: 'Subject line for the test'
    };
    const obj2Result = await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE
      }
    }, obj2);
    const versions = await (0, _storage.listVersionsByIdObj)(obj1);
    (0, _chai.expect)(versions.length).to.equal(2);
    (0, _chai.expect)(versions[0].hash).to.equal(obj1Result.hash);
    (0, _chai.expect)(versions[1].hash).to.equal(obj2Result.hash);
  });
  it('should test all version map policies using existing objects', async () => {
    let versions;
    const obj1 = {
      $type$: 'OneTest$Email',
      messageID: 'randomMsgId-4@email',
      date: 1573296848781,
      subject: 'Subject line for test'
    };
    const obj1Result = await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity'
    }, obj1);
    const obj2 = Object.assign({}, obj1, {
      date: 1573296853321,
      subject: 'New subject line for test'
    });
    const obj2Result = await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity'
    }, obj2);
    versions = await (0, _storage.listVersionsByIdObj)(obj1);
    (0, _chai.expect)(versions.length).to.equal(2);
    (0, _chai.expect)(versions[0].hash).to.equal(obj1Result.hash);
    (0, _chai.expect)(versions[1].hash).to.equal(obj2Result.hash);
    await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE
      }
    }, obj1);
    versions = await (0, _storage.listVersionsByIdObj)(obj1);
    (0, _chai.expect)(versions.length).to.equal(2);
    (0, _chai.expect)(versions[0].hash).to.equal(obj1Result.hash);
    (0, _chai.expect)(versions[1].hash).to.equal(obj2Result.hash);
    await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE_IF_LATEST
      }
    }, obj2);
    versions = await (0, _storage.listVersionsByIdObj)(obj1);
    (0, _chai.expect)(versions.length).to.equal(2);
    (0, _chai.expect)(versions[0].hash).to.equal(obj1Result.hash);
    (0, _chai.expect)(versions[1].hash).to.equal(obj2Result.hash);
    await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE_IF_LATEST
      }
    }, obj1);
    versions = await (0, _storage.listVersionsByIdObj)(obj1);
    (0, _chai.expect)(versions.length).to.equal(3);
    (0, _chai.expect)(versions[0].hash).to.equal(obj1Result.hash);
    (0, _chai.expect)(versions[1].hash).to.equal(obj2Result.hash);
    (0, _chai.expect)(versions[2].hash).to.equal(obj1Result.hash);
    await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE_IF_CREATED_BY_PLAN
      }
    }, obj1);
    versions = await (0, _storage.listVersionsByIdObj)(obj1);
    (0, _chai.expect)(versions.length).to.equal(3);
    (0, _chai.expect)(versions[0].hash).to.equal(obj1Result.hash);
    (0, _chai.expect)(versions[1].hash).to.equal(obj2Result.hash);
    (0, _chai.expect)(versions[2].hash).to.equal(obj1Result.hash);
    await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE_IF_CREATED_BY_PLAN
      }
    }, obj2);
    versions = await (0, _storage.listVersionsByIdObj)(obj1);
    (0, _chai.expect)(versions.length).to.equal(3);
    (0, _chai.expect)(versions[0].hash).to.equal(obj1Result.hash);
    (0, _chai.expect)(versions[1].hash).to.equal(obj2Result.hash);
    (0, _chai.expect)(versions[2].hash).to.equal(obj1Result.hash);
    await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE_IF_LATEST_AND_CREATED_BY_PLAN
      }
    }, obj1);
    versions = await (0, _storage.listVersionsByIdObj)(obj1);
    (0, _chai.expect)(versions.length).to.equal(3);
    (0, _chai.expect)(versions[0].hash).to.equal(obj1Result.hash);
    (0, _chai.expect)(versions[1].hash).to.equal(obj2Result.hash);
    (0, _chai.expect)(versions[2].hash).to.equal(obj1Result.hash);
    await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE_IF_LATEST_AND_CREATED_BY_PLAN
      }
    }, obj2);
    versions = await (0, _storage.listVersionsByIdObj)(obj1);
    (0, _chai.expect)(versions.length).to.equal(4);
    (0, _chai.expect)(versions[0].hash).to.equal(obj1Result.hash);
    (0, _chai.expect)(versions[1].hash).to.equal(obj2Result.hash);
    (0, _chai.expect)(versions[2].hash).to.equal(obj1Result.hash);
    (0, _chai.expect)(versions[3].hash).to.equal(obj2Result.hash);
  });
  const moduleCodeForRandomPersonObj = `
'use strict;'

const createRandomString = require('@one/system/crypto-helpers.js').createRandomString;

module.exports.createObjects = async function test42(WriteStorage, subject) {
    return WriteStorage.storeVersionedObject({
        $type$: 'OneTest$Email',
        messageID: await createRandomString(15) + '@' + await createRandomString(15),
        date: 1573296835671,
        subject: subject
    });
};
`;
  it('should create a Module obj. and code CLOB using Plan module module-importer', async () => {
    const result = await StorageTestInit.createCodeModule('StorageBaseTestCreateRandomPerson', moduleCodeForRandomPersonObj);
    (0, _chai.expect)(result.obj.$type$).to.equal('Module');
    (0, _chai.expect)(result.obj.name).to.equal('@module/StorageBaseTestCreateRandomPerson');
    (0, _chai.expect)(result.obj.requires).to.deep.equal(['@one/system/crypto-helpers.js']);
    (0, _chai.expect)(result.obj.code).to.equal(await CryptoHelpers.createCryptoHash(moduleCodeForRandomPersonObj));
    const planResult = await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@module/StorageBaseTestCreateRandomPerson'
    }, 'Guy');
    (0, _chai.expect)(planResult.obj.$type$).to.equal('OneTest$Email');
    (0, _chai.expect)(typeof planResult.obj.messageID).to.equal('string');
    (0, _chai.expect)(planResult.obj.messageID.length).to.equal(31);
    (0, _chai.expect)(planResult.obj.subject).to.equal('Guy');
    (0, _chai.expect)((0, _typeChecks.isHash)(planResult.hash)).to.be.true;
    (0, _chai.expect)((0, _typeChecks.isHash)(planResult.idHash)).to.be.true;
    (0, _chai.expect)(planResult.status).to.equal('new');
    (0, _chai.expect)(typeof planResult.timestamp).to.equal('number');
  });
  it('should rollback a Plan that crashes after creating versioned objects', async () => {
    const moduleCodeForCrashingPlan = '"use strict;"\nmodule.exports.createObjects = ' + async function test11(WriteStorage) {
      const fromPersonResult = await WriteStorage.storeVersionedObject({
        $type$: 'Person',
        email: 'from@plan.com'
      });
      const toPersonResult = await WriteStorage.storeVersionedObject({
        $type$: 'Person',
        email: 'to@plan.com'
      });
      await WriteStorage.storeVersionedObject({
        $type$: 'OneTest$Email',
        messageID: 'xyz123-123.123@plan.com',
        from: [fromPersonResult.idHash],
        to: [toPersonResult.idHash],
        subject: 'Rollback Plan',
        date: 1438418318001
      });
      return Promise.reject(new Error('CRASH'));
    }.toString();

    const result = await StorageTestInit.createCodeModule('StorageBaseTestCrashingPlan', moduleCodeForCrashingPlan);
    (0, _chai.expect)(result.obj.$type$).to.equal('Module');
    (0, _chai.expect)(result.obj.name).to.equal('@module/StorageBaseTestCrashingPlan');
    (0, _chai.expect)(result.obj.requires.length).to.equal(0);
    (0, _chai.expect)(result.obj.code).to.equal(await CryptoHelpers.createCryptoHash(moduleCodeForCrashingPlan));
    const filesBeforePlan = new Set(await (0, _storageBase.listAllObjectHashes)());
    const versionMapsBeforePlan = new Set(await (0, _storageBase.listAllIdHashes)());
    const reverseMapsBeforePlan = new Set(await (0, _storageBase.listAllReverseMapNames)());
    const failure = await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@module/StorageBaseTestCrashingPlan',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE
      }
    }).then(() => ({
      isError: false,
      message: ''
    })).catch(err => ({
      isError: err instanceof Error,
      message: err.message
    }));
    (0, _chai.expect)(failure.isError).to.equal(true);
    (0, _chai.expect)(failure.message).to.equal('CRASH');
    const filesAfterPlan = new Set(await (0, _storageBase.listAllObjectHashes)());
    const versionMapsAfterPlan = new Set(await (0, _storageBase.listAllIdHashes)());
    const reverseMapsAfterPlan = new Set(await (0, _storageBase.listAllReverseMapNames)());
    filesBeforePlan.forEach(file => filesAfterPlan.delete(file));
    versionMapsBeforePlan.forEach(file => versionMapsAfterPlan.delete(file));
    reverseMapsBeforePlan.forEach(file => reverseMapsAfterPlan.delete(file));
    (0, _chai.expect)(filesAfterPlan.size).to.equal(6);
    (0, _chai.expect)(versionMapsAfterPlan.size).to.equal(3);
    (0, _chai.expect)(reverseMapsAfterPlan.size).to.equal(2);
  });
  it('should refuse to start instance if "secret" is wrong', async () => {
    const instanceObjInitial = await StorageTestInit.init({
      email: 'test@test.com',
      secret: 'ONE KEY',
      name: 'test',
      dbKey: 'testDb',
      addTypes: false,
      deleteDb: true
    });
    const instanceObj1 = await (0, _storage.getObjectByIdObj)(instanceObjInitial);
    (0, _chai.expect)(instanceObj1.obj.recipe.length).to.equal(0);
    (0, _chai.expect)(instanceObj1.obj.module.length).to.equal(0);
    (0, _instance.closeInstance)();

    async function fn() {
      await StorageTestInit.init({
        email: 'test@test.com',
        secret: 'OTHER KEY',
        name: 'test',
        dbKey: 'testDb',
        addTypes: false,
        deleteDb: false
      });
    }

    const result = await fn().catch(err => err);
    (0, _chai.expect)(result).to.be.instanceof(Error);
    (0, _chai.expect)(result.message).to.contain(isPlatformNodeJs ? 'IC-AUTH' : 'SC-LDENC');
  });
  it('should refuse to start instance if "secret" is skipped', async () => {
    const instanceObjInitial = await StorageTestInit.init({
      email: 'test@test.com',
      secret: 'ONE KEY',
      name: 'test',
      dbKey: 'testDb',
      addTypes: false,
      deleteDb: true
    });
    const instanceObj1 = await (0, _storage.getObjectByIdObj)(instanceObjInitial);
    (0, _chai.expect)(instanceObj1.obj.recipe.length).to.equal(0);
    (0, _chai.expect)(instanceObj1.obj.module.length).to.equal(0);
    (0, _instance.closeInstance)();

    async function fn() {
      await StorageTestInit.init({
        email: 'test@test.com',
        secret: null,
        name: 'test',
        dbKey: 'testDb',
        addTypes: false,
        deleteDb: false
      });
    }

    const result = await fn().catch(err => err);
    (0, _chai.expect)(result).to.be.instanceof(Error);
    (0, _chai.expect)(result.message).to.contain(isPlatformNodeJs ? 'IC-CSKL2' : 'IN-INIT2');
  });
  it('should start instance if "secret" is correct', async () => {
    const instanceObjInitial = await StorageTestInit.init({
      email: 'test@test.com',
      secret: 'ONE KEY',
      name: 'test',
      dbKey: 'testDb',
      addTypes: false,
      deleteDb: true
    });
    const instanceObj1 = await (0, _storage.getObjectByIdObj)(instanceObjInitial);
    (0, _chai.expect)(instanceObj1.obj.recipe.length).to.equal(0);
    (0, _chai.expect)(instanceObj1.obj.module.length).to.equal(0);
    (0, _instance.closeInstance)();

    async function fn() {
      await StorageTestInit.init({
        email: 'test@test.com',
        secret: 'ONE KEY',
        name: 'test',
        dbKey: 'testDb',
        addTypes: false,
        deleteDb: false
      });
    }

    const result = await fn().catch(err => err);
    (0, _chai.expect)(result).to.be.undefined;
  });
  it('(node.js) should start instance if "secret" is null (no auth or encryption)', async () => {
    if (_platform.platform !== _platforms.PLATFORMS.NODE_JS) {
      return;
    }

    const instanceObjInitial = await StorageTestInit.init({
      email: 'test@test.com',
      secret: null,
      name: 'test',
      dbKey: 'testDb',
      addTypes: false,
      deleteDb: true
    });
    const instanceObj1 = await (0, _storage.getObjectByIdObj)(instanceObjInitial);
    (0, _chai.expect)(instanceObj1.obj.recipe.length).to.equal(0);
    (0, _chai.expect)(instanceObj1.obj.module.length).to.equal(0);
    (0, _instance.closeInstance)();

    async function fn() {
      await StorageTestInit.init({
        email: 'test@test.com',
        secret: null,
        name: 'test',
        dbKey: 'testDb',
        addTypes: false,
        deleteDb: false
      });
    }

    const result = await fn().catch(err => err);
    (0, _chai.expect)(result).to.be.undefined;
  });
  it('(browser) should NOT start instance if "secret" is null', async () => {
    if (_platform.platform !== _platforms.PLATFORMS.BROWSER) {
      return;
    }

    async function fn() {
      await StorageTestInit.init({
        email: 'test@test.com',
        secret: null,
        name: 'test',
        dbKey: 'testDb',
        addTypes: false,
        deleteDb: true
      });
    }

    const result = await fn().catch(err => err);
    (0, _chai.expect)(result).to.be.instanceof(Error);
    (0, _chai.expect)(result.code).to.equal('IN-INIT2');
  });
  it('(node.js) should NOT start instance if "secret" is not null 2nd time', async () => {
    if (_platform.platform !== _platforms.PLATFORMS.NODE_JS) {
      return;
    }

    const instanceObjInitial = await StorageTestInit.init({
      email: 'test@test.com',
      secret: null,
      name: 'test',
      dbKey: 'testDb',
      addTypes: false,
      deleteDb: true
    });
    const instanceObj1 = await (0, _storage.getObjectByIdObj)(instanceObjInitial);
    (0, _chai.expect)(instanceObj1.obj.recipe.length).to.equal(0);
    (0, _chai.expect)(instanceObj1.obj.module.length).to.equal(0);
    (0, _instance.closeInstance)();

    async function fn() {
      await StorageTestInit.init({
        email: 'test@test.com',
        secret: 'SECRET',
        name: 'test',
        dbKey: 'testDb',
        addTypes: false,
        deleteDb: false
      });
    }

    const result = await fn().catch(err => err);
    (0, _chai.expect)(result).to.be.instanceof(Error);
    (0, _chai.expect)(result.message).to.contain('IC-AUTH');
  });
  it('should start the instance if key pairs are provided', async () => {
    const instanceKeyOptions = {
      email: 'aqOshJ8q',
      secretEncryptionKey: '5R40+8zV2BBx9nmgHz90OS3PpPi8MGaK3FKltu9vjZ0=',
      secretSignKey: '56hgkT11WMviwE09+f5STtHNfNTQhsQ0SmfwHfayBi3hS9zH77xB1q/BNvyDlzGVdyiGNiCa4GVzZyZ6sA4uvA==',
      publicEncryptionKey: 'n/2bk5lYZ/iJFFLho5IHvjZDP8updIrhUU1Z3s0eJBg=',
      publicSignKey: '4Uvcx++8QdavwTb8g5cxlXcohjYgmuBlc2cmerAOLrw='
    };
    const instanceObjInitial = await StorageTestInit.init(instanceKeyOptions);
    const instanceObj1 = await (0, _storage.getObjectByIdObj)(instanceObjInitial);
    (0, _chai.expect)(instanceObj1.obj.recipe.length).to.equal(0);
    (0, _chai.expect)(instanceObj1.obj.module.length).to.equal(0);
    (0, _instance.closeInstance)();

    async function fn() {
      await StorageTestInit.init(instanceKeyOptions);
    }

    const result = await fn().catch(err => err);
    (0, _chai.expect)(result).to.be.undefined;
  });
  it('(node.js) should start the instance if no secret is provided but key pairs are provided', async () => {
    if (_platform.platform !== _platforms.PLATFORMS.NODE_JS) {
      return;
    }

    const instanceKeyOptions = {
      email: 'aqOshJ8q',
      secretEncryptionKey: '5R40+8zV2BBx9nmgHz90OS3PpPi8MGaK3FKltu9vjZ0=',
      secretSignKey: '56hgkT11WMviwE09+f5STtHNfNTQhsQ0SmfwHfayBi3hS9zH77xB1q/BNvyDlzGVdyiGNiCa4GVzZyZ6sA4uvA==',
      publicEncryptionKey: 'n/2bk5lYZ/iJFFLho5IHvjZDP8updIrhUU1Z3s0eJBg=',
      publicSignKey: '4Uvcx++8QdavwTb8g5cxlXcohjYgmuBlc2cmerAOLrw=',
      secret: null
    };
    const instanceObjInitial = await StorageTestInit.init(instanceKeyOptions);
    const instanceObj1 = await (0, _storage.getObjectByIdObj)(instanceObjInitial);
    (0, _chai.expect)(instanceObj1.obj.recipe.length).to.equal(0);
    (0, _chai.expect)(instanceObj1.obj.module.length).to.equal(0);
    (0, _instance.closeInstance)();

    async function fn() {
      await StorageTestInit.init(instanceKeyOptions);
    }

    const result = await fn().catch(err => err);
    (0, _chai.expect)(result).to.be.undefined;
  });
  it('(node.js) should be able to encrypt/decrypt message with supplied person encryption key', async () => {
    if (_platform.platform !== _platforms.PLATFORMS.NODE_JS) {
      return;
    }

    const instanceKeyOptions = {
      email: 'aqOshJ8q',
      secretEncryptionKey: '5R40+8zV2BBx9nmgHz90OS3PpPi8MGaK3FKltu9vjZ0=',
      secretSignKey: '56hgkT11WMviwE09+f5STtHNfNTQhsQ0SmfwHfayBi3hS9zH77xB1q/BNvyDlzGVdyiGNiCa4GVzZyZ6sA4uvA==',
      publicEncryptionKey: 'n/2bk5lYZ/iJFFLho5IHvjZDP8updIrhUU1Z3s0eJBg=',
      publicSignKey: '4Uvcx++8QdavwTb8g5cxlXcohjYgmuBlc2cmerAOLrw=',
      secret: null
    };
    await StorageTestInit.init(instanceKeyOptions);
    const instanceIdHash = (0, _instance.getInstanceIdHash)();

    if (instanceIdHash === undefined) {
      return;
    }

    const instanceCrypto = (0, _instanceCrypto.createCryptoAPI)(instanceIdHash);
    const personPublicEncKey = instanceCrypto.getPublicEncryptionKeyAsUint8Array();
    const publicEncryptionKey = (0, _base64Js.fromByteArray)(personPublicEncKey);
    (0, _chai.expect)(publicEncryptionKey).to.equal(instanceKeyOptions.publicEncryptionKey);
    const something = (0, _base64Js.toByteArray)('NfNTQhsQ0Smf');
    const encryptedSomething = instanceCrypto.encryptWithPersonPublicKey(personPublicEncKey, something);
    const testSomething = instanceCrypto.decryptWithPersonPublicKey(personPublicEncKey, encryptedSomething);
    (0, _chai.expect)(something).to.deep.equal(testSomething);
  });
  it('should load types stored with an instance', async () => {
    const instanceObjInitial = await StorageTestInit.init({
      email: 'test@test.com',
      name: 'test',
      dbKey: 'testDb',
      addTypes: false,
      deleteDb: true
    });
    const instanceObj1 = await (0, _storage.getObjectByIdObj)(instanceObjInitial);
    (0, _chai.expect)(instanceObj1.obj.recipe.length).to.equal(0);
    (0, _chai.expect)(instanceObj1.obj.module.length).to.equal(0);
    const r1 = await (0, _instance.registerRecipes)(_registerTypes.RECIPES);
    (0, _chai.expect)(r1.obj.$type$).to.equal('Instance');
    (0, _chai.expect)(r1.obj.recipe.length).to.equal(_registerTypes.RECIPES.length);
    const instanceObj2 = await (0, _storage.getObjectByIdObj)(instanceObjInitial);
    (0, _chai.expect)(instanceObj2.obj.recipe.length).to.equal(_registerTypes.RECIPES.length);
    (0, _chai.expect)(instanceObj2.obj.module.length).to.equal(0);
    (0, _instance.closeInstance)();
    const instanceObjReloaded = await StorageTestInit.init({
      email: 'test@test.com',
      name: 'test',
      dbKey: 'testDb',
      addTypes: false,
      deleteDb: false
    });
    (0, _chai.expect)(instanceObjReloaded.recipe.length).to.equal(_registerTypes.RECIPES.length);
    (0, _chai.expect)(instanceObjReloaded.module.length).to.equal(0);

    for (const refObj of instanceObjReloaded.recipe) {
      const recipeObj = await (0, _storage.getObjectWithType)(refObj, 'Recipe');
      (0, _chai.expect)(ObjectRecipes.hasRecipe(recipeObj.name), 'Type not installed: ' + recipeObj.name).to.be.true;
    }
  });
  const instanceOptions = {
    name: 'personA',
    email: 'personA',
    secret: 'personA'
  };
  it.skip('should create an instance, close it and re-open it', async () => {
    if (_platform.platform !== _platforms.PLATFORMS.BROWSER) {
      return;
    }

    if (performance.navigation.type === 0) {
      await (0, _instance.initInstance)({
        name: instanceOptions.name,
        email: instanceOptions.email,
        secret: instanceOptions.email,
        ownerName: instanceOptions.name,
        initialRecipes: [],
        encryptStorage: true
      });
      (0, _instance.closeInstance)();
      window.location.reload();
    }

    if (performance.navigation.type === 1) {
      const instanceIdHash = await (0, _object.calculateIdHashOfObj)({
        $type$: 'Instance',
        name: instanceOptions.name,
        owner: await (0, _object.calculateIdHashOfObj)({
          $type$: 'Person',
          email: instanceOptions.email
        })
      });
      await (0, _storageBase.initStorage)({
        instanceIdHash,
        wipeStorage: false,
        encryptStorage: true,
        name: 'data',
        nHashCharsForSubDirs: 0,
        secretForStorageKey: instanceOptions.secret
      });
      const existingInstance = await (0, _storage.getObjectByIdHash)(instanceIdHash);
      (0, _chai.expect)(existingInstance.obj.$type$).to.be.equal('Instance');
    }
  });

  const moduleCodeForPerfTestSingle = '"use strict;"\nmodule.exports.createObjects = ' + function test12(WriteStorage) {
    const objsPromises = new Array(1000);

    for (let i = 0; i < objsPromises.length; i++) {
      objsPromises[i] = WriteStorage.storeUnversionedObject({
        $type$: 'OneTest$TestUnversioned',
        data: ['Getting it to work with higher values\n' + 'Although most common Unicode values can be represented with one ' + '16-bit number (as expected early on during JavaScript ' + 'standardization) and fromCharCode() can be used to return a single ' + 'character for the most common values (i.e., UCS-2 values which are ' + 'the subset of UTF-16 with the most common characters), in order ' + 'to deal with ALL legal Unicode values (up to 21 bits), ' + 'fromCharCode() alone is inadequate. Since the higher code point ' + 'characters use two (lower value) "surrogate" numbers to form a ' + 'single character, String.fromCodePoint() (part of the ES2015 ' + 'standard) can be used to return such a pair and thus adequately' + ' represent these higher valued characters.']
      });
    }

    return Promise.all(objsPromises);
  }.toString();

  it.skip('should create objects 1-by-1 and measure the time it takes', async function test13() {
    this.timeout(250000);
    const result = await StorageTestInit.createCodeModule('StorageBaseTestCreateUnversionedSingleTest', moduleCodeForPerfTestSingle);
    (0, _chai.expect)(result.obj.$type$).to.equal('Module');
    (0, _chai.expect)(result.obj.name).to.equal('@module/StorageBaseTestCreateUnversionedSingleTest');
    (0, _chai.expect)(result.obj.requires.length).to.equal(0);
    (0, _chai.expect)(result.obj.code).to.equal(await CryptoHelpers.createCryptoHash(moduleCodeForPerfTestSingle));
    const startTime = Date.now();
    console.log('Start one-by-one unversioned obj. creation... (this may take a while)');
    await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@module/StorageBaseTestCreateUnversionedSingleTest',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE
      }
    });
    console.log('Done, duration ' + String((Date.now() - startTime) / 1000) + 's');
  });
});