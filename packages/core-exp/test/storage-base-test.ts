/* eslint-disable no-console, arrow-parens, no-await-in-loop, @typescript-eslint/no-var-requires */

import {
    Instance,
    Person,
    Plan,
    Recipe,
    SHA256Hash,
    OneTest$KeyValueMap,
    OneTest$Email,
    OneTest$ReferenceTest,
    ReferenceToBlob
} from '@OneCoreTypes';

import {expect} from 'chai';

import {closeInstance, registerRecipes} from '../lib/instance';
// Load the logger module - it will listen on the MessageBus and log certain events
import {start} from '../lib/logger';
import * as ObjectRecipes from '../lib/object-recipes';
import {convertObjToMicrodata} from '../lib/object-to-microdata';
import {calculatePlanHash} from '../lib/plan-hash';
import {
    createManyObjectsThroughPurePlan,
    createSingleObjectThroughPurePlan,
    CREATION_STATUS,
    getObject,
    getObjectByIdHash,
    getObjectByIdObj,
    getObjectWithType,
    listVersionsByIdObj,
    readBlobAsArrayBuffer,
    readBlobAsBase64,
    VERSION_UPDATES,
    VersionedObjectResult,
    VersionMapEntry,
    WriteStorageApi,
    UnversionedObjectResult
} from '../lib/storage';

import * as CryptoHelpers from '../lib/system/crypto-helpers';
import * as StorageBase from '../lib/system/storage-base';
import * as ObjectUtils from '../lib/util/object';
import * as PromiseUtils from '../lib/util/promise';
import {getAllVersionMapEntries} from '../lib/version-map-query';
import {RECIPES as TEST_RECIPES} from './_register-types';

import * as StorageTestInit from './_storage-helpers';

start({types: ['error']});

/**
 * Helper function to compare two ArrayBuffers
 * @param {ArrayBuffer} buf1
 * @param {ArrayBuffer} buf2
 * @returns {boolean}
 */
function areArrayBuffersEqual(buf1: ArrayBuffer, buf2: ArrayBuffer): boolean {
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

    it('should create 2x4 FIRST-RUN bootstrap files', async () => {
        const owner: Person = {
            type: 'Person',
            email: 'test@test.com'
        };

        // 4 objects for Person (includes Plan, and version map)
        const ownerIdHash = await ObjectUtils.calculateIdHashOfObj(owner);
        const ownerHash = await ObjectUtils.calculateHashOfObj(owner);

        const instance: Instance = {
            type: 'Instance',
            ownerId: {
                type: 'ReferenceToId',
                idHash: ownerIdHash
            },
            name: 'test',
            recipe: [],
            module: []
        };

        // 4 objects for Instance (includes Plan, and version map)
        const instanceIdHash = await ObjectUtils.calculateIdHashOfObj(instance);
        const instanceHash = await ObjectUtils.calculateHashOfObj(instance);

        const planHash = await calculatePlanHash({
            type: 'Plan',
            parameters: '["test",{"email":"test@test.com","type":"Person"}]',
            moduleName: '@one/instance-updater'
        });

        // const allStartupFiles = await StorageBase.listAllObjectHashes();
        // const actualObjects = new Map(
        //     (
        //         await Promise.all(
        //             allStartupFiles.map(file =>
        //                 StorageBase.readUTF8TextFile(file)
        //             )
        //         )
        //     )
        //     .map((obj, index) => [allStartupFiles[index], obj])
        // );

        const ownerObjVersionMap = await getAllVersionMapEntries(ownerIdHash);
        const instanceObjVersionMap = await getAllVersionMapEntries(instanceIdHash);
        const ownerObj = await getObjectWithType(ownerObjVersionMap[0].hash, 'Person');
        const instanceObj = await getObjectWithType(instanceObjVersionMap[0].hash, 'Instance');

        const planObj = await getObjectWithType(planHash, 'Plan');

        const ownerTimestamp = ownerObjVersionMap[0].timestamp;
        const instanceTimestamp = instanceObjVersionMap[0].timestamp;
        expect(typeof ownerTimestamp).to.equal('number');
        expect(typeof instanceTimestamp).to.equal('number');

        expect(ownerObjVersionMap).to.deep.equal([
            {timestamp: ownerTimestamp, planHash, hash: ownerHash}
        ]);
        expect(instanceObjVersionMap).to.deep.equal([
            {timestamp: instanceTimestamp, planHash, hash: instanceHash}
        ]);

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

        // We don't know the exact timestamp, checking for "number" should be enough
        expect(typeof planObj.startTime).to.equal('number');
        expect(typeof planObj.endTime).to.equal('number');
        // @ts-ignore - object is not undefined
        expect(typeof planObj.object[0].timestamp).to.equal('number');
        // @ts-ignore - object is not undefined
        expect(typeof planObj.object[1].timestamp).to.equal('number');
        expect(planObj).to.deep.equal({
            type: 'Plan',
            parameters: '["test",{"email":"test@test.com","type":"Person"}]',
            moduleName: '@one/instance-updater',
            startTime: planObj.startTime, // i.e. no check - unpredictable value
            endTime: planObj.endTime, // i.e. no check - unpredictable value
            object: [
                {
                    reference: {
                        type: 'Reference',
                        hash: ownerObjVersionMap[0].hash
                    },
                    type: 'Person',
                    status: 'new',
                    idHash: ownerIdHash,
                    // @ts-ignore - object is not undefined
                    timestamp: planObj.object[0].timestamp
                },
                {
                    reference: {
                        type: 'Reference',
                        hash: instanceObjVersionMap[0].hash
                    },
                    type: 'Instance',
                    status: 'new',
                    idHash: instanceIdHash,
                    // @ts-ignore - object is not undefined
                    timestamp: planObj.object[1].timestamp
                }
            ],
            returns: [instanceObjVersionMap[0].hash, ownerObjVersionMap[0].hash]
        });
        // VersionMap and Plan objects are FIXED HASH, so the unpredictable final Plan properties
        // startTime, endTime and object creation results don't matter
        expect((await StorageBase.listAllObjectHashes()).sort()).to.deep.equal([
            '090ec33b3146f929a6d908c3c514df5cab85be16b81003e5424a28048c55c4c1',
            '9fe0dc7ab6df18f0ccf1bba1821df2c59101997a0c55fcdc5eaaf980ccaf632b',
            'f4ea42e2059fbbe5995813bdd357d6285d0c7a2d3804d5af11a8e325bb9f4ae1'
        ]);
        expect((await StorageBase.listAllIdHashes()).sort()).to.deep.equal([
            '4fd5dc77f40729f991f6e4f988a7387c0bba922e1b5a8f6b58c740a699729a09',
            'cd6325a308ce2796d01a4f156d002cbb91df1f541c9d6bd57f0523b2e0e9763d'
        ]);
    });

    // ======================================================================================
    // UNVERSIONED TESTS
    // ======================================================================================

    it('should detect file types of the startup files', async () => {
        const files = await StorageBase.listAllObjectHashes();

        const types = await Promise.all(files.map(StorageBase.getFileType));

        expect(types.sort()).to.deep.equal(['Instance', 'Person', 'Plan']);
    });

    /**
     * STUB FUNCTION - in real code the module is expected to contain the code that obtains the
     * microdata in the first place - otherwise we could have made the exploder into a Plan module
     * if we wanted to allow it to be called to do nothing but explode an object. The Plan should
     * encapsulate ALL code though, including the code that lead to the object.
     * @param {object} WriteStorage
     * @param {Function} readBlobAsBase64PassedIn - Needs to be passed in because this becomes a
     * toString()-ified eval()-ed ONE module without the outer scope available here
     * @returns {Promise<Array<object>>}
     */
    async function objectCreationModule(
        WriteStorage: WriteStorageApi,
        readBlobAsBase64PassedIn: typeof readBlobAsBase64
    ): Promise<
        [
            UnversionedObjectResult<OneTest$KeyValueMap>,
            VersionedObjectResult<OneTest$Email>,
            UnversionedObjectResult<OneTest$ReferenceTest>
        ]
    > {
        // BLOB AS STREAM
        const blobStream = WriteStorage.createFileWriteStream();

        blobStream.promise.catch((err: any) => console.log(err));

        // LENGTH IS CHECKED SO MUST BE THIS: 16*64*1002
        for (let i = 0; i < 16; i++) {
            const uint8Array = new Uint8Array(64 * 1002); // ca. 1 MB - but not exactly

            for (let j = 0; j < uint8Array.byteLength; j++) {
                uint8Array[j] = Math.floor(Math.random() * 255) + 1;
            }

            blobStream.write(uint8Array.buffer);
        }

        const blobResult = await blobStream.end();

        // BLOB AS ArrayBuffer
        const uint8Array2 = new Uint8Array(4096);

        for (let j = 0; j < uint8Array2.byteLength; j++) {
            uint8Array2[j] = j % 256;
        }

        const blobResult2 = await WriteStorage.storeArrayBufferAsBlob(uint8Array2);

        // BLOB AS Base64
        const blob2AsBase64Result = await WriteStorage.storeBase64StringAsBlob(
            await readBlobAsBase64PassedIn(blobResult2.hash)
        );

        const referencesResult = await WriteStorage.storeUnversionedObject({
            type: 'OneTest$ReferenceTest',
            blob: [
                {
                    type: 'ReferenceToBlob',
                    hash: blobResult.hash // stream
                },
                {
                    type: 'ReferenceToBlob',
                    hash: blobResult2.hash // ArrayBuffer
                },
                {
                    type: 'ReferenceToBlob',
                    hash: blob2AsBase64Result.hash // Base64
                }
            ]
        });

        const unversionedResult = await WriteStorage.storeUnversionedObject({
            type: 'OneTest$KeyValueMap',
            name: 'test 1 Obj',
            keyJsType: 'number',
            valueJsType: 'string',
            item: [
                {
                    key: '42',
                    value: ['The answer to everything']
                }
            ]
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
            from: [
                {
                    type: 'ReferenceToId',
                    idHash: person1Result.idHash
                }
            ],
            to: [
                {
                    type: 'ReferenceToId',
                    idHash: person1Result.idHash
                },
                {
                    type: 'ReferenceToId',
                    idHash: person2Result.idHash
                }
            ],
            subject: 'Zwei Anhänge',
            date: 1438418318001,
            attachment: [
                {
                    type: 'ReferenceToBlob',
                    hash: blobResult.hash
                }
            ]
        });

        return Promise.all([unversionedResult, versionedResult, referencesResult]);
    }

    async function createTestObjects(): Promise<
        [
            UnversionedObjectResult<OneTest$KeyValueMap>,
            VersionedObjectResult<OneTest$Email>,
            UnversionedObjectResult<OneTest$ReferenceTest>
        ]
    > {
        const moduleCode =
            '"use strict;"\n' +
            'module.exports.createObjects = ' +
            (await objectCreationModule.toString());

        const codeCreationResult = await StorageTestInit.createCodeModule(
            'CreateVariousObjects',
            moduleCode
        );
        expect(codeCreationResult.obj.type).to.equal('Module');
        expect(codeCreationResult.obj.name).to.equal('@module/CreateVariousObjects');
        expect(codeCreationResult.obj.requires || []).to.deep.equal([]);
        expect(codeCreationResult.obj.code || []).to.deep.equal({
            type: 'ReferenceToClob',
            hash: await CryptoHelpers.createCryptoHash(moduleCode)
        });

        return (await createManyObjectsThroughPurePlan(
            {
                module: '@module/CreateVariousObjects',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE}
            },
            readBlobAsBase64
        )) as [
            UnversionedObjectResult<OneTest$KeyValueMap>,
            VersionedObjectResult<OneTest$Email>,
            UnversionedObjectResult<OneTest$ReferenceTest>
        ];
    }

    it('should store various objects', async () => {
        const planResults = await createTestObjects();
        expect(planResults.length).to.equal(3);

        // CHECK THE BLOBS (only)
        const [, , refTest] = planResults;
        const [bStream, bBuffer, bBase64] = refTest.obj.blob as ReferenceToBlob[];

        // The stream was created using random numbers so we only check the length
        const bStreamReadAsBuffer = await readBlobAsArrayBuffer(bStream.hash);
        expect(bStreamReadAsBuffer.byteLength).to.equal(16 * 64 * 1002);

        // MUST BE THE SAME AS THE ArrayBuffer CREATED BY THE TESTED MODULE
        const origArrBuffer = new Uint8Array(4096);

        for (let j = 0; j < origArrBuffer.byteLength; j++) {
            origArrBuffer[j] = j % 256;
        }

        expect(
            areArrayBuffersEqual(origArrBuffer.buffer, await readBlobAsArrayBuffer(bBuffer.hash))
        ).to.be.true;

        expect(
            areArrayBuffersEqual(origArrBuffer.buffer, await readBlobAsArrayBuffer(bBase64.hash))
        ).to.be.true;
    });

    it('should FAIL to store a versioned object unversioned', async () => {
        // CREATE TEST MODULE
        function objectCreationFAILModule(WriteStorage: WriteStorageApi): any {
            return WriteStorage.storeUnversionedObject({
                // @ts-ignore - versioned obj. type is wrong - INTENTIONAL
                type: 'Person',
                email: 'winfried@mail.com'
            });
        }

        const moduleCode =
            '"use strict;"\n' +
            'module.exports.createObjects = ' +
            (await objectCreationFAILModule.toString());

        const codeCreationResult = await StorageTestInit.createCodeModule(
            'FAILtoCreateVersionedObject',
            moduleCode
        );
        expect(codeCreationResult.obj.type).to.equal('Module');
        expect(codeCreationResult.obj.name).to.equal('@module/FAILtoCreateVersionedObject');
        expect(codeCreationResult.obj.requires).to.deep.equal([]);
        expect(codeCreationResult.obj.code).to.deep.equal({
            type: 'ReferenceToClob',
            hash: await CryptoHelpers.createCryptoHash(moduleCode)
        });

        // EXECUTE TEST MODULE
        try {
            await createSingleObjectThroughPurePlan({
                module: '@module/FAILtoCreateVersionedObject',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE}
            });
        } catch (err) {
            expect(err).to.be.instanceof(Error);
            expect(err.message).to.include('Object type "Person" is versioned');
        }
    });

    it('should FAIL to store an unversioned object versioned', async () => {
        // CREATE TEST MODULE
        function objectCreationFAILModule(WriteStorage: WriteStorageApi): any {
            return WriteStorage.storeVersionedObject({
                // @ts-ignore - unversioned obj. type is wrong - INTENTIONAL
                type: 'OneTest$KeyValueMap',
                name: 'test 1 Obj',
                keyJsType: 'number',
                valueJsType: 'string',
                item: [
                    {
                        key: 42,
                        value: ['The answer to everything']
                    }
                ]
            });
        }

        const moduleCode =
            '"use strict;"\n' +
            'module.exports.createObjects = ' +
            (await objectCreationFAILModule.toString());

        const codeCreationResult = await StorageTestInit.createCodeModule(
            'FAILtoCreateUnversionedObject',
            moduleCode
        );
        expect(codeCreationResult.obj.type).to.equal('Module');
        expect(codeCreationResult.obj.name).to.equal('@module/FAILtoCreateUnversionedObject');
        expect(codeCreationResult.obj.requires).to.deep.equal([]);
        expect(codeCreationResult.obj.code).to.deep.equal({
            type: 'ReferenceToClob',
            hash: await CryptoHelpers.createCryptoHash(moduleCode)
        });

        // EXECUTE TEST MODULE
        try {
            await createSingleObjectThroughPurePlan({
                module: '@module/FAILtoCreateUnversionedObject',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE}
            });
        } catch (err) {
            expect(err).to.be.instanceof(Error);
            expect(err.message).to.include('OneTest$KeyValueMap is not a versioned object type');
        }
    });

    const finalPlanObj: Plan = {
        type: 'Plan',
        parameters: '',
        moduleName: '',
        startTime: 1495478035283,
        endTime: 1495478035323,
        object: [
            {
                type: 'Person',
                reference: {
                    type: 'Reference',
                    hash: '2222222222222222222222222222222222222222222222222222222222222222' as SHA256Hash
                },
                status: 'new',
                timestamp: 0
            }
        ],
        returns: ['2222222222222222222222222222222222222222222222222222222222222222' as SHA256Hash]
    };

    it('should store system objects using fixed hash (INTERNAL API)', async () => {
        expect(
            await StorageBase.writeUTF8TextFile(
                convertObjToMicrodata(finalPlanObj),
                '1111111111111111111111111111111111111111111111111111111111111111'
            )
        ).to.deep.equal(CREATION_STATUS.NEW);
    });

    it('should load the system objects using fixed hash (INTERNAL API)', async () => {
        expect(
            await getObjectWithType(
                '1111111111111111111111111111111111111111111111111111111111111111' as SHA256Hash,
                'Plan'
            )
        ).to.deep.equal(finalPlanObj);
    });

    it('should FAIL to load a non-existing object', async () => {
        expect(
            await getObject('INVALID HASH' as SHA256Hash).catch((err: any) => ({
                isFileNotFoundError: err.name === 'FileNotFoundError'
            }))
        ).to.deep.equal({isFileNotFoundError: true});
    });

    // ======================================================================================
    // VERSIONED TESTS
    // ======================================================================================

    it('should load versioned object by ID object', async () => {
        const [, emailCreationResult] = await createTestObjects();

        const email = await getObjectByIdObj({
            type: 'OneTest$Email',
            messageID: 'dummy-123.123@dummy.com'
        });

        expect(email.obj).to.deep.equal(emailCreationResult.obj);
    });

    it('should load versioned object by ID hash', async () => {
        const [, emailCreationResult] = await createTestObjects();
        const email = await getObjectByIdHash(emailCreationResult.idHash, 'OneTest$Email');
        expect(email.obj).to.deep.equal(emailCreationResult.obj);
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
        const testPersonIdObj: Person = {
            type: 'Person',
            email: 'tester@demo.com'
        };

        // All objects have the same ID object!
        const testObjects = [
            testPersonIdObj,
            Object.assign({}, testPersonIdObj),
            Object.assign({}, testPersonIdObj),
            Object.assign({}, testPersonIdObj),
            Object.assign({}, testPersonIdObj)
        ];

        testObjects[1].name = 'Franz I: Xaver';
        testObjects[2].name = 'Franz II. Xaver';
        testObjects[3].name = 'Franz III. Xaver';
        testObjects[4].name = 'Franz IV. Xaver';

        await Promise.all(
            testObjects.map(obj =>
                // Without serialization the order would be random because it depends on I/O.
                PromiseUtils.serializeWithType('storage-test', () =>
                    createSingleObjectThroughPurePlan({module: '@one/identity'}, obj)
                )
            )
        );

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
            await Promise.all([
                createSingleObjectThroughPurePlan({module: '@one/identity'}, obj),
                createSingleObjectThroughPurePlan({module: '@one/identity'}, obj),
                createSingleObjectThroughPurePlan({module: '@one/identity'}, obj),
                createSingleObjectThroughPurePlan({module: '@one/identity'}, obj),
                createSingleObjectThroughPurePlan({module: '@one/identity'}, obj),
                createSingleObjectThroughPurePlan({module: '@one/identity'}, obj)
            ]);
        } catch (err) {
            expect(err.name).to.equal('Error');
            expect(err.message).to.include(
                'PL-NP1: Previous tmp. Plan' +
                    ' ceff31f390220b1128059896a0cb9250bcff8e0a891a6df10684d771b1f73c20 module @one/identity already exists'
            );
        }
    });

    it.skip('should handle the same Plan being started more than once simultaneously', async () => {
        const obj: Person = {
            type: 'Person',
            email: 'otherGuy@demo.com',
            name: 'Other Guy'
        };

        await Promise.all([
            createSingleObjectThroughPurePlan({module: '@one/identity'}, obj),
            createSingleObjectThroughPurePlan({module: '@one/identity'}, obj),
            createSingleObjectThroughPurePlan({module: '@one/identity'}, obj),
            createSingleObjectThroughPurePlan({module: '@one/identity'}, obj),
            createSingleObjectThroughPurePlan({module: '@one/identity'}, obj),
            createSingleObjectThroughPurePlan({module: '@one/identity'}, obj)
        ]);

        const versions = await listVersionsByIdObj(obj);

        // TODO
        // The implicit expectation is that there is no exception/rejected promise because of an
        // "unfinished Plan" (Plan object without PlanEnd object). Checking that there is only
        // one entry in the version table of the created object actually is secondary, even though
        // it's part of the overall problem being tested.
        expect(versions.length).to.equal(1);
    });

    // TEST all version map update policies

    // Default - no options: "ALWAYS"
    it('should create new version map entry when returning existing Plan', async () => {
        const obj: Person = {
            type: 'Person',
            email: 'different_guy@demo.com',
            name: 'Different Guy'
        };

        await createSingleObjectThroughPurePlan({module: '@one/identity'}, obj);
        await createSingleObjectThroughPurePlan({module: '@one/identity'}, obj);
        await createSingleObjectThroughPurePlan({module: '@one/identity'}, obj);
        await createSingleObjectThroughPurePlan({module: '@one/identity'}, obj);

        const versions: VersionMapEntry[] = await listVersionsByIdObj(obj);

        // Total: 4 version entries...
        expect(versions.length).to.equal(4);

        // ...but those entries should all be the exact same key (Plan hash) and value (object hash)
        // Take the first key/value pair and then use it to compare with all the others
        const {/* timestamp, */ planHash, hash} = versions.shift() || ({} as VersionMapEntry);

        expect(
            versions.reduce(
                (_prev: any, {planHash: planHash2, hash: hash2}) =>
                    planHash2 === planHash && hash2 === hash,
                true
            )
        ).to.be.true;
    });

    it('should always create a version map entry for new objects even when the policy is "NONE"', async () => {
        // TEST 1: a completely new object (ID object is new)
        const obj1: Person = {
            type: 'Person',
            email: 'very_different_guy@demo.com',
            name: 'Very Different Guy'
        };

        const obj1Result = await createSingleObjectThroughPurePlan(
            {
                module: '@one/identity',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE}
            },
            obj1
        );

        // TEST 2: a new object for an existing ID object
        const obj2 = {
            type: 'Person',
            email: 'very_different_guy@demo.com',
            name: 'Different Name Same Guy'
        };

        const obj2Result = await createSingleObjectThroughPurePlan(
            {
                module: '@one/identity',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE}
            },
            obj2
        );

        const versions = await listVersionsByIdObj(obj1);

        expect(versions.length).to.equal(2);
        expect(versions[0].hash).to.equal(obj1Result.hash);
        expect(versions[1].hash).to.equal(obj2Result.hash);
    });

    it('should test all version map policies using existing objects', async () => {
        let versions;

        // The two Plans used to create the objects will not be executed again, all subsequent
        // calls retrieve existing Plan results.

        // WE ONLY HAVE THE IDENTITY MODULE AS PLAN MODULE AND CANNOT PRODUCE THE SAME OBJECT(S)
        // USING DIFFERENT PLANS

        // PLAN #1
        // Create a starting point for the tests so that the object already exists
        const obj1: Person = {
            type: 'Person',
            email: 'versionMapPoliciesTest@demo.com',
            name: 'The Name'
        };
        const obj1Result = await createSingleObjectThroughPurePlan({module: '@one/identity'}, obj1);

        // PLAN #2
        // Create a second version so that there are two different versions so that the last
        // version is not the only one
        const obj2: Person = Object.assign({}, obj1, {name: 'The Other Name'});
        const obj2Result = await createSingleObjectThroughPurePlan({module: '@one/identity'}, obj2);

        // Check the precondition
        versions = await listVersionsByIdObj(obj1);
        expect(versions.length).to.equal(2);
        expect(versions[0].hash).to.equal(obj1Result.hash);
        expect(versions[1].hash).to.equal(obj2Result.hash);

        // Should NOT create a new entry
        await createSingleObjectThroughPurePlan(
            {
                module: '@one/identity',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE}
            },
            obj1
        );
        versions = await listVersionsByIdObj(obj1);
        expect(versions.length).to.equal(2);
        expect(versions[0].hash).to.equal(obj1Result.hash);
        expect(versions[1].hash).to.equal(obj2Result.hash);

        // Should NOT create a new entry
        await createSingleObjectThroughPurePlan(
            {
                module: '@one/identity',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
            },
            obj2
        );
        versions = await listVersionsByIdObj(obj1);
        expect(versions.length).to.equal(2);
        expect(versions[0].hash).to.equal(obj1Result.hash);
        expect(versions[1].hash).to.equal(obj2Result.hash);

        // Should create a new entry
        await createSingleObjectThroughPurePlan(
            {
                module: '@one/identity',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
            },
            obj1
        );
        versions = await listVersionsByIdObj(obj1);
        expect(versions.length).to.equal(3);
        expect(versions[0].hash).to.equal(obj1Result.hash);
        expect(versions[1].hash).to.equal(obj2Result.hash);
        expect(versions[2].hash).to.equal(obj1Result.hash);

        // Should NOT create a new entry
        await createSingleObjectThroughPurePlan(
            {
                module: '@one/identity',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_CREATED_BY_PLAN}
            },
            obj1
        );
        versions = await listVersionsByIdObj(obj1);
        expect(versions.length).to.equal(3);
        expect(versions[0].hash).to.equal(obj1Result.hash);
        expect(versions[1].hash).to.equal(obj2Result.hash);
        expect(versions[2].hash).to.equal(obj1Result.hash);

        // Should NOT create a new entry
        await createSingleObjectThroughPurePlan(
            {
                module: '@one/identity',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_CREATED_BY_PLAN}
            },
            obj2
        );
        versions = await listVersionsByIdObj(obj1);
        expect(versions.length).to.equal(3);
        expect(versions[0].hash).to.equal(obj1Result.hash);
        expect(versions[1].hash).to.equal(obj2Result.hash);
        expect(versions[2].hash).to.equal(obj1Result.hash);

        // Should NOT create a new entry
        await createSingleObjectThroughPurePlan(
            {
                module: '@one/identity',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST_AND_CREATED_BY_PLAN}
            },
            obj1
        );
        versions = await listVersionsByIdObj(obj1);
        expect(versions.length).to.equal(3);
        expect(versions[0].hash).to.equal(obj1Result.hash);
        expect(versions[1].hash).to.equal(obj2Result.hash);
        expect(versions[2].hash).to.equal(obj1Result.hash);

        // Should create a new entry
        await createSingleObjectThroughPurePlan(
            {
                module: '@one/identity',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST_AND_CREATED_BY_PLAN}
            },
            obj2
        );
        versions = await listVersionsByIdObj(obj1);
        expect(versions.length).to.equal(4);
        expect(versions[0].hash).to.equal(obj1Result.hash);
        expect(versions[1].hash).to.equal(obj2Result.hash);
        expect(versions[2].hash).to.equal(obj1Result.hash);
        expect(versions[3].hash).to.equal(obj2Result.hash);
    });

    const moduleCodeForRandomPersonObj = `
'use strict;'

const createRandomString = require('@one/system/crypto-helpers.js').createRandomString;

module.exports.createObjects = function (WriteStorage, name) {
    return WriteStorage.storeVersionedObject({
        type: 'Person',
        email: createRandomString(15) + '@' + createRandomString(15) + '.com',
        name
    });
};
`;

    it('should create a Module object and code CLOB using Plan module "lib/module-importer"', async () => {
        const result = await StorageTestInit.createCodeModule(
            'CreateRandomPerson',
            moduleCodeForRandomPersonObj
        );

        expect(result.obj.type).to.equal('Module');
        expect(result.obj.name).to.equal('@module/CreateRandomPerson');
        expect(result.obj.requires).to.deep.equal(['@one/system/crypto-helpers.js']);
        expect(result.obj.code).to.deep.equal({
            type: 'ReferenceToClob',
            hash: await CryptoHelpers.createCryptoHash(moduleCodeForRandomPersonObj)
        });
    });

    it('should rollback a Plan that crashes after creating versioned objects', async () => {
        const moduleCodeForCrashingPlan =
            '"use strict;"\nmodule.exports.createObjects = ' +
            async function(WriteStorage: WriteStorageApi) {
                const fromPersonResult: VersionedObjectResult<
                    Person
                > = await WriteStorage.storeVersionedObject({
                    type: 'Person',
                    email: 'from@plan.com',
                    name: 'Mr. From'
                });

                const toPersonResult: VersionedObjectResult<
                    Person
                > = await WriteStorage.storeVersionedObject({
                    type: 'Person',
                    email: 'to@plan.com',
                    name: 'Mr. To'
                });

                /* ignore result */
                await WriteStorage.storeVersionedObject({
                    type: 'OneTest$Email',
                    messageID: 'xyz123.123@plan.com',
                    from: [
                        {
                            type: 'ReferenceToId',
                            idHash: fromPersonResult.idHash
                        }
                    ],
                    to: [
                        {
                            type: 'ReferenceToId',
                            idHash: toPersonResult.idHash
                        }
                    ],
                    subject: 'Rollback Plan',
                    date: 1438418318001
                });

                return Promise.reject(new Error('CRASH'));
            }.toString();

        const result = await StorageTestInit.createCodeModule(
            'CrashingPlan',
            moduleCodeForCrashingPlan
        );

        expect(result.obj.type).to.equal('Module');
        expect(result.obj.name).to.equal('@module/CrashingPlan');
        // @ts-ignore - "requires" is not undefined
        expect(result.obj.requires.length).to.equal(0);
        expect(result.obj.code).to.deep.equal({
            type: 'ReferenceToClob',
            hash: await CryptoHelpers.createCryptoHash(moduleCodeForCrashingPlan)
        });

        // Let one of the Person objects in the test already exist, so that the rollback
        // only removes the latest version but not all of them. This ensures that the new
        // version map _entry_ is removed but not the entire map.
        await createSingleObjectThroughPurePlan(
            {module: '@one/identity'},
            {
                type: 'Person',
                email: 'from@plan.com',
                name: 'First Version of Mr. From'
            }
        );

        const filesBeforePlan = new Set(await StorageBase.listAllObjectHashes());
        const versionMapsBeforePlan = new Set(await StorageBase.listAllIdHashes());
        const reverseMapsBeforePlan = new Set(await StorageBase.listAllReverseMapNames());

        // Creates
        // - 2 Person objects
        // - 1 OneTest$Email object referencing the Person objects
        // - 2 version map objects (1 + 1, one Person object already exists)
        // - 2 reverse map objects (for each Person object => OneTest$Email)
        const failure = await createSingleObjectThroughPurePlan({
            module: '@module/CrashingPlan',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE}
        })
            .then(() => ({isError: false, message: ''}))
            .catch((err: any) => ({isError: err instanceof Error, message: err.message}));
        expect(failure.isError).to.equal(true);
        expect(failure.message).to.equal('CRASH');

        const filesAfterPlan = new Set(await StorageBase.listAllObjectHashes());
        const versionMapsAfterPlan = new Set(await StorageBase.listAllIdHashes());
        const reverseMapsAfterPlan = new Set(await StorageBase.listAllReverseMapNames());

        // Find the difference
        filesBeforePlan.forEach(file => filesAfterPlan.delete(file));
        versionMapsBeforePlan.forEach(file => versionMapsAfterPlan.delete(file));
        reverseMapsBeforePlan.forEach(file => reverseMapsAfterPlan.delete(file));

        // TODO: bring down to 0 by rolling back all versioned object related writes
        // Remaining files:
        // - 1 Email
        // - 2 Person
        expect(filesAfterPlan.size).to.equal(3);
        // - 1 version map for new Email
        // - 1 version map for new Person (the other one already existed)
        expect(versionMapsAfterPlan.size).to.equal(2);
        // - 2 reverse maps for Person => Email
        expect(reverseMapsAfterPlan.size).to.equal(2);
    });

    it('should load types stored with an instance', async () => {
        const instanceObjInitial = await StorageTestInit.init(
            'test@test.com', // email (Person, owner)
            'test', // instanceName (Instance)
            'testDb', // dbKey (directory)
            true, // createIfMissing
            false, // addTypes
            true // deleteDb
        );

        const instanceObj1 = await getObjectByIdObj(instanceObjInitial);
        expect(instanceObj1.obj.recipe.length).to.equal(0);
        expect(instanceObj1.obj.module.length).to.equal(0);

        // Array<VersionedObjectResult<Instance|Recipe|Person>>
        const r1 = await registerRecipes(TEST_RECIPES);
        expect(r1.length).to.equal(TEST_RECIPES.length + 1);

        const instanceObj2 = await getObjectByIdObj(instanceObjInitial);
        expect(instanceObj2.obj.recipe.length).to.equal(TEST_RECIPES.length);
        expect(instanceObj2.obj.module.length).to.equal(0);

        closeInstance();

        const instanceObjReloaded /*: Instance*/ = await StorageTestInit.init(
            'test@test.com',
            'test',
            'testDb',
            false, // NO "CREATE IF MISSING"
            false, // NO ADDING OF TEST TYPES (must come from the instance)
            false // NO DATABASE DELETION
        );

        expect(instanceObjReloaded.recipe.length).to.equal(TEST_RECIPES.length);
        expect(instanceObjReloaded.module.length).to.equal(0);

        for (const refObj of instanceObjReloaded.recipe) {
            const recipeObj: Recipe = await getObjectWithType(refObj.hash, 'Recipe');
            expect(ObjectRecipes.hasRecipe(recipeObj.name), 'Type not installed: ' + recipeObj.name)
                .to.be.true;
        }
    });

    const moduleCodeForPerfTestSingle =
        '"use strict;"\nmodule.exports.createObjects = ' +
        function(WriteStorage: WriteStorageApi): Promise<Array<UnversionedObjectResult<any>>> {
            const objsPromises = new Array(1000);

            for (let i = 0; i < objsPromises.length; i++) {
                objsPromises[i] = WriteStorage.storeUnversionedObject({
                    type: 'OneTest$TestUnversioned',
                    data: [
                        'Getting it to work with higher values\n' +
                            'Although most common Unicode values can be represented with one 16-bit' +
                            ' number (as expected early on during JavaScript standardization) and' +
                            ' fromCharCode() can be used to return a single character for the most' +
                            ' common values (i.e., UCS-2 values which are the subset of UTF-16 with' +
                            ' the most common characters), in order to deal with ALL legal Unicode' +
                            ' values (up to 21 bits), fromCharCode() alone is inadequate. Since the' +
                            ' higher code point characters use two (lower value) "surrogate" numbers' +
                            ' to form a single character, String.fromCodePoint() (part of the ES2015' +
                            ' standard) can be used to return such a pair and thus adequately' +
                            ' represent these higher valued characters.'
                    ]
                });
            }

            return Promise.all(objsPromises);
        }.toString();

    it.skip('should create objects in one by one and measure the time it takes', async function() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(250000);

        const result = await StorageTestInit.createCodeModule(
            'CreateUnversionedSingleTest',
            moduleCodeForPerfTestSingle
        );

        expect(result.obj.type).to.equal('Module');
        expect(result.obj.name).to.equal('@module/CreateUnversionedSingleTest');
        // @ts-ignore "requires" is not undefined
        expect(result.obj.requires.length).to.equal(0);
        expect(result.obj.code).to.equal({
            type: 'ReferenceToClob',
            hash: await CryptoHelpers.createCryptoHash(moduleCodeForPerfTestSingle)
        });

        const startTime = Date.now();
        console.log('Start one-by-one unversioned obj. creation... (this may take a while)');

        await createManyObjectsThroughPurePlan({
            module: '@module/CreateUnversionedSingleTest',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE}
        });

        console.log('Done, duration ' + String((Date.now() - startTime) / 1000) + 's');
    });

    // WriteStorage.storeUnversionedObjects thus far is browser-only and with the limitation
    // that no maps are updated

    const moduleCodeForPerfTestBulk =
        '"use strict;"\nmodule.exports.createObjects = ' +
        function(WriteStorage: WriteStorageApi): Promise<Array<UnversionedObjectResult<any>>> {
            const objs = new Array(1000);

            for (let i = 0; i < objs.length; i++) {
                objs[i] = {
                    type: 'OneTest$TestUnversioned',
                    data: [
                        'Getting it to work with higher values\n' +
                            'Although most common Unicode values can be represented with one 16-bit' +
                            ' number (as expected early on during JavaScript standardization) and' +
                            ' fromCharCode() can be used to return a single character for the most' +
                            ' common values (i.e., UCS-2 values which are the subset of UTF-16 with' +
                            ' the most common characters), in order to deal with ALL legal Unicode' +
                            ' values (up to 21 bits), fromCharCode() alone is inadequate. Since the' +
                            ' higher code point characters use two (lower value) "surrogate" numbers' +
                            ' to form a single character, String.fromCodePoint() (part of the ES2015' +
                            ' standard) can be used to return such a pair and thus adequately' +
                            ' represent these higher valued characters.'
                    ]
                };
            }

            return WriteStorage.storeUnversionedObjects(objs);
        }.toString();

    it.skip('should create objects in bulk and measure the time it takes', async function() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(250000);

        const result = await StorageTestInit.createCodeModule(
            'CreateUnversionedBulkTest',
            moduleCodeForPerfTestBulk
        );

        expect(result.obj.type).to.equal('Module');
        expect(result.obj.name).to.equal('@module/CreateUnversionedBulkTest');
        // @ts-ignore "requires" is not undefined
        expect(result.obj.requires.length).to.equal(0);
        expect(result.obj.code).to.equal({
            type: 'ReferenceToClob',
            hash: await CryptoHelpers.createCryptoHash(moduleCodeForPerfTestBulk)
        });

        const startTime = Date.now();
        console.log('Start bulk unversioned obj. creation... (this may take a while)');

        await createManyObjectsThroughPurePlan({
            module: '@module/CreateUnversionedBulkTest',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE}
        });

        console.log('Done, duration ' + String((Date.now() - startTime) / 1000) + 's');
    });

    after(() => StorageTestInit.deleteTestDB());
});
