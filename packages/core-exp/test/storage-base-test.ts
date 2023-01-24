/* eslint-disable no-console, arrow-parens, no-await-in-loop,
 @typescript-eslint/no-var-requires,@typescript-eslint/no-non-null-assertion,
 @typescript-eslint/no-unsafe-return,@typescript-eslint/ban-ts-comment */

import {expect} from 'chai';
import {ensurePublicKey, ensureSecretKey} from '../lib/crypto/encryption';
import {ensurePublicSignKey, ensureSecretSignKey} from '../lib/crypto/sign';

import {
    closeAndDeleteCurrentInstance,
    closeInstance,
    getInstanceOwnerIdHash,
    initInstance,
    registerRecipes
} from '../lib/instance';
import {createCryptoApiFromDefaultKeys} from '../lib/keychain/keychain';
// Load the logger module - it will listen on the MessageBus and log certain events
import {start} from '../lib/logger';
import * as ObjectRecipes from '../lib/object-recipes';
import {convertObjToMicrodata} from '../lib/object-to-microdata';
import type {PlanReturnType} from '../lib/plan';
import {PLATFORMS} from '../lib/platforms';
import type {BLOB, PersonId, Plan, Recipe} from '../lib/recipes';
import type {
    UnversionedObjectResult,
    VersionedObjectResult,
    VersionMapEntry,
    WriteStorageApi
} from '../lib/storage';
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
    VERSION_UPDATES
} from '../lib/storage';
import {getIdHash} from '../lib/storage-id-hash-cache';
import {getIdObject, storeIdObject, storeVersionedObject} from '../lib/storage-versioned-objects';
import * as CryptoHelpers from '../lib/system/crypto-helpers';
import {platform} from '../lib/system/platform';
import {
    getFileType,
    initStorage,
    listAllIdHashes,
    listAllObjectHashes,
    listAllReverseMapNames,
    writeUTF8TextFile
} from '../lib/system/storage-base';
import {hexToUint8ArrayWithCheck} from '../lib/util/arraybuffer-to-and-from-hex-string';
import {calculateHashOfObj, calculateIdHashOfObj} from '../lib/util/object';
import {serializeWithType} from '../lib/util/promise';
import type {SHA256Hash} from '../lib/util/type-checks';
import {isHash} from '../lib/util/type-checks';
import {
    getAllVersionMapEntries,
    getNthVersionMapEntry,
    getNthVersionMapHash,
    getTimestampForHash
} from '../lib/version-map-query';
import type {StorageHelpersInitOpts} from './_helpers';
import * as StorageTestInit from './_helpers';
import type {
    OneTest$Email,
    OneTest$KeyValueMap,
    OneTest$ReferenceTest,
    OneTest$TestUnversioned,
    OneTest$TestVersioned
} from './_register-types';
import {RECIPES as TEST_RECIPES} from './_register-types';

start({types: ['error']});

// @ts-ignore -- "Is always false/true" depending on the platform in lib/
const isPlatformNodeJs = platform === PLATFORMS.NODE_JS;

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
    after(() => StorageTestInit.remove());

    it('should create FIRST-RUN bootstrap files', async () => {
        const ownerId: PersonId = {
            $type$: 'Person',
            email: 'test@test.com'
        };

        // 4 objects for Person (includes Plan, and version map)
        const ownerIdHash = await calculateIdHashOfObj(ownerId);

        // 4 objects for Instance (includes Plan, and version map)
        const instanceIdHash = await calculateIdHashOfObj({
            $type$: 'Instance',
            owner: ownerIdHash,
            name: 'test'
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

        const instanceObjVersionMap = await getAllVersionMapEntries(instanceIdHash);
        const ownerResult = await getObjectByIdHash(ownerIdHash, 'Person');

        const instanceObj = await getObjectWithType(instanceObjVersionMap[0].hash, 'Instance');
        expect(instanceObj.name).to.equal('test');
        expect(instanceObj.owner).to.equal(ownerIdHash);
        expect(instanceObj.module).to.deep.equal([]);
        expect(instanceObj.$type$).to.equal('Instance');

        // expect(instanceObj.publicKey).to.match(/^[A-Za-z0-9+/]{43}=$/);
        // expect(instanceObj.secretKey).to.match(/^[A-Za-z0-9+/]{43}=$/);
        // expect(instanceObj.publicSignKey).to.match(/^[A-Za-z0-9+/]{43}=$/);
        // expect(instanceObj.secretSignKey).to.match(/^[A-Za-z0-9+/]{86}==$/);

        const instanceTimestamp = instanceObjVersionMap[0].timestamp;
        expect(typeof instanceTimestamp).to.equal('number');

        expect(instanceObjVersionMap.length).to.equal(1);
        expect(instanceObjVersionMap[0].timestamp).to.equal(instanceTimestamp);
        expect(instanceObjVersionMap[0].hash).to.equal(
            await calculateHashOfObj({
                $type$: 'Instance',
                name: 'test',
                owner: ownerIdHash,
                recipe: [],
                module: [],
                enabledReverseMapTypes: new Map([
                    ['OneTest$Email', new Set(['*'])],
                    ['OneTest$ReferenceTest', new Set(['*'])],
                    ['OneTest$VersionedReferenceTest', new Set(['*'])],
                    ['Plan', new Set(['*'])]
                ]),
                enabledReverseMapTypesForIdObjects: new Map([
                    ['OneTest$VersionedReferenceTestAllId', new Set(['*'])]
                ])
            })
        );

        expect(ownerResult.obj).to.deep.equal({
            $type$: 'Person',
            email: 'test@test.com'
        });

        // TODO
        // Plan property "object" is a list sorted alphabetically, so sequence depends on the
        // hash (string) at the start of the microdata string of each object
        // const objLink1 = {
        //     reference: instanceObjVersionMap[0].hash,
        //     $type$: 'Instance',
        //     status: 'new',
        //     idHash: instanceIdHash,
        //     timestamp: planObj.object![0].timestamp
        // };
        // const objLink2 = {
        //     reference: ownerResult.hash,
        //     $type$: 'Person',
        //     status: 'new',
        //     idHash: ownerIdHash,
        //     timestamp: ownerResult.timestamp
        // };
        // const objLink3 = {
        //     reference: '',
        //     $type$: 'Keys',
        //     status: 'new'
        // };
        //
        // expect(planObj).to.deep.equal({
        //     $type$: 'Plan',
        //     parameters:
        //         '["test",{"email":"test@test.com","type":"Person"},[],[],' +
        //         '[["OneTest$Email",null],["OneTest$ReferenceTest",null],["Plan",null]]]',
        //     moduleName: '@one/instance-updater',
        //     startTime: planObj.startTime, // i.e. no check - unpredictable value
        //     endTime: planObj.endTime, // i.e. no check - unpredictable value
        //     object: [objLink1, objLink2, objLink3].sort(() => 0),
        //     errors: [],
        //     returns: [instanceObjVersionMap[0].hash]
        // });
        // VersionMap and Plan objects are FIXED HASH, so the unpredictable final Plan properties
        // startTime, endTime and object creation results don't matter
        // expect((await StorageBase.listAllObjectHashes()).sort()).to.deep.equal(
        //     [
        //         '07f6e8c7c6a9c55687c589752c90ec21daf389ae3fd1d0345d0773cfd7861b53',
        //         '9fe0dc7ab6df18f0ccf1bba1821df2c59101997a0c55fcdc5eaaf980ccaf632b',
        //         instanceObjVersionMap[0].hash
        //     ].sort()
        // );

        expect((await listAllIdHashes()).sort()).to.deep.equal(
            [instanceIdHash, ownerResult.idHash].sort()
        );
    });

    // ======================================================================================
    // UNVERSIONED TESTS
    // ======================================================================================

    it('should detect file types of the startup files', async () => {
        const files = await listAllObjectHashes();
        const types = await Promise.all(files.map(getFileType));
        expect(types.sort()).to.deep.equal(
            ['Instance [ID]', 'Person [ID]', 'Instance', 'Keys', 'Keys', 'Person', 'Plan'].sort()
        );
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
            $type$: 'OneTest$ReferenceTest',
            blob: [
                blobResult.hash, // stream
                blobResult2.hash, // ArrayBuffer
                blob2AsBase64Result.hash // Base64
            ]
        });

        const unversionedResult = await WriteStorage.storeUnversionedObject({
            $type$: 'OneTest$KeyValueMap',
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

    async function createTestObjects(): Promise<
        PlanReturnType<'@module/StorageBaseTestCreateTestObjects'>
    > {
        const moduleCode =
            '"use strict;"\nmodule.exports.createObjects = ' + objectCreationModule.toString();

        const codeCreationResult = await StorageTestInit.createCodeModule(
            'StorageBaseTestCreateTestObjects',
            moduleCode
        );
        expect(codeCreationResult.obj.$type$).to.equal('Module');
        expect(codeCreationResult.obj.name).to.equal('@module/StorageBaseTestCreateTestObjects');
        expect(codeCreationResult.obj.requires || []).to.deep.equal([]);
        expect(codeCreationResult.obj.code || []).to.equal(
            await CryptoHelpers.createCryptoHash(moduleCode)
        );

        return (await createManyObjectsThroughPurePlan(
            {
                module: '@module/StorageBaseTestCreateTestObjects',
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
        const [bStream, bBuffer, bBase64] = refTest.obj.blob as Array<SHA256Hash<BLOB>>;

        // The stream was created using random numbers, so we only check the length
        const bStreamReadAsBuffer = await readBlobAsArrayBuffer(bStream);
        expect(bStreamReadAsBuffer.byteLength).to.equal(16 * 64 * 1002);

        // MUST BE THE SAME AS THE ArrayBuffer CREATED BY THE TESTED MODULE
        const origArrBuffer = new Uint8Array(4096);

        for (let j = 0; j < origArrBuffer.byteLength; j++) {
            origArrBuffer[j] = j % 256;
        }

        expect(areArrayBuffersEqual(origArrBuffer.buffer, await readBlobAsArrayBuffer(bBuffer))).to
            .be.true;

        expect(areArrayBuffersEqual(origArrBuffer.buffer, await readBlobAsArrayBuffer(bBase64))).to
            .be.true;
    });

    it('should store and then get ID "IdAccess" object ', async () => {
        const personObject = await storeVersionedObject({$type$: 'Person', email: '123'});

        const idObject = await storeIdObject({
            $type$: 'IdAccess',
            id: personObject.idHash
        });

        const desiredObject = await getIdObject(idObject.idHash);

        expect(desiredObject).to.deep.equal({
            $type$: 'IdAccess',
            id: personObject.idHash
        });
    });

    it('should FAIL to store a versioned object unversioned', async () => {
        // CREATE TEST MODULE
        function objectCreationFAILModule(WriteStorage: WriteStorageApi): any {
            return WriteStorage.storeUnversionedObject({
                // @ts-ignore - versioned obj. type is wrong - INTENTIONAL
                $type$: 'Person',
                email: 'winfried@mail.com'
            });
        }

        const moduleCode =
            '"use strict;"\n' +
            'module.exports.createObjects = ' +
            objectCreationFAILModule.toString();

        const codeCreationResult = await StorageTestInit.createCodeModule(
            'StorageBaseTestFAILtoCreateVersionedObject',
            moduleCode
        );
        expect(codeCreationResult.obj.$type$).to.equal('Module');
        expect(codeCreationResult.obj.name).to.equal(
            '@module/StorageBaseTestFAILtoCreateVersionedObject'
        );
        expect(codeCreationResult.obj.requires).to.deep.equal([]);
        expect(codeCreationResult.obj.code).to.equal(
            await CryptoHelpers.createCryptoHash(moduleCode)
        );

        // EXECUTE TEST MODULE
        try {
            await createSingleObjectThroughPurePlan({
                module: '@module/StorageBaseTestFAILtoCreateVersionedObject',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE}
            });
        } catch (err) {
            expect(err).to.be.instanceof(Error);
            expect(err.message).to.include('Object type is versioned');
            expect(err.message).to.include('"$type$":"Person"');
        }
    });

    it('should FAIL to store an unversioned object versioned', async () => {
        // CREATE TEST MODULE
        function objectCreationFAILModule(WriteStorage: WriteStorageApi): any {
            return WriteStorage.storeVersionedObject({
                // @ts-ignore - unversioned obj. type is wrong - INTENTIONAL
                $type$: 'OneTest$KeyValueMap',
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
            objectCreationFAILModule.toString();

        const codeCreationResult = await StorageTestInit.createCodeModule(
            'StorageBaseTestFAILtoCreateUnversionedObject',
            moduleCode
        );
        expect(codeCreationResult.obj.$type$).to.equal('Module');
        expect(codeCreationResult.obj.name).to.equal(
            '@module/StorageBaseTestFAILtoCreateUnversionedObject'
        );
        expect(codeCreationResult.obj.requires).to.deep.equal([]);
        expect(codeCreationResult.obj.code).to.equal(
            await CryptoHelpers.createCryptoHash(moduleCode)
        );

        // EXECUTE TEST MODULE
        try {
            await createSingleObjectThroughPurePlan({
                module: '@module/StorageBaseTestFAILtoCreateUnversionedObject',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE}
            });
        } catch (err) {
            expect(err).to.be.instanceof(Error);
            expect(err.message).to.include(
                'SVO-SO2: The given object is not a versioned object type.'
            );
        }
    });

    const finalPlanObj: Plan = {
        $type$: 'Plan',
        parameters: '',
        moduleName: '',
        startTime: 1495478035283,
        endTime: 1495478035323,
        object: [
            {
                type: 'Person',
                reference: '2'.repeat(64) as SHA256Hash<any>,
                status: 'new',
                timestamp: 0
            }
        ],
        returns: ['2'.repeat(64) as SHA256Hash]
    };

    it('should store system objects using fixed hash (INTERNAL API)', async () => {
        expect(
            await writeUTF8TextFile(convertObjToMicrodata(finalPlanObj), '1'.repeat(64))
        ).to.deep.equal(CREATION_STATUS.NEW);
    });

    it('should load the system objects using fixed hash (INTERNAL API)', async () => {
        expect(await getObjectWithType('1'.repeat(64) as SHA256Hash, 'Plan')).to.deep.equal(
            finalPlanObj
        );
    });

    it('should FAIL to load a non-existing object', async () => {
        expect(
            await getObject('INVALID HASH' as SHA256Hash<any>).catch((err: any) => ({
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
            $type$: 'OneTest$Email',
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
                $type$: 'OneTest$Email',
                messageID: 'THIS OBJECT DOES NOT EXIST IN STORAGE'
            });
        } catch (err) {
            expect(err.name, err.stack).to.equal('FileNotFoundError');
        }
    });

    it('should create 5 versions of a Person object and get objects by ID-object', async () => {
        const testObj: OneTest$Email = {
            $type$: 'OneTest$Email',
            messageID: 'randomMsgId@email',
            date: 1573296835671,
            subject: 'Subject line'
        };

        const testObjects = [
            testObj,
            Object.assign({}, testObj),
            Object.assign({}, testObj),
            Object.assign({}, testObj),
            Object.assign({}, testObj)
        ];

        testObjects[1].date = 1573296835682;
        testObjects[1].subject = 'Subject line 2';
        testObjects[2].date = 1573296835711;
        testObjects[1].subject = 'Subject line 3';
        testObjects[3].date = 1573296835852;
        testObjects[1].subject = 'Subject line 4';
        testObjects[4].date = 1573296835983;
        testObjects[1].subject = 'Subject line 5';

        await Promise.all(
            testObjects.map(obj =>
                // Without serialization the order would be random because it depends on I/O.
                serializeWithType('storage-test', () =>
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
            $type$: 'Person',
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
                    ' e3608367096537533f663dd0a591fde1b52fbf7d95c68b8910454ba679c5ad84 module ' +
                    '@one/identity already exists'
            );
        }
    });

    // Disabled: This behavior currently is disabled, and you get a "Plan already running" error.
    // It would be a "business decision" to let developers write sloppy code that starts the
    // same Plan twice.
    it.skip('should handle the same Plan being started more than once simultaneously', async () => {
        const obj: OneTest$Email = {
            $type$: 'OneTest$Email',
            messageID: 'randomMsgId-1@email',
            date: 1573296835671,
            subject: 'Subject line'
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
        const obj: OneTest$Email = {
            $type$: 'OneTest$Email',
            messageID: 'randomMsgId-2@email',
            date: 1573296838682,
            subject: 'Subject line for test'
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
        const {/* timestamp, */ hash} = versions.shift() || ({} as VersionMapEntry);

        expect(versions.reduce((_prev: any, {hash: hash2}) => hash2 === hash, true)).to.be.true;
    });

    it('should always create version map entry for new objects even if policy="NONE"', async () => {
        // TEST 1: a completely new object (ID object is new)
        const obj1: OneTest$Email = {
            $type$: 'OneTest$Email',
            messageID: 'randomMsgId-3@email',
            date: 1573296838682,
            subject: 'Subject line for test'
        };

        const obj1Result = await createSingleObjectThroughPurePlan(
            {
                module: '@one/identity',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE}
            },
            obj1
        );

        // TEST 2: a new object for an existing ID object
        const obj2: OneTest$Email = {
            $type$: 'OneTest$Email',
            messageID: 'randomMsgId-3@email',
            date: 1573296838891,
            subject: 'Subject line for the test'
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
        const obj1: OneTest$Email = {
            $type$: 'OneTest$Email',
            messageID: 'randomMsgId-4@email',
            date: 1573296848781,
            subject: 'Subject line for test'
        };

        const obj1Result = await createSingleObjectThroughPurePlan({module: '@one/identity'}, obj1);

        // PLAN #2
        // Create a second version so that there are two different versions so that the last
        // version is not the only one
        const obj2: OneTest$Email = Object.assign({}, obj1, {
            date: 1573296853321,
            subject: 'New subject line for test'
        });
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
        const result = await StorageTestInit.createCodeModule(
            'StorageBaseTestCreateRandomPerson',
            moduleCodeForRandomPersonObj
        );

        expect(result.obj.$type$).to.equal('Module');
        expect(result.obj.name).to.equal('@module/StorageBaseTestCreateRandomPerson');
        expect(result.obj.requires).to.deep.equal(['@one/system/crypto-helpers.js']);
        expect(result.obj.code).to.equal(
            await CryptoHelpers.createCryptoHash(moduleCodeForRandomPersonObj)
        );

        const planResult = await createSingleObjectThroughPurePlan(
            {
                module: '@module/StorageBaseTestCreateRandomPerson'
            },
            'Guy'
        );

        expect(planResult.obj.$type$).to.equal('OneTest$Email');
        expect(typeof planResult.obj.messageID).to.equal('string');
        expect(planResult.obj.messageID.length).to.equal(31);
        expect(planResult.obj.subject).to.equal('Guy');
        expect(isHash(planResult.hash)).to.be.true;
        expect(isHash(planResult.idHash)).to.be.true;
        expect(planResult.status).to.equal('new');
        expect(typeof planResult.timestamp).to.equal('number');
    });

    it('should rollback a Plan that crashes after creating versioned objects', async () => {
        const moduleCodeForCrashingPlan =
            '"use strict;"\nmodule.exports.createObjects = ' +
            async function test11(WriteStorage: WriteStorageApi) {
                const fromPersonResult = await WriteStorage.storeVersionedObject({
                    $type$: 'Person',
                    email: 'from@plan.com'
                });

                const toPersonResult = await WriteStorage.storeVersionedObject({
                    $type$: 'Person',
                    email: 'to@plan.com'
                });

                /* ignore result */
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

        const result = await StorageTestInit.createCodeModule(
            'StorageBaseTestCrashingPlan',
            moduleCodeForCrashingPlan
        );

        expect(result.obj.$type$).to.equal('Module');
        expect(result.obj.name).to.equal('@module/StorageBaseTestCrashingPlan');
        expect(result.obj.requires!.length).to.equal(0);
        expect(result.obj.code).to.equal(
            await CryptoHelpers.createCryptoHash(moduleCodeForCrashingPlan)
        );

        const filesBeforePlan = new Set(await listAllObjectHashes());
        const versionMapsBeforePlan = new Set(await listAllIdHashes());
        const reverseMapsBeforePlan = new Set(await listAllReverseMapNames());

        // Creates
        // - 2 Person objects
        // - 1 OneTest$Email object referencing the Person objects
        // - 2 version map objects (1 + 1, one Person object already exists)
        // - 2 reverse map objects (for each Person object => OneTest$Email)
        const failure = await createSingleObjectThroughPurePlan({
            module: '@module/StorageBaseTestCrashingPlan',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE}
        })
            .then(() => ({isError: false, message: ''}))
            .catch((err: any) => ({isError: err instanceof Error, message: err.message}));
        expect(failure.isError).to.equal(true);
        expect(failure.message).to.equal('CRASH');

        const filesAfterPlan = new Set(await listAllObjectHashes());
        const versionMapsAfterPlan = new Set(await listAllIdHashes());
        const reverseMapsAfterPlan = new Set(await listAllReverseMapNames());

        // Find the difference
        filesBeforePlan.forEach(file => filesAfterPlan.delete(file));
        versionMapsBeforePlan.forEach(file => versionMapsAfterPlan.delete(file));
        reverseMapsBeforePlan.forEach(file => reverseMapsAfterPlan.delete(file));

        // TODO: bring down to 0 by rolling back all versioned object related writes
        // Remaining files:
        // - 1 Email
        // - 1 ID Email
        // - 2 Person
        // - 2 ID Person
        expect(filesAfterPlan.size).to.equal(6);
        // - 1 version map for new Email
        // - 2 version maps for new Persons
        expect(versionMapsAfterPlan.size).to.equal(3);
        // - 2 reverse maps for Person => Email
        expect(reverseMapsAfterPlan.size).to.equal(2);
    });

    it('should refuse to start instance if "secret" is wrong', async () => {
        closeInstance();

        const instanceObjInitial = await StorageTestInit.init({
            email: 'test@test.com',
            secret: 'ONE KEY',
            name: 'test',
            addTypes: false,
            deleteDb: true
        });

        const instanceObj1 = await getObjectByIdObj(instanceObjInitial);
        expect(instanceObj1.obj.recipe.length).to.equal(0);
        expect(instanceObj1.obj.module.length).to.equal(0);

        closeInstance();

        async function fn(): Promise<void> {
            await StorageTestInit.init({
                email: 'test@test.com',
                secret: 'OTHER KEY',
                name: 'test',
                addTypes: false,
                deleteDb: false
            });
        }

        const result = await fn().catch(err => err);

        expect(result).to.be.instanceof(Error);
        // Browser uses storage-crypto and fails in storage-crypto fn "loadEncrypted"
        // Without storage-encryption failure is in instance-crypto "authenticateOwner"
        // Storage encryption comes before instance init because without initialized storage crypto
        // no Instance or owner (Person) objects can be touched.
        expect(result.message).to.contain(isPlatformNodeJs ? 'CYENC-SYMDEC' : 'SC-LDENC');

        try {
            await closeAndDeleteCurrentInstance();
            expect(false).to.be.true;
        } catch (err) {
            expect(err.code).to.equal('IN-CADCI1');
        }
    });

    it('should start instance if "secret" is correct', async () => {
        closeInstance();

        const instanceObjInitial = await StorageTestInit.init({
            email: 'test@test.com',
            secret: 'ONE KEY',
            name: 'test',
            addTypes: false,
            deleteDb: true
        });

        const instanceObj1 = await getObjectByIdObj(instanceObjInitial);
        expect(instanceObj1.obj.recipe.length).to.equal(0);
        expect(instanceObj1.obj.module.length).to.equal(0);

        closeInstance();

        async function fn(): Promise<void> {
            await StorageTestInit.init({
                email: 'test@test.com',
                secret: 'ONE KEY',
                name: 'test',
                addTypes: false,
                deleteDb: false
            });
        }

        const result = await fn().catch(err => err);

        expect(result).to.be.undefined;

        await closeAndDeleteCurrentInstance();
    });

    it('should start the instance if key pairs are provided', async () => {
        closeInstance();

        const instanceKeyOptions: StorageHelpersInitOpts = {
            email: 'aqOshJ8q',
            personEncryptionKeyPair: {
                publicKey: ensurePublicKey(
                    hexToUint8ArrayWithCheck(
                        '9ffd9b93995867f8891452e1a39207be36433fcba9748ae1514d59decd1e2418'
                    )
                ),
                secretKey: ensureSecretKey(
                    hexToUint8ArrayWithCheck(
                        'e51e34fbccd5d81071f679a01f3f74392dcfa4f8bc30668adc52a5b6ef6f8d9d'
                    )
                )
            },
            personSignKeyPair: {
                publicKey: ensurePublicSignKey(
                    hexToUint8ArrayWithCheck(
                        'e14bdcc7efbc41d6afc136fc8397319577288636209ae0657367267ab00e2ebc'
                    )
                ),
                secretKey: ensureSecretSignKey(
                    hexToUint8ArrayWithCheck(
                        'e7a860913d7558cbe2c04d3df9fe524ed1cd7cd4d086c4344a67f01df6b2062de14bdcc7efbc41d6afc136fc8397319577288636209ae0657367267ab00e2ebc'
                    )
                )
            }
        };

        const instanceObjInitial = await StorageTestInit.init(instanceKeyOptions);

        const instanceObj1 = await getObjectByIdObj(instanceObjInitial);
        expect(instanceObj1.obj.recipe.length).to.equal(0);
        expect(instanceObj1.obj.module.length).to.equal(0);

        closeInstance();

        async function fn(): Promise<void> {
            await StorageTestInit.init(instanceKeyOptions);
        }

        const result = await fn().catch(err => err);

        expect(result).to.be.undefined;

        await closeAndDeleteCurrentInstance();
    });

    it('(node.js) should start the instance if no secret is provided but key pairs are provided', async () => {
        // @ts-ignore
        if (platform !== PLATFORMS.NODE_JS) {
            return;
        }

        closeInstance();

        const instanceKeyOptions: StorageHelpersInitOpts = {
            email: 'aqOshJ8q',
            personEncryptionKeyPair: {
                publicKey: ensurePublicKey(
                    hexToUint8ArrayWithCheck(
                        '9ffd9b93995867f8891452e1a39207be36433fcba9748ae1514d59decd1e2418'
                    )
                ),
                secretKey: ensureSecretKey(
                    hexToUint8ArrayWithCheck(
                        'e51e34fbccd5d81071f679a01f3f74392dcfa4f8bc30668adc52a5b6ef6f8d9d'
                    )
                )
            },
            personSignKeyPair: {
                publicKey: ensurePublicSignKey(
                    hexToUint8ArrayWithCheck(
                        'e14bdcc7efbc41d6afc136fc8397319577288636209ae0657367267ab00e2ebc'
                    )
                ),
                secretKey: ensureSecretSignKey(
                    hexToUint8ArrayWithCheck(
                        'e7a860913d7558cbe2c04d3df9fe524ed1cd7cd4d086c4344a67f01df6b2062de14bdcc7efbc41d6afc136fc8397319577288636209ae0657367267ab00e2ebc'
                    )
                )
            },
            secret: 'dummy'
        };

        const instanceObjInitial = await StorageTestInit.init(instanceKeyOptions);

        const instanceObj1 = await getObjectByIdObj(instanceObjInitial);
        expect(instanceObj1.obj.recipe.length).to.equal(0);
        expect(instanceObj1.obj.module.length).to.equal(0);

        closeInstance();

        async function fn(): Promise<void> {
            await StorageTestInit.init(instanceKeyOptions);
        }

        const result = await fn().catch(err => err);

        expect(result).to.be.undefined;

        await closeAndDeleteCurrentInstance();
    });

    it('(node.js) should be able to encrypt/decrypt message with supplied person encryption key', async () => {
        // @ts-ignore
        if (platform !== PLATFORMS.NODE_JS) {
            return;
        }

        closeInstance();

        const instanceKeyOptions: StorageHelpersInitOpts = {
            email: 'aqOshJ8q',
            personEncryptionKeyPair: {
                publicKey: ensurePublicKey(
                    hexToUint8ArrayWithCheck(
                        '9ffd9b93995867f8891452e1a39207be36433fcba9748ae1514d59decd1e2418'
                    )
                ),
                secretKey: ensureSecretKey(
                    hexToUint8ArrayWithCheck(
                        'e51e34fbccd5d81071f679a01f3f74392dcfa4f8bc30668adc52a5b6ef6f8d9d'
                    )
                )
            },
            personSignKeyPair: {
                publicKey: ensurePublicSignKey(
                    hexToUint8ArrayWithCheck(
                        'e14bdcc7efbc41d6afc136fc8397319577288636209ae0657367267ab00e2ebc'
                    )
                ),
                secretKey: ensureSecretSignKey(
                    hexToUint8ArrayWithCheck(
                        'e7a860913d7558cbe2c04d3df9fe524ed1cd7cd4d086c4344a67f01df6b2062de14bdcc7efbc41d6afc136fc8397319577288636209ae0657367267ab00e2ebc'
                    )
                )
            },
            secret: 'dummy'
        };

        await StorageTestInit.init(instanceKeyOptions);

        const ownerIdHash = getInstanceOwnerIdHash();

        if (ownerIdHash === undefined) {
            throw new Error('owner ID hash is undefined');
        }

        // test if the supplied encryption keys work for encryption and decryption

        const cryptoApi = await createCryptoApiFromDefaultKeys(ownerIdHash);

        expect(cryptoApi.publicEncryptionKey).to.deep.equal(
            instanceKeyOptions.personEncryptionKeyPair?.publicKey
        );

        const something = hexToUint8ArrayWithCheck('aabb01452cf78a');
        const encryptedSomething = cryptoApi.encryptAndEmbedNonce(
            something,
            cryptoApi.publicEncryptionKey
        );
        // decryptWithPersonPublicKey will use the supplied secretEncryptionKey
        const testSomething = cryptoApi.decryptWithEmbeddedNonce(
            encryptedSomething,
            cryptoApi.publicEncryptionKey
        );
        expect(something).to.deep.equal(testSomething);

        await closeAndDeleteCurrentInstance();
    });

    it('should load types stored with an instance', async () => {
        closeInstance();

        const instanceObjInitial = await StorageTestInit.init({
            email: 'test@test.com',
            name: 'test',
            addTypes: false,
            deleteDb: true
        });

        const instanceObj1 = await getObjectByIdObj(instanceObjInitial);
        expect(instanceObj1.obj.recipe.length).to.equal(0);
        expect(instanceObj1.obj.module.length).to.equal(0);

        const r1 = await registerRecipes(TEST_RECIPES);
        expect(r1.obj.$type$).to.equal('Instance');
        expect(r1.obj.recipe.length).to.equal(TEST_RECIPES.length);

        const instanceObj2 = await getObjectByIdObj(instanceObjInitial);
        expect(instanceObj2.obj.recipe.length).to.equal(TEST_RECIPES.length);
        expect(instanceObj2.obj.module.length).to.equal(0);
        closeInstance();

        const instanceObjReloaded = await StorageTestInit.init({
            email: 'test@test.com',
            name: 'test',
            addTypes: false,
            deleteDb: false
        });

        expect(instanceObjReloaded.recipe.length).to.equal(TEST_RECIPES.length);
        expect(instanceObjReloaded.module.length).to.equal(0);

        for (const refObj of instanceObjReloaded.recipe) {
            const recipeObj: Recipe = await getObjectWithType(refObj, 'Recipe');
            expect(ObjectRecipes.hasRecipe(recipeObj.name), 'Type not installed: ' + recipeObj.name)
                .to.be.true;
        }

        await closeAndDeleteCurrentInstance();
    });

    it('should store versioned object with optionals', async () => {
        closeInstance();

        await StorageTestInit.init({
            email: 'test@test.com',
            name: 'test',
            addTypes: true,
            deleteDb: true
        });

        const result = await storeVersionedObject({
            $type$: 'OneTest$TestVersionedOptional',
            id2: 'dummy'
        });

        // This throws, but it shouldn't
        const idObj = await getIdObject(result.idHash);

        expect(idObj).to.deep.equal({
            $type$: 'OneTest$TestVersionedOptional',
            id2: 'dummy'
        });

        await closeAndDeleteCurrentInstance();
    });

    it('should get an ID hash from the hash of a stored object using getIdHash()', async () => {
        closeInstance();

        await StorageTestInit.init({
            email: 'test@test.com',
            name: 'test',
            addTypes: true,
            deleteDb: true
        });

        const result = await storeVersionedObject({
            $type$: 'OneTest$TestVersionedOptional',
            id2: 'dummy'
        });

        const idHash = await getIdHash(result.hash);
        expect(idHash).to.be.equal(result.idHash);

        await closeAndDeleteCurrentInstance();
    });

    const instanceOptions = {
        name: 'personA',
        email: 'personA',
        secret: 'personA'
    };

    // BROWSER ONLY
    // FOR THIS TEST both before() and after() need to be disabled. Make sure the DB is deleted
    // before this test is run.
    it.skip('should create an instance, close it and re-open it', async () => {
        // @ts-ignore
        if (platform !== PLATFORMS.BROWSER) {
            return;
        }

        if (performance.navigation.type === 0) {
            await initInstance({
                name: instanceOptions.name,
                email: instanceOptions.email,
                secret: instanceOptions.email,
                ownerName: instanceOptions.name,
                initialRecipes: [],
                encryptStorage: true
            });

            closeInstance();

            window.location.reload();
        }

        if (performance.navigation.type === 1) {
            const instanceIdHash = await calculateIdHashOfObj({
                $type$: 'Instance',
                name: instanceOptions.name,
                owner: await calculateIdHashOfObj({$type$: 'Person', email: instanceOptions.email})
            });

            await initStorage({
                instanceIdHash,
                wipeStorage: false,
                encryptStorage: true,
                name: 'data',
                nHashCharsForSubDirs: 0,
                secretForStorageKey: instanceOptions.secret
            });

            const existingInstance = await getObjectByIdHash(instanceIdHash);

            expect(existingInstance.obj.$type$).to.equal('Instance');
        }
    });

    const moduleCodeForPerfTestSingle =
        '"use strict;"\nmodule.exports.createObjects = ' +
        function test12(
            WriteStorage: WriteStorageApi
        ): Promise<Array<UnversionedObjectResult<OneTest$TestUnversioned>>> {
            const objsPromises = new Array(1000);

            for (let i = 0; i < objsPromises.length; i++) {
                objsPromises[i] = WriteStorage.storeUnversionedObject({
                    $type$: 'OneTest$TestUnversioned',
                    data: [
                        'Getting it to work with higher values\n' +
                            'Although most common Unicode values can be represented with one ' +
                            '16-bit number (as expected early on during JavaScript ' +
                            'standardization) and fromCharCode() can be used to return a single ' +
                            'character for the most common values (i.e., UCS-2 values which are ' +
                            'the subset of UTF-16 with the most common characters), in order ' +
                            'to deal with ALL legal Unicode values (up to 21 bits), ' +
                            'fromCharCode() alone is inadequate. Since the higher code point ' +
                            'characters use two (lower value) "surrogate" numbers to form a ' +
                            'single character, String.fromCodePoint() (part of the ES2015 ' +
                            'standard) can be used to return such a pair and thus adequately' +
                            ' represent these higher valued characters.'
                    ]
                });
            }

            return Promise.all(objsPromises);
        }.toString();

    it.skip('should create objects 1-by-1 and measure the time it takes', async function test13() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(250000);

        const result = await StorageTestInit.createCodeModule(
            'StorageBaseTestCreateUnversionedSingleTest',
            moduleCodeForPerfTestSingle
        );

        expect(result.obj.$type$).to.equal('Module');
        expect(result.obj.name).to.equal('@module/StorageBaseTestCreateUnversionedSingleTest');
        expect(result.obj.requires!.length).to.equal(0);
        expect(result.obj.code).to.equal(
            await CryptoHelpers.createCryptoHash(moduleCodeForPerfTestSingle)
        );

        const startTime = Date.now();
        console.log('Start one-by-one unversioned obj. creation... (this may take a while)');

        await createManyObjectsThroughPurePlan({
            module: '@module/StorageBaseTestCreateUnversionedSingleTest',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE}
        });

        console.log('Done, duration ' + String((Date.now() - startTime) / 1000) + 's');
    });

    async function createVersionMaptestObjects(): Promise<
        [
            VersionedObjectResult<OneTest$TestVersioned>,
            VersionedObjectResult<OneTest$TestVersioned>,
            VersionedObjectResult<OneTest$TestVersioned>,
            VersionedObjectResult<OneTest$TestVersioned>
        ]
    > {
        closeInstance();

        await StorageTestInit.init({
            email: 'test@test.com',
            secret: 'ONE KEY',
            name: 'test',
            addTypes: true,
            deleteDb: true
        });

        const result1 = await storeVersionedObject({
            $type$: 'OneTest$TestVersioned',
            id: ['id item 1', 'id item 2', 'id item 3'],
            data: ['item 1', 'item 2', 'item 3']
        });
        const result2 = await storeVersionedObject({
            $type$: 'OneTest$TestVersioned',
            id: ['id item 1', 'id item 2', 'id item 3'],
            data: ['item 1']
        });
        const result3 = await storeVersionedObject({
            $type$: 'OneTest$TestVersioned',
            id: ['id item 1', 'id item 2', 'id item 3'],
            data: ['item 2', 'item 3']
        });
        const result4 = await storeVersionedObject({
            $type$: 'OneTest$TestVersioned',
            id: ['id item 1', 'id item 2', 'id item 3'],
            data: ['item 3', 'item 42']
        });

        return [result1, result2, result3, result4];
    }

    it('should query the version map with getNthVersionMapHash', async function test14() {
        const [result1, result2, result3, result4] = await createVersionMaptestObjects();

        const hashLast1 = await getNthVersionMapHash(result1.idHash);
        const hashLast2 = await getNthVersionMapHash(result1.idHash, -1);

        expect(hashLast1).to.equal(hashLast2);
        expect(hashLast1).to.equal(result4.hash);

        const hash1 = await getNthVersionMapHash(result1.idHash, 0);
        const hash2 = await getNthVersionMapHash(result1.idHash, 1);
        const hash3 = await getNthVersionMapHash(result1.idHash, 2);
        const hash4 = await getNthVersionMapHash(result1.idHash, 3);

        expect(hash1).to.equal(result1.hash);
        expect(hash2).to.equal(result2.hash);
        expect(hash3).to.equal(result3.hash);
        expect(hash4).to.equal(result4.hash);

        await closeAndDeleteCurrentInstance();
    });

    it('should query the version map with getNthVersionMapEntry', async function test14() {
        const [result1, result2, result3, result4] = await createVersionMaptestObjects();

        const entryLast1 = await getNthVersionMapEntry(result1.idHash);
        const entryLast2 = await getNthVersionMapEntry(result1.idHash, -1);

        expect(entryLast1).to.deep.equal(entryLast2);
        expect(entryLast1).to.deep.equal({hash: result4.hash, timestamp: result4.timestamp});

        const entry1 = await getNthVersionMapEntry(result1.idHash, 0);
        const entry2 = await getNthVersionMapEntry(result1.idHash, 1);
        const entry3 = await getNthVersionMapEntry(result1.idHash, 2);
        const entry4 = await getNthVersionMapEntry(result1.idHash, 3);

        expect(entry1).to.deep.equal({hash: result1.hash, timestamp: result1.timestamp});
        expect(entry2).to.deep.equal({hash: result2.hash, timestamp: result2.timestamp});
        expect(entry3).to.deep.equal({hash: result3.hash, timestamp: result3.timestamp});
        expect(entry4).to.deep.equal({hash: result4.hash, timestamp: result4.timestamp});

        await closeAndDeleteCurrentInstance();
    });

    it('should query the version map with getAllVersionMapEntries', async function test14() {
        const [result1, result2, result3, result4] = await createVersionMaptestObjects();

        const instanceObjVersionMap = await getAllVersionMapEntries(result1.idHash);

        expect(instanceObjVersionMap[0].timestamp).to.equal(result1.timestamp);
        expect(instanceObjVersionMap[1].timestamp).to.equal(result2.timestamp);
        expect(instanceObjVersionMap[2].timestamp).to.equal(result3.timestamp);
        expect(instanceObjVersionMap[3].timestamp).to.equal(result4.timestamp);

        expect(instanceObjVersionMap[0].hash).to.equal(result1.hash);
        expect(instanceObjVersionMap[1].hash).to.equal(result2.hash);
        expect(instanceObjVersionMap[2].hash).to.equal(result3.hash);
        expect(instanceObjVersionMap[3].hash).to.equal(result4.hash);

        await closeAndDeleteCurrentInstance();
    });

    it('should query the version map with getTimestampForHash', async function test14() {
        const [result1, result2, result3, result4] = await createVersionMaptestObjects();

        const timestamp1 = await getTimestampForHash(result1.idHash, result1.hash);
        const timestamp2 = await getTimestampForHash(result1.idHash, result2.hash);
        const timestamp3 = await getTimestampForHash(result1.idHash, result3.hash);
        const timestamp4 = await getTimestampForHash(result1.idHash, result4.hash);

        expect(timestamp1).to.equal(result1.timestamp);
        expect(timestamp2).to.equal(result2.timestamp);
        expect(timestamp3).to.equal(result3.timestamp);
        expect(timestamp4).to.equal(result4.timestamp);

        await closeAndDeleteCurrentInstance();
    });
});
