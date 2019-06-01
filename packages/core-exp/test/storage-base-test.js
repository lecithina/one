'use strict';

import { expect } from 'chai';
import * as CryptoHelpers from '../lib/system/crypto-helpers';
import { closeInstance, registerRecipes } from '../lib/instance';
import * as ObjectUtils from '../lib/util/object';
import * as ObjectRecipes from '../lib/object-recipes';
import { convertObjToMicrodata } from '../lib/object-to-microdata';
import * as PromiseUtils from '../lib/util/promise';
import * as StorageBase from '../lib/system/storage-base';
import { getAllVersionMapEntries } from '../lib/version-map-query';
import { calculatePlanHash } from '../lib/plan-hash';
import { createManyObjectsThroughPurePlan, createSingleObjectThroughPurePlan, CREATION_STATUS, getObjectByIdObj, getObjectWithType, listVersionsByIdObj, VERSION_UPDATES, getObject } from '../lib/storage';
import * as StorageTestInit from './_storage-helpers';
import { RECIPES as TEST_RECIPES } from './_register-types';
import { start } from '../lib/logger';
start({
  types: ['error']
});
describe('Storage base test', () => {
  before(() => StorageTestInit.init());
  it('should create 2x4 FIRST-RUN bootstrap files', async () => {
    const owner = {
      type: 'Person',
      email: 'test@test.com'
    };
    const ownerIdHash = await ObjectUtils.calculateIdHashOfObj(owner);
    const ownerHash = await ObjectUtils.calculateHashOfObj(owner);
    const instance = {
      type: 'Instance',
      ownerId: {
        type: 'ReferenceToId',
        idHash: ownerIdHash
      },
      name: 'test',
      recipe: [],
      module: []
    };
    const instanceIdHash = await ObjectUtils.calculateIdHashOfObj(instance);
    const instanceHash = await ObjectUtils.calculateHashOfObj(instance);
    const planHash = await calculatePlanHash({
      type: 'Plan',
      parameters: '["test",{"email":"test@test.com","type":"Person"}]',
      moduleName: '@one/instance-updater'
    });
    const ownerObjVersionMap = await getAllVersionMapEntries(ownerIdHash);
    const instanceObjVersionMap = await getAllVersionMapEntries(instanceIdHash);
    const ownerObj = await getObjectWithType(ownerObjVersionMap[0].hash, 'Person');
    const instanceObj = await getObjectWithType(instanceObjVersionMap[0].hash, 'Instance');
    const planObj = await getObjectWithType(planHash, 'Plan');
    const ownerTimestamp = ownerObjVersionMap[0].timestamp;
    const instanceTimestamp = instanceObjVersionMap[0].timestamp;
    expect(typeof ownerTimestamp).to.equal('number');
    expect(typeof instanceTimestamp).to.equal('number');
    expect(ownerObjVersionMap).to.deep.equal([{
      timestamp: ownerTimestamp,
      planHash,
      hash: ownerHash
    }]);
    expect(instanceObjVersionMap).to.deep.equal([{
      timestamp: instanceTimestamp,
      planHash,
      hash: instanceHash
    }]);
    expect(ownerObj).to.deep.equal({
      type: 'Person',
      email: 'test@test.com'
    });
    expect(instanceObj).to.deep.equal({
      type: 'Instance',
      ownerId: {
        type: 'ReferenceToId',
        idHash: ownerIdHash
      },
      name: 'test',
      module: [],
      recipe: []
    });
    expect(typeof planObj.startTime).to.equal('number');
    expect(typeof planObj.endTime).to.equal('number');
    expect(typeof planObj.object[0].timestamp).to.equal('number');
    expect(typeof planObj.object[1].timestamp).to.equal('number');
    expect(planObj).to.deep.equal({
      type: 'Plan',
      parameters: '["test",{"email":"test@test.com","type":"Person"}]',
      moduleName: '@one/instance-updater',
      startTime: planObj.startTime,
      endTime: planObj.endTime,
      object: [{
        reference: {
          type: 'Reference',
          hash: ownerObjVersionMap[0].hash
        },
        type: 'Person',
        status: 'new',
        idHash: ownerIdHash,
        timestamp: planObj.object[0].timestamp
      }, {
        reference: {
          type: 'Reference',
          hash: instanceObjVersionMap[0].hash
        },
        type: 'Instance',
        status: 'new',
        idHash: instanceIdHash,
        timestamp: planObj.object[1].timestamp
      }],
      returns: [instanceObjVersionMap[0].hash, ownerObjVersionMap[0].hash]
    });
    expect((await StorageBase.listAllObjectHashes()).sort()).to.deep.equal(['090ec33b3146f929a6d908c3c514df5cab85be16b81003e5424a28048c55c4c1', '9fe0dc7ab6df18f0ccf1bba1821df2c59101997a0c55fcdc5eaaf980ccaf632b', 'f4ea42e2059fbbe5995813bdd357d6285d0c7a2d3804d5af11a8e325bb9f4ae1']);
    expect((await StorageBase.listAllIdHashes()).sort()).to.deep.equal(['4fd5dc77f40729f991f6e4f988a7387c0bba922e1b5a8f6b58c740a699729a09', 'cd6325a308ce2796d01a4f156d002cbb91df1f541c9d6bd57f0523b2e0e9763d']);
  });
  it('should detect file types of the startup files', async () => {
    const files = await StorageBase.listAllObjectHashes();
    const types = await Promise.all(files.map(StorageBase.getFileType));
    expect(types.sort()).to.deep.equal(['Instance', 'Person', 'Plan']);
  });

  async function objectCreationModule(WriteStorage) {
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
    const unversionedResult = await WriteStorage.storeUnversionedObject({
      type: 'OneTest$KeyValueMap',
      name: 'test 1 Obj',
      keyJsType: 'number',
      valueJsType: 'string',
      item: [{
        key: '42',
        value: ['The answer to everything']
      }]
    });
    const person1Result = await WriteStorage.storeVersionedObject({
      type: 'Person',
      email: 'winfried@mail.com'
    });
    const person2Result = await WriteStorage.storeVersionedObject({
      type: 'Person',
      email: 'manfred@nowhere.org'
    });
    const versionedResult = await WriteStorage.storeVersionedObject({
      type: 'OneTest$Email',
      messageID: 'dummy-123.123@dummy.com',
      from: [{
        type: 'ReferenceToId',
        idHash: person1Result.idHash
      }],
      to: [{
        type: 'ReferenceToId',
        idHash: person1Result.idHash
      }, {
        type: 'ReferenceToId',
        idHash: person2Result.idHash
      }],
      subject: 'Zwei Anhänge',
      date: 1438418318001,
      attachment: [{
        type: 'ReferenceToBlob',
        hash: blobResult.hash
      }]
    });
    return Promise.all([unversionedResult, versionedResult]);
  }

  it('should store various objects', async () => {
    const moduleCode = '"use strict;"\n' + 'module.exports.createObjects = ' + (await objectCreationModule.toString());
    const codeCreationResult = await StorageTestInit.createCodeModule('CreateVariousObjects', moduleCode);
    expect(codeCreationResult.obj.type).to.equal('Module');
    expect(codeCreationResult.obj.name).to.equal('@module/CreateVariousObjects');
    expect(codeCreationResult.obj.requires).to.deep.equal([]);
    expect(codeCreationResult.obj.code).to.deep.equal({
      type: 'ReferenceToClob',
      hash: await CryptoHelpers.createCryptoHash(moduleCode)
    });
    const planResults = await createManyObjectsThroughPurePlan({
      module: '@module/CreateVariousObjects',
      versionMapPolicy: {
        '*': VERSION_UPDATES.NONE
      }
    });
    expect(planResults.length).to.equal(2);
  });
  it('should FAIL to store a versioned object unversioned', async () => {
    const objectCreationFAILModule = WriteStorage => WriteStorage.storeUnversionedObject({
      type: 'Person',
      email: 'winfried@mail.com'
    });

    const moduleCode = '"use strict;"\n' + 'module.exports.createObjects = ' + (await objectCreationFAILModule.toString());
    const codeCreationResult = await StorageTestInit.createCodeModule('FAILtoCreateVersionedObject', moduleCode);
    expect(codeCreationResult.obj.type).to.equal('Module');
    expect(codeCreationResult.obj.name).to.equal('@module/FAILtoCreateVersionedObject');
    expect(codeCreationResult.obj.requires).to.deep.equal([]);
    expect(codeCreationResult.obj.code).to.deep.equal({
      type: 'ReferenceToClob',
      hash: await CryptoHelpers.createCryptoHash(moduleCode)
    });

    try {
      await createSingleObjectThroughPurePlan({
        module: '@module/FAILtoCreateVersionedObject',
        versionMapPolicy: {
          '*': VERSION_UPDATES.NONE
        }
      });
    } catch (err) {
      expect(err).to.be.instanceof(TypeError);
      expect(err.message).to.include('Object type "Person" is versioned');
    }
  });
  it('should FAIL to store an unversioned object versioned', async () => {
    const objectCreationFAILModule = WriteStorage => WriteStorage.storeVersionedObject({
      type: 'OneTest$KeyValueMap',
      name: 'test 1 Obj',
      keyJsType: 'number',
      valueJsType: 'string',
      item: [{
        key: 42,
        value: ['The answer to everything']
      }]
    });

    const moduleCode = '"use strict;"\n' + 'module.exports.createObjects = ' + (await objectCreationFAILModule.toString());
    const codeCreationResult = await StorageTestInit.createCodeModule('FAILtoCreateUnversionedObject', moduleCode);
    expect(codeCreationResult.obj.type).to.equal('Module');
    expect(codeCreationResult.obj.name).to.equal('@module/FAILtoCreateUnversionedObject');
    expect(codeCreationResult.obj.requires).to.deep.equal([]);
    expect(codeCreationResult.obj.code).to.deep.equal({
      type: 'ReferenceToClob',
      hash: await CryptoHelpers.createCryptoHash(moduleCode)
    });

    try {
      await createSingleObjectThroughPurePlan({
        module: '@module/FAILtoCreateUnversionedObject',
        versionMapPolicy: {
          '*': VERSION_UPDATES.NONE
        }
      });
    } catch (err) {
      expect(err).to.be.instanceof(TypeError);
      expect(err.message).to.include('OneTest$KeyValueMap is not a versioned object type');
    }
  });
  const finalPlanObj = {
    type: 'Plan',
    parameters: '',
    moduleName: '',
    startTime: 1495478035283,
    endTime: 1495478035323,
    object: [{
      type: 'Person',
      reference: {
        type: 'Reference',
        hash: '2222222222222222222222222222222222222222222222222222222222222222'
      },
      status: 'new',
      timestamp: 0
    }],
    returns: ['2222222222222222222222222222222222222222222222222222222222222222']
  };
  it('should store system objects using fixed hash (INTERNAL API)', async () => {
    expect((await StorageBase.writeUTF8TextFile(convertObjToMicrodata(finalPlanObj), '1111111111111111111111111111111111111111111111111111111111111111'))).to.deep.equal(CREATION_STATUS.NEW);
  });
  it('should load the system objects using fixed hash (INTERNAL API)', async () => {
    expect((await getObjectWithType('1111111111111111111111111111111111111111111111111111111111111111', 'Plan'))).to.deep.equal(finalPlanObj);
  });
  it('should FAIL to load a non-existing object', async () => {
    expect((await getObject('INVALID HASH').catch(err => ({
      isFileNotFoundError: err.name === 'FileNotFoundError'
    })))).to.deep.equal({
      isFileNotFoundError: true
    });
  });
  it('should FAIL to load non-existing versioned object', async () => {
    try {
      await getObjectByIdObj({
        type: 'OneTest$Email',
        messageID: 'THIS OBJECT DOES NOT EXIST IN STORAGE'
      });
    } catch (err) {
      expect(err.name, err.stack).to.equal('FileNotFoundError');
    }
  });
  it('should create 5 versions of a Person object and get objects by ID-object', async () => {
    const testPersonIdObj = {
      type: 'Person',
      email: 'tester@demo.com'
    };
    const testObjects = [testPersonIdObj, Object.assign({}, testPersonIdObj), Object.assign({}, testPersonIdObj), Object.assign({}, testPersonIdObj), Object.assign({}, testPersonIdObj)];
    testObjects[1].name = 'Franz I: Xaver';
    testObjects[2].name = 'Franz II. Xaver';
    testObjects[3].name = 'Franz III. Xaver';
    testObjects[4].name = 'Franz IV. Xaver';
    await Promise.all(testObjects.map(obj => PromiseUtils.serializeWithType('storage-test', () => createSingleObjectThroughPurePlan({
      module: '@one/identity'
    }, obj))));
    const versions = await listVersionsByIdObj(testObjects[0]);
    expect(versions.length).to.equal(5);
    const get1stObject = await getObjectByIdObj(testObjects[0], 0);
    expect(get1stObject.obj).to.deep.equal(testObjects[0]);
    const get2ndObject = await getObjectByIdObj(testObjects[0], 1);
    expect(get2ndObject.obj).to.deep.equal(testObjects[1]);
    const get3rdObject = await getObjectByIdObj(testObjects[0], 2);
    expect(get3rdObject.obj).to.deep.equal(testObjects[2]);
    const get4thObject = await getObjectByIdObj(testObjects[0], 3);
    expect(get4thObject.obj).to.deep.equal(testObjects[3]);
    const get5thObject = await getObjectByIdObj(testObjects[0], 4);
    expect(get5thObject.obj).to.deep.equal(testObjects[4]);
    const getLastObject = await getObjectByIdObj(testObjects[0]);
    expect(getLastObject.obj).to.deep.equal(testObjects[4]);
  });
  it('should fail if the same Plan is being run more than once simultaneously', async () => {
    const obj = {
      type: 'Person',
      email: 'otherGuy@demo.com',
      name: 'Other Guy'
    };

    try {
      await Promise.all([createSingleObjectThroughPurePlan({
        module: '@one/identity'
      }, obj), createSingleObjectThroughPurePlan({
        module: '@one/identity'
      }, obj), createSingleObjectThroughPurePlan({
        module: '@one/identity'
      }, obj), createSingleObjectThroughPurePlan({
        module: '@one/identity'
      }, obj), createSingleObjectThroughPurePlan({
        module: '@one/identity'
      }, obj), createSingleObjectThroughPurePlan({
        module: '@one/identity'
      }, obj)]);
    } catch (err) {
      expect(err.name).to.equal('Error');
      expect(err.message).to.include('Previous tmp. Plan ceff31f390220b1128059896a0cb9250bcff8e0a891a6df10684d771b1f73c20 (@one/identity) already exists');
    }
  });
  it.skip('should handle the same Plan being started more than once simultaneously', async () => {
    const obj = {
      type: 'Person',
      email: 'otherGuy@demo.com',
      name: 'Other Guy'
    };
    await Promise.all([createSingleObjectThroughPurePlan({
      module: '@one/identity'
    }, obj), createSingleObjectThroughPurePlan({
      module: '@one/identity'
    }, obj), createSingleObjectThroughPurePlan({
      module: '@one/identity'
    }, obj), createSingleObjectThroughPurePlan({
      module: '@one/identity'
    }, obj), createSingleObjectThroughPurePlan({
      module: '@one/identity'
    }, obj), createSingleObjectThroughPurePlan({
      module: '@one/identity'
    }, obj)]);
    const versions = await listVersionsByIdObj(obj);
    expect(versions.length).to.equal(1);
  });
  it('should create new version map entry when returning existing Plan', async () => {
    const obj = {
      type: 'Person',
      email: 'different_guy@demo.com',
      name: 'Different Guy'
    };
    await createSingleObjectThroughPurePlan({
      module: '@one/identity'
    }, obj);
    await createSingleObjectThroughPurePlan({
      module: '@one/identity'
    }, obj);
    await createSingleObjectThroughPurePlan({
      module: '@one/identity'
    }, obj);
    await createSingleObjectThroughPurePlan({
      module: '@one/identity'
    }, obj);
    const versions = await listVersionsByIdObj(obj);
    expect(versions.length).to.equal(4);
    const {
      planHash,
      hash
    } = versions.shift() || {};
    expect(versions.reduce((_prev, {
      timestamp,
      planHash: planHash2,
      hash: hash2
    }) => planHash2 === planHash && hash2 === hash, true)).to.be.true;
  });
  it('should always create a version map entry for new objects even when the policy is "NONE"', async () => {
    const obj1 = {
      type: 'Person',
      email: 'very_different_guy@demo.com',
      name: 'Very Different Guy'
    };
    const obj1Result = await createSingleObjectThroughPurePlan({
      module: '@one/identity',
      versionMapPolicy: {
        '*': VERSION_UPDATES.NONE
      }
    }, obj1);
    const obj2 = {
      type: 'Person',
      email: 'very_different_guy@demo.com',
      name: 'Different Name Same Guy'
    };
    const obj2Result = await createSingleObjectThroughPurePlan({
      module: '@one/identity',
      versionMapPolicy: {
        '*': VERSION_UPDATES.NONE
      }
    }, obj2);
    const versions = await listVersionsByIdObj(obj1);
    expect(versions.length).to.equal(2);
    expect(versions[0].hash).to.equal(obj1Result.hash);
    expect(versions[1].hash).to.equal(obj2Result.hash);
  });
  it('should test all version map policies using existing objects', async () => {
    let versions;
    const obj1 = {
      type: 'Person',
      email: 'versionMapPoliciesTest@demo.com',
      name: 'The Name'
    };
    const obj1Result = await createSingleObjectThroughPurePlan({
      module: '@one/identity'
    }, obj1);
    const obj2 = Object.assign({}, obj1, {
      name: 'The Other Name'
    });
    const obj2Result = await createSingleObjectThroughPurePlan({
      module: '@one/identity'
    }, obj2);
    versions = await listVersionsByIdObj(obj1);
    expect(versions.length).to.equal(2);
    expect(versions[0].hash).to.equal(obj1Result.hash);
    expect(versions[1].hash).to.equal(obj2Result.hash);
    await createSingleObjectThroughPurePlan({
      module: '@one/identity',
      versionMapPolicy: {
        '*': VERSION_UPDATES.NONE
      }
    }, obj1);
    versions = await listVersionsByIdObj(obj1);
    expect(versions.length).to.equal(2);
    expect(versions[0].hash).to.equal(obj1Result.hash);
    expect(versions[1].hash).to.equal(obj2Result.hash);
    await createSingleObjectThroughPurePlan({
      module: '@one/identity',
      versionMapPolicy: {
        '*': VERSION_UPDATES.NONE_IF_LATEST
      }
    }, obj2);
    versions = await listVersionsByIdObj(obj1);
    expect(versions.length).to.equal(2);
    expect(versions[0].hash).to.equal(obj1Result.hash);
    expect(versions[1].hash).to.equal(obj2Result.hash);
    await createSingleObjectThroughPurePlan({
      module: '@one/identity',
      versionMapPolicy: {
        '*': VERSION_UPDATES.NONE_IF_LATEST
      }
    }, obj1);
    versions = await listVersionsByIdObj(obj1);
    expect(versions.length).to.equal(3);
    expect(versions[0].hash).to.equal(obj1Result.hash);
    expect(versions[1].hash).to.equal(obj2Result.hash);
    expect(versions[2].hash).to.equal(obj1Result.hash);
    await createSingleObjectThroughPurePlan({
      module: '@one/identity',
      versionMapPolicy: {
        '*': VERSION_UPDATES.NONE_IF_CREATED_BY_PLAN
      }
    }, obj1);
    versions = await listVersionsByIdObj(obj1);
    expect(versions.length).to.equal(3);
    expect(versions[0].hash).to.equal(obj1Result.hash);
    expect(versions[1].hash).to.equal(obj2Result.hash);
    expect(versions[2].hash).to.equal(obj1Result.hash);
    await createSingleObjectThroughPurePlan({
      module: '@one/identity',
      versionMapPolicy: {
        '*': VERSION_UPDATES.NONE_IF_CREATED_BY_PLAN
      }
    }, obj2);
    versions = await listVersionsByIdObj(obj1);
    expect(versions.length).to.equal(3);
    expect(versions[0].hash).to.equal(obj1Result.hash);
    expect(versions[1].hash).to.equal(obj2Result.hash);
    expect(versions[2].hash).to.equal(obj1Result.hash);
    await createSingleObjectThroughPurePlan({
      module: '@one/identity',
      versionMapPolicy: {
        '*': VERSION_UPDATES.NONE_IF_LATEST_AND_CREATED_BY_PLAN
      }
    }, obj1);
    versions = await listVersionsByIdObj(obj1);
    expect(versions.length).to.equal(3);
    expect(versions[0].hash).to.equal(obj1Result.hash);
    expect(versions[1].hash).to.equal(obj2Result.hash);
    expect(versions[2].hash).to.equal(obj1Result.hash);
    await createSingleObjectThroughPurePlan({
      module: '@one/identity',
      versionMapPolicy: {
        '*': VERSION_UPDATES.NONE_IF_LATEST_AND_CREATED_BY_PLAN
      }
    }, obj2);
    versions = await listVersionsByIdObj(obj1);
    expect(versions.length).to.equal(4);
    expect(versions[0].hash).to.equal(obj1Result.hash);
    expect(versions[1].hash).to.equal(obj2Result.hash);
    expect(versions[2].hash).to.equal(obj1Result.hash);
    expect(versions[3].hash).to.equal(obj2Result.hash);
  });
  const moduleCodeForRandomPersonObj = `
'use strict;'

const createRandomHexString = require('@one/system/crypto-helpers.js').createRandomHexString;

module.exports.createObjects = function (WriteStorage, name) {
    return WriteStorage.storeVersionedObject({
        type: 'Person',
        email: createRandomHexString(15) + '@' + createRandomHexString(15) + '.com',
        name
    });
};
`;
  it('should create a Module object and code CLOB using Plan module "lib/module-importer"', async () => {
    const result = await StorageTestInit.createCodeModule('CreateRandomPerson', moduleCodeForRandomPersonObj);
    expect(result.obj.type).to.equal('Module');
    expect(result.obj.name).to.equal('@module/CreateRandomPerson');
    expect(result.obj.requires).to.deep.equal(['@one/system/crypto-helpers.js']);
    expect(result.obj.code).to.deep.equal({
      type: 'ReferenceToClob',
      hash: await CryptoHelpers.createCryptoHash(moduleCodeForRandomPersonObj)
    });
  });
  it('should rollback a Plan that crashes after creating versioned objects', async () => {
    const moduleCodeForCrashingPlan = '"use strict;"\nmodule.exports.createObjects = ' + async function (WriteStorage) {
      const fromPersonResult = await WriteStorage.storeVersionedObject({
        type: 'Person',
        email: 'from@plan.com',
        name: 'Mr. From'
      });
      const toPersonResult = await WriteStorage.storeVersionedObject({
        type: 'Person',
        email: 'to@plan.com',
        name: 'Mr. To'
      });
      await WriteStorage.storeVersionedObject({
        type: 'OneTest$Email',
        messageID: 'xyz123.123@plan.com',
        from: [{
          type: 'ReferenceToId',
          idHash: fromPersonResult.idHash
        }],
        to: [{
          type: 'ReferenceToId',
          idHash: toPersonResult.idHash
        }],
        subject: 'Rollback Plan',
        date: 1438418318001
      });
      return Promise.reject(new Error('CRASH'));
    }.toString();

    const result = await StorageTestInit.createCodeModule('CrashingPlan', moduleCodeForCrashingPlan);
    expect(result.obj.type).to.equal('Module');
    expect(result.obj.name).to.equal('@module/CrashingPlan');
    expect(result.obj.requires.length).to.equal(0);
    expect(result.obj.code).to.deep.equal({
      type: 'ReferenceToClob',
      hash: await CryptoHelpers.createCryptoHash(moduleCodeForCrashingPlan)
    });
    await createSingleObjectThroughPurePlan({
      module: '@one/identity'
    }, {
      type: 'Person',
      email: 'from@plan.com',
      name: 'First Version of Mr. From'
    });
    const filesBeforePlan = new Set((await StorageBase.listAllObjectHashes()));
    const versionMapsBeforePlan = new Set((await StorageBase.listAllIdHashes()));
    const reverseMapsBeforePlan = new Set((await StorageBase.listAllReverseMapNames()));
    const failure = await createSingleObjectThroughPurePlan({
      module: '@module/CrashingPlan',
      versionMapPolicy: {
        '*': VERSION_UPDATES.NONE
      }
    }).then(() => ({
      isError: false,
      message: ''
    })).catch(err => ({
      isError: err instanceof Error,
      message: err.message
    }));
    expect(failure.isError).to.equal(true);
    expect(failure.message).to.equal('CRASH');
    const filesAfterPlan = new Set((await StorageBase.listAllObjectHashes()));
    const versionMapsAfterPlan = new Set((await StorageBase.listAllIdHashes()));
    const reverseMapsAfterPlan = new Set((await StorageBase.listAllReverseMapNames()));
    filesBeforePlan.forEach(file => filesAfterPlan.delete(file));
    versionMapsBeforePlan.forEach(file => versionMapsAfterPlan.delete(file));
    reverseMapsBeforePlan.forEach(file => reverseMapsAfterPlan.delete(file));
    expect(filesAfterPlan.size).to.equal(3);
    expect(versionMapsAfterPlan.size).to.equal(2);
    expect(reverseMapsAfterPlan.size).to.equal(2);
  });
  it('should load types stored with an instance', async () => {
    const instanceObjInitial = await StorageTestInit.init('test@test.com', 'test', 'testDb', true, false, true);
    const instanceObj1 = await getObjectByIdObj(instanceObjInitial);
    expect(instanceObj1.obj.recipe.length).to.equal(0);
    expect(instanceObj1.obj.module.length).to.equal(0);
    const r1 = await registerRecipes(TEST_RECIPES);
    expect(r1.length).to.equal(TEST_RECIPES.length + 1);
    const instanceObj2 = await getObjectByIdObj(instanceObjInitial);
    expect(instanceObj2.obj.recipe.length).to.equal(TEST_RECIPES.length);
    expect(instanceObj2.obj.module.length).to.equal(0);
    closeInstance();
    const instanceObjReloaded = await StorageTestInit.init('test@test.com', 'test', 'testDb', false, false, false);
    expect(instanceObjReloaded.recipe.length).to.equal(TEST_RECIPES.length);
    expect(instanceObjReloaded.module.length).to.equal(0);

    for (const refObj of instanceObjReloaded.recipe) {
      const recipeObj = await getObjectWithType(refObj.hash, 'Recipe');
      expect(ObjectRecipes.hasRecipe(recipeObj.name), 'Type not installed: ' + recipeObj.name).to.be.true;
    }
  });

  const moduleCodeForPerfTestSingle = '"use strict;"\nmodule.exports.createObjects = ' + function (WriteStorage) {
    const objsPromises = new Array(1000);

    for (let i = 0; i < objsPromises.length; i++) {
      objsPromises[i] = WriteStorage.storeUnversionedObject({
        type: 'OneTest$TestUnversioned',
        data: ['Getting it to work with higher values\n' + 'Although most common Unicode values can be represented with one 16-bit' + ' number (as expected early on during JavaScript standardization) and' + ' fromCharCode() can be used to return a single character for the most' + ' common values (i.e., UCS-2 values which are the subset of UTF-16 with' + ' the most common characters), in order to deal with ALL legal Unicode' + ' values (up to 21 bits), fromCharCode() alone is inadequate. Since the' + ' higher code point characters use two (lower value) "surrogate" numbers' + ' to form a single character, String.fromCodePoint() (part of the ES2015' + ' standard) can be used to return such a pair and thus adequately' + ' represent these higher valued characters.']
      });
    }

    return Promise.all(objsPromises);
  }.toString();

  it.skip('should create objects in one by one and measure the time it takes', async function () {
    this.timeout(250000);
    const result = await StorageTestInit.createCodeModule('CreateUnversionedSingleTest', moduleCodeForPerfTestSingle);
    expect(result.obj.type).to.equal('Module');
    expect(result.obj.name).to.equal('@module/CreateUnversionedSingleTest');
    expect(result.obj.requires.length).to.equal(0);
    expect(result.obj.code).to.equal({
      type: 'ReferenceToClob',
      hash: await CryptoHelpers.createCryptoHash(moduleCodeForPerfTestSingle)
    });
    const start = Date.now();
    console.log('Start one-by-one unversioned obj. creation... (this may take a while)');
    await createManyObjectsThroughPurePlan({
      module: '@module/CreateUnversionedSingleTest',
      versionMapPolicy: {
        '*': VERSION_UPDATES.NONE
      }
    });
    console.log('Done, duration ' + String((Date.now() - start) / 1000) + 's');
  });

  const moduleCodeForPerfTestBulk = '"use strict;"\nmodule.exports.createObjects = ' + function (WriteStorage) {
    const objs = new Array(1000);

    for (let i = 0; i < objs.length; i++) {
      objs[i] = {
        type: 'OneTest$TestUnversioned',
        data: ['Getting it to work with higher values\n' + 'Although most common Unicode values can be represented with one 16-bit' + ' number (as expected early on during JavaScript standardization) and' + ' fromCharCode() can be used to return a single character for the most' + ' common values (i.e., UCS-2 values which are the subset of UTF-16 with' + ' the most common characters), in order to deal with ALL legal Unicode' + ' values (up to 21 bits), fromCharCode() alone is inadequate. Since the' + ' higher code point characters use two (lower value) "surrogate" numbers' + ' to form a single character, String.fromCodePoint() (part of the ES2015' + ' standard) can be used to return such a pair and thus adequately' + ' represent these higher valued characters.']
      };
    }

    return WriteStorage.storeUnversionedObjects(objs);
  }.toString();

  it.skip('should create objects in bulk and measure the time it takes', async function () {
    this.timeout(250000);
    const result = await StorageTestInit.createCodeModule('CreateUnversionedBulkTest', moduleCodeForPerfTestBulk);
    expect(result.obj.type).to.equal('Module');
    expect(result.obj.name).to.equal('@module/CreateUnversionedBulkTest');
    expect(result.obj.requires.length).to.equal(0);
    expect(result.obj.code).to.equal({
      type: 'ReferenceToClob',
      hash: await CryptoHelpers.createCryptoHash(moduleCodeForPerfTestBulk)
    });
    const start = Date.now();
    console.log('Start bulk unversioned obj. creation... (this may take a while)');
    await createManyObjectsThroughPurePlan({
      module: '@module/CreateUnversionedBulkTest',
      versionMapPolicy: {
        '*': VERSION_UPDATES.NONE
      }
    });
    console.log('Done, duration ' + String((Date.now() - start) / 1000) + 's');
  });
  after(() => StorageTestInit.deleteTestDB());
});