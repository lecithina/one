// @flow
'use strict';

/* eslint-disable no-console, arrow-parens, no-await-in-loop */

/*::
import type {
  AnyObjectCreation, FileCreation, VersionedObjectCreation, UnversionedObjectCreation,
  WriteStorageApi
} from '../lib/storage.js.flow';
import type {SimpleWriteStream} from '../lib/storage-base-common.js.flow';
import type {
  InstanceObj,PersonObj,PlanObj,RecipeObj,ReferenceObj
} from '../lib/core-types.js.flow';
 */

const expect = require('chai').expect;

// Load the logger module - it will listen on the MessageBus and log certain events
// require('../lib/logger.js').start();

const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const Instance = require('../lib/instance.js');
const ObjectUtils = require('../lib/util/object.js');
const ObjectRecipes = require('../lib/object-recipes.js');
const ObjectToMicrodata = require('../lib/object-to-microdata.js');
const PromiseUtils = require('../lib/util/promise.js');
const StorageUnversionedObjects = require('../lib/storage-unversioned-objects.js');
const StorageBase = require('../lib/system/storage-base.js');
const Storage = require('../lib/storage.js');
const VersionMapQuery = require('../lib/version-map-query.js');

const StorageTestInit = require('./_storage-helpers.js');

const TEST_RECIPES = require('./_register-types.js').RECIPES;

describe('Storage base test', () => {
    before(() => StorageTestInit.init());

    it('should create 2x4 FIRST-RUN bootstrap files', async () => {
        const owner = {
            type: 'Person',
            email: 'test@test.com'
        };

        // 4 objects for Person (includes Plan, PlanEnd, and version map)
        const ownerIdHash/*: SHA256Hash*/ = await ObjectUtils.calculateIdHashOfObj(owner);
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

        // 4 objects for Instance (includes Plan, PlanEnd, and version map)
        const instanceIdHash = await ObjectUtils.calculateIdHashOfObj(instance);
        const instanceHash = await ObjectUtils.calculateHashOfObj(instance);

        const planHash = await CryptoHelpers.createCryptoHash(
            '<span itemscope itemtype="http://gecko.io/Plan">' +
            '<span itemprop="parameters">' +
            '["test",{"email":"test@test.com","type":"Person"}]' +
            '</span>' +
            '<span itemprop="moduleName">lib/instance-updater</span>' +
            '</span>'
        );

        const planEndHash = await CryptoHelpers.createCryptoHash(
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/PlanEnd">' +
                '<span itemprop="plan">' + planHash + '</span>' +
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        );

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

        const ownerObjVersionMap = await VersionMapQuery.getAllEntries(ownerIdHash);
        const instanceObjVersionMap = await VersionMapQuery.getAllEntries(instanceIdHash);
        const ownerObj = await Storage.getObjectWithType(
            ownerObjVersionMap[0].objHash, 'Person'
        );
        const instanceObj = await Storage.getObjectWithType(
            instanceObjVersionMap[0].objHash, 'Instance'
        );

        const planObj = await Storage.getObjectWithType(planHash, 'Plan');
        const planEndObj = await Storage.getObjectWithType(planEndHash, 'PlanEnd');

        const ownerTimestamp = ownerObjVersionMap[0].timestamp;
        const instanceTimestamp = instanceObjVersionMap[0].timestamp;
        expect(typeof ownerTimestamp).to.equal('number');
        expect(typeof instanceTimestamp).to.equal('number');

        expect(ownerObjVersionMap).to.deep.equal([
            {timestamp: ownerTimestamp, planHash, objHash: ownerHash}
        ]);
        expect(instanceObjVersionMap).to.deep.equal([
            {timestamp: instanceTimestamp, planHash, objHash: instanceHash}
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
        expect(planObj).to.deep.equal({
            type: 'Plan',
            parameters: '["test",{"email":"test@test.com","type":"Person"}]',
            moduleName: 'lib/instance-updater'
        });
        // We don't know the exact timestamp, checking for "number" should be enough
        expect(typeof planEndObj.startTime).to.equal('number');
        expect(typeof planEndObj.endTime).to.equal('number');
        expect(typeof planEndObj.object[0].timestamp).to.equal('number');
        expect(typeof planEndObj.object[1].timestamp).to.equal('number');
        expect(planEndObj).to.deep.equal({
            type: 'PlanEnd',
            plan: planHash,
            startTime: planEndObj.startTime,
            endTime: planEndObj.endTime,
            object: [
                {
                    reference: {
                        type: 'Reference',
                        hash: ownerObjVersionMap[0].objHash
                    },
                    type: 'Person',
                    status: 'new',
                    idHash: ownerIdHash,
                    timestamp: planEndObj.object[0].timestamp
                },
                {
                    reference: {
                        type: 'Reference',
                        hash: instanceObjVersionMap[0].objHash
                    },
                    type: 'Instance',
                    status: 'new',
                    idHash: instanceIdHash,
                    timestamp: planEndObj.object[1].timestamp
                }
            ],
            blob: [],
            child: [],
            clob: [],
            returns: [
                instanceObjVersionMap[0].objHash,
                ownerObjVersionMap[0].objHash
            ]
        });
        // VersionMap and PlanEnd objects are FIXED HASH, so the unpredictable PlanEnd
        // properties startTime, endTime don't matter
        expect(
            (await StorageBase.listAllObjectHashes()).sort()
        ).to.deep.equal([
            // PlanEnd
            '2297dac1d6dc470646a6a14fc627f77e1ef834889eb8b3f728a8d7d55cfd5155',
            // Plan (module "instance-updater")
            '76c23999d5fdcfe8a24d3a61a317a7235eafb7bedb7f498647ba2d09d3830732',
            // Person (owner)
            'b8d6e8d8a547d99e100e6e21203ea9bdf3838e9c7e35a0f55ab3b1b5faa9cbef',
            // Instance
            'f92a98a23a3d2350903e9d6351939185ad8e873fbf8e2b554ca1d7a9ee446552'
        ]);
        expect(
            (await StorageBase.listAllIdHashes()).sort()
        ).to.deep.equal([
            // For Instance object
            '076ae535f3e0fced088bf7838efff434a87f45b7d2a5a8a91597d71646778a0e',
            // For Person object (owner)
            '13268e03b3b629cf25f08505cf83bd92438631ebbc010ccaa24d90a74b5487a0'
        ]);
    });

    // ======================================================================================
    // UNVERSIONED TESTS
    // ======================================================================================

    it('should detect file types of the startup files', async () => {
        const files = await StorageBase.listAllObjectHashes();

        const types = await Promise.all(
            files.map(StorageBase.getFileType)
        );

        expect(types.sort()).to.deep.equal([
            'Instance',
            'Person',
            'Plan',
            'PlanEnd'
        ]);
    });

    // STUB FUNCTION - in real code the module is expected to contain the code that obtains the
    // microdata in the first place - otherwise we could have made the exploder into a Plan module
    // if we wanted to allow it to be called to do nothing but explode an object. The Plan should
    // encapsulate ALL code though, including the code that lead to the object.
    const objectCreationModule = async function (
        WriteStorage/*: WriteStorageApi*/
    )/*: Promise<Array<AnyObjectCreation>>*/ {
        const blobStream/*: SimpleWriteStream*/ = WriteStorage.createFileWriteStream();

        blobStream.promise.catch(err => console.log(err));

        for (let i = 0; i < 16; i++) {
            const uint8Array = new Uint8Array(64 * 1002);  // ca. 1 MB - but not exactly

            for (let i = 0; i < uint8Array.byteLength; i++) {
                uint8Array[i] = Math.floor(Math.random() * 255) + 1;
            }

            blobStream.write(uint8Array.buffer);
        }

        const blobResult/*: FileCreation*/ = await blobStream.end();

        const unversionedResult = await WriteStorage.storeUnversionedObject({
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
            attachment: [blobResult.objHash]
        });


        return Promise.all([
            unversionedResult, versionedResult
        ]);
    };

    it('should store various objects', async () => {
        // CREATE TEST MODULE
        const moduleCode = '"use strict;"\n' +
            'module.exports.createObjects = ' +
            await objectCreationModule.toString();

        const codeCreationResult = await StorageTestInit.createCodeModule(
            'CreateVariousObjects', moduleCode
        );
        expect(codeCreationResult.obj.type).to.equal('Module');
        expect(codeCreationResult.obj.name).to.equal('@module/CreateVariousObjects');
        expect(codeCreationResult.obj.requires).to.deep.equal([]);
        expect(codeCreationResult.obj.code).to.equal(
            await CryptoHelpers.createCryptoHash(moduleCode)
        );

        // EXECUTE TEST MODULE
        const planResults/*: Array<AnyObjectCreation>*/ = await Storage.createManyObjectsThroughPlan(
            {
                module: '@module/CreateVariousObjects',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
            }
        );

        // console.log(planResults);

        expect(planResults.length).to.equal(2);
    });

    it('should FAIL to store a versioned object unversioned', async () => {
        // CREATE TEST MODULE
        const objectCreationFAILModule = function (
            WriteStorage/*: WriteStorageApi*/
        )/*: Promise<AnyObjectCreation>*/ {
            // $FlowExpectedError - that's the point!
            return WriteStorage.storeUnversionedObject({
                type: 'Person',
                email: 'winfried@mail.com'
            });
        };

        const moduleCode = '"use strict;"\n' +
            'module.exports.createObjects = ' +
            await objectCreationFAILModule.toString();

        const codeCreationResult = await StorageTestInit.createCodeModule(
            'FAILtoCreateVersionedObject', moduleCode
        );
        expect(codeCreationResult.obj.type).to.equal('Module');
        expect(codeCreationResult.obj.name).to.equal('@module/FAILtoCreateVersionedObject');
        expect(codeCreationResult.obj.requires).to.deep.equal([]);
        expect(codeCreationResult.obj.code).to.equal(
            await CryptoHelpers.createCryptoHash(moduleCode)
        );

        // EXECUTE TEST MODULE
        try {
            await Storage.createSingleObjectThroughPlan(
                {
                    module: '@module/FAILtoCreateVersionedObject',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
                }
            );
        } catch (err) {
            expect(err).to.be.instanceof(TypeError);
            expect(err.message).to.include('Object type "Person" is versioned');
        }
    });

    it('should FAIL to store an unversioned object versioned', async () => {
        // CREATE TEST MODULE
        const objectCreationFAILModule = function (
            WriteStorage/*: WriteStorageApi*/
        )/*: Promise<AnyObjectCreation>*/ {
            // $FlowExpectedError - that's the point!
            return WriteStorage.storeVersionedObject({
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
        };

        const moduleCode = '"use strict;"\n' +
            'module.exports.createObjects = ' +
            await objectCreationFAILModule.toString();

        const codeCreationResult = await StorageTestInit.createCodeModule(
            'FAILtoCreateUnversionedObject', moduleCode
        );
        expect(codeCreationResult.obj.type).to.equal('Module');
        expect(codeCreationResult.obj.name).to.equal('@module/FAILtoCreateUnversionedObject');
        expect(codeCreationResult.obj.requires).to.deep.equal([]);
        expect(codeCreationResult.obj.code).to.equal(
            await CryptoHelpers.createCryptoHash(moduleCode)
        );

        // EXECUTE TEST MODULE
        try {
            await Storage.createSingleObjectThroughPlan(
                {
                    module: '@module/FAILtoCreateUnversionedObject',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
                }
            );
        } catch (err) {
            expect(err).to.be.instanceof(TypeError);
            expect(err.message).to.include('OneTest$KeyValueMap is not a versioned object type');
        }
    });

    const planEndObj = {
        type: 'PlanEnd',
        plan: 'afafafafaccacacfafafdadaafafafafaccacac1afafafafaccacacfafafdada',
        startTime: 1495478035283,
        endTime: 1495478035323,
        // child: [],
        object: [
            {
                type: 'Person',
                reference: {
                    type: 'Reference',
                    hash: '2222222222222222222222222222222222222222222222222222222222222222'
                },
                status: 'new',
                timestamp: 0
            }
        ],
        blob: [],
        child: [],
        clob: [],
        returns: [
            '2222222222222222222222222222222222222222222222222222222222222222'
        ]
    };

    it('should store system objects using fixed hash (INTERNAL API)', async () => {
        expect(
            await StorageBase.writeUTF8TextFile(
                // $FlowExpectedError - Our test PlanEnd object is incomplete
                ObjectToMicrodata.convert(planEndObj),
                '1111111111111111111111111111111111111111111111111111111111111111'
            )
        )
        .to.deep.equal(Storage.CREATION_STATUS.NEW);
    });

    it('should load the system objects using fixed hash (INTERNAL API)', async () => {
        expect(
            await StorageUnversionedObjects.getObjectWithType(
                ('1111111111111111111111111111111111111111111111111111111111111111'/*: any*/),
                'PlanEnd'
            )
        ).to.deep.equal(planEndObj);
    });

    it('should FAIL to load a non-existing object', async () => {
        expect(
            await Storage.getObject(('INVALID HASH'/*: any*/))
            .catch(err => ({isFileNotFoundError: err.name === 'FileNotFoundError'}))
        )
        .to.deep.equal({isFileNotFoundError: true});
    });


    // ======================================================================================
    // VERSIONED TESTS
    // ======================================================================================

    it('should FAIL to load non-existing versioned object', async () => {
        try {
            await Storage.getObjectByIdObj({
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

        /**
         * All objects have the same ID object!
         * @type {OnePersonObject[]}
         */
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
                PromiseUtils.serializeWithType(
                    'storage-test',
                    () => Storage.createSingleObjectThroughPlan({module: 'lib/identity'}, obj)
                )
            )
        );

        const versions = await Storage.listVersionsByIdObj(testObjects[0]);
        expect(versions.length).to.equal(5);

        const get1stObject = await Storage.getObjectByIdObj(testObjects[0], 0);
        expect(get1stObject).to.deep.equal(testObjects[0]);

        const get2ndObject = await Storage.getObjectByIdObj(testObjects[0], 1);
        expect(get2ndObject).to.deep.equal(testObjects[1]);

        const get3rdObject = await Storage.getObjectByIdObj(testObjects[0], 2);
        expect(get3rdObject).to.deep.equal(testObjects[2]);

        const get4thObject = await Storage.getObjectByIdObj(testObjects[0], 3);
        expect(get4thObject).to.deep.equal(testObjects[3]);

        const get5thObject = await Storage.getObjectByIdObj(testObjects[0], 4);
        expect(get5thObject).to.deep.equal(testObjects[4]);

        const getLastObject = await Storage.getObjectByIdObj(testObjects[0]);
        expect(getLastObject).to.deep.equal(testObjects[4]);
    });

    it('should handle the same Plan being started more than once simultaneously', async () => {
        const obj = {
            type: 'Person',
            email: 'otherGuy@demo.com',
            name: 'Other Guy'
        };

        await Promise.all([
            Storage.createSingleObjectThroughPlan({module: 'lib/identity'}, obj),
            Storage.createSingleObjectThroughPlan({module: 'lib/identity'}, obj),
            Storage.createSingleObjectThroughPlan({module: 'lib/identity'}, obj),
            Storage.createSingleObjectThroughPlan({module: 'lib/identity'}, obj),
            Storage.createSingleObjectThroughPlan({module: 'lib/identity'}, obj),
            Storage.createSingleObjectThroughPlan({module: 'lib/identity'}, obj)
        ]);

        const versions = await Storage.listVersionsByIdObj(obj);

        // The implicit expectation is that there is no exception/rejected promise because of an
        // "unfinished Plan" (Plan object without PlanEnd object). Checking that there is only
        // one entry in the version table of the created object actually is secondary, even though
        // it's part of the overall problem being tested.
        expect(versions.length).to.equal(1);
    });

    // TEST all version map update policies

    // Default - no options: "ALWAYS"
    it('should create new version map entry when returning existing Plan', async () => {
        const obj = {
            type: 'Person',
            email: 'different_guy@demo.com',
            name: 'Different Guy'
        };

        await Storage.createSingleObjectThroughPlan({module: 'lib/identity'}, obj);
        await Storage.createSingleObjectThroughPlan({module: 'lib/identity'}, obj);
        await Storage.createSingleObjectThroughPlan({module: 'lib/identity'}, obj);
        await Storage.createSingleObjectThroughPlan({module: 'lib/identity'}, obj);

        const versions = await Storage.listVersionsByIdObj(obj);

        // Total: 4 version entries...
        expect(versions.length).to.equal(4);

        // ...but those entries should all be the exact same key (Plan hash) and value (object hash)
        // Take the first key/value pair and then use it to compare with all the others
        const {/* timestamp, */ planHash, objHash} = versions.shift();

        // noinspection BadExpressionStatementJS
        expect(
            versions.reduce(
                (prev, {timestamp, planHash: planHash2, objHash: objHash2}) =>
                    planHash2 === planHash && objHash2 === objHash,
                true
            )
        ).to.be.true;
    });

    it(
        'should always create a version map entry for new objects even when the policy is "NONE"',
        async () => {
            // TEST 1: a completely new object (ID object is new)
            const obj1 = {
                type: 'Person',
                email: 'very_different_guy@demo.com',
                name: 'Very Different Guy'
            };

            const obj1Result = await Storage.createSingleObjectThroughPlan({
                module: 'lib/identity',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
            }, obj1);

            // TEST 2: a new object for an existing ID object
            const obj2 = {
                type: 'Person',
                email: 'very_different_guy@demo.com',
                name: 'Different Name Same Guy'
            };

            const obj2Result = await Storage.createSingleObjectThroughPlan({
                module: 'lib/identity',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
            }, obj2);

            const versions = await Storage.listVersionsByIdObj(obj1);

            expect(versions.length).to.equal(2);
            expect(versions[0].objHash).to.equal(obj1Result.objHash);
            expect(versions[1].objHash).to.equal(obj2Result.objHash);
        }
    );

    it('should test all version map policies using existing objects', async () => {
        let versions;

        // The two Plans used to create the objects will not be executed again, all subsequent
        // calls retrieve existing Plan results.

        // WE ONLY HAVE THE IDENTITY MODULE AS PLAN MODULE AND CANNOT PRODUCE THE SAME OBJECT(S)
        // USING DIFFERENT PLANS

        // PLAN #1
        // Create a starting point for the tests so that the object already exists
        const obj1 = {type: 'Person', email: 'versionMapPoliciesTest@demo.com', name: 'The Name'};
        const obj1Result = await Storage.createSingleObjectThroughPlan(
            {module: 'lib/identity'}, obj1
        );

        // PLAN #2
        // Create a second version so that there are two different versions so that the last
        // version is not the only one
        const obj2 = Object.assign({}, obj1, {name: 'The Other Name'});
        const obj2Result = await Storage.createSingleObjectThroughPlan(
            {module: 'lib/identity'}, obj2
        );

        // Check the precondition
        versions = await Storage.listVersionsByIdObj(obj1);
        expect(versions.length).to.equal(2);
        expect(versions[0].objHash).to.equal(obj1Result.objHash);
        expect(versions[1].objHash).to.equal(obj2Result.objHash);

        // Should NOT create a new entry
        await Storage.createSingleObjectThroughPlan({
            module: 'lib/identity',
            versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
        }, obj1);
        versions = await Storage.listVersionsByIdObj(obj1);
        expect(versions.length).to.equal(2);
        expect(versions[0].objHash).to.equal(obj1Result.objHash);
        expect(versions[1].objHash).to.equal(obj2Result.objHash);

        // Should NOT create a new entry
        await Storage.createSingleObjectThroughPlan({
            module: 'lib/identity',
            versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
        }, obj2);
        versions = await Storage.listVersionsByIdObj(obj1);
        expect(versions.length).to.equal(2);
        expect(versions[0].objHash).to.equal(obj1Result.objHash);
        expect(versions[1].objHash).to.equal(obj2Result.objHash);

        // Should create a new entry
        await Storage.createSingleObjectThroughPlan({
            module: 'lib/identity',
            versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
        }, obj1);
        versions = await Storage.listVersionsByIdObj(obj1);
        expect(versions.length).to.equal(3);
        expect(versions[0].objHash).to.equal(obj1Result.objHash);
        expect(versions[1].objHash).to.equal(obj2Result.objHash);
        expect(versions[2].objHash).to.equal(obj1Result.objHash);

        // Should NOT create a new entry
        await Storage.createSingleObjectThroughPlan({
            module: 'lib/identity',
            versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_CREATED_BY_PLAN}
        }, obj1);
        versions = await Storage.listVersionsByIdObj(obj1);
        expect(versions.length).to.equal(3);
        expect(versions[0].objHash).to.equal(obj1Result.objHash);
        expect(versions[1].objHash).to.equal(obj2Result.objHash);
        expect(versions[2].objHash).to.equal(obj1Result.objHash);

        // Should NOT create a new entry
        await Storage.createSingleObjectThroughPlan({
            module: 'lib/identity',
            versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_CREATED_BY_PLAN}
        }, obj2);
        versions = await Storage.listVersionsByIdObj(obj1);
        expect(versions.length).to.equal(3);
        expect(versions[0].objHash).to.equal(obj1Result.objHash);
        expect(versions[1].objHash).to.equal(obj2Result.objHash);
        expect(versions[2].objHash).to.equal(obj1Result.objHash);

        // Should NOT create a new entry
        await Storage.createSingleObjectThroughPlan({
            module: 'lib/identity',
            versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST_AND_CREATED_BY_PLAN}
        }, obj1);
        versions = await Storage.listVersionsByIdObj(obj1);
        expect(versions.length).to.equal(3);
        expect(versions[0].objHash).to.equal(obj1Result.objHash);
        expect(versions[1].objHash).to.equal(obj2Result.objHash);
        expect(versions[2].objHash).to.equal(obj1Result.objHash);

        // Should create a new entry
        await Storage.createSingleObjectThroughPlan({
            module: 'lib/identity',
            versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST_AND_CREATED_BY_PLAN}
        }, obj2);
        versions = await Storage.listVersionsByIdObj(obj1);
        expect(versions.length).to.equal(4);
        expect(versions[0].objHash).to.equal(obj1Result.objHash);
        expect(versions[1].objHash).to.equal(obj2Result.objHash);
        expect(versions[2].objHash).to.equal(obj1Result.objHash);
        expect(versions[3].objHash).to.equal(obj2Result.objHash);
    });

    const moduleCodeForRandomPersonObj = `
'use strict;'

const createRandomHexString = require('lib/system/crypto-helpers.js').createRandomHexString;

module.exports.createObjects = function (WriteStorage, name) {
    return WriteStorage.storeVersionedObject({
        type: 'Person',
        email: createRandomHexString(15) + '@' + createRandomHexString(15) + '.com',
        name
    });
};
`;

    it(
        'should create a Module object and code CLOB using Plan module "lib/module-importer"',
        async () => {
            const result = await StorageTestInit.createCodeModule(
                'CreateRandomPerson', moduleCodeForRandomPersonObj
            );

            expect(result.obj.type).to.equal('Module');
            expect(result.obj.name).to.equal('@module/CreateRandomPerson');
            expect(result.obj.requires).to.deep.equal(['lib/system/crypto-helpers.js']);
            expect(result.obj.code).to.equal(
                await CryptoHelpers.createCryptoHash(moduleCodeForRandomPersonObj)
            );
        }
    );

    // TEST forced:true rerunning of previous Plans (success and failure)
    it(
        'should re-run an already resolved Plan when force=true',
        async () => {
            let versions, objResult;

            // Create a starting point for the tests so that the object already exists
            const obj1 = {
                type: 'Person',
                email: 'force-test@demo.com',
                name: 'The Name'
            };

            objResult = await Storage.createSingleObjectThroughPlan(
                {module: 'lib/identity'}, obj1
            );

            // Check the precondition
            versions = await Storage.listVersionsByIdObj(obj1);
            expect(versions.length).to.equal(1);
            expect(versions[0].objHash).to.equal(objResult.objHash);

            // TEST 1
            objResult = await Storage.createSingleObjectThroughPlan(
                {
                    module: 'lib/identity',
                    // version map policy is ALWAYS by default
                    force: true
                }, obj1
            );
            versions = await Storage.listVersionsByIdObj(obj1);
            expect(versions.length).to.equal(2);
            expect(versions[0].objHash).to.equal(objResult.objHash);
            expect(versions[1].objHash).to.equal(objResult.objHash);

            // TEST 2
            objResult = await Storage.createSingleObjectThroughPlan(
                {
                    module: 'lib/identity',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE},
                    force: true
                }, obj1
            );
            versions = await Storage.listVersionsByIdObj(obj1);
            expect(versions.length).to.equal(2);
            expect(versions[0].objHash).to.equal(objResult.objHash);
            expect(versions[1].objHash).to.equal(objResult.objHash);

            // TEST 3
            objResult = await Storage.createSingleObjectThroughPlan(
                {
                    module: 'lib/identity',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.ALWAYS},
                    force: true
                }, obj1
            );
            versions = await Storage.listVersionsByIdObj(obj1);
            expect(versions.length).to.equal(3);
            expect(versions[0].objHash).to.equal(objResult.objHash);
            expect(versions[1].objHash).to.equal(objResult.objHash);
            expect(versions[2].objHash).to.equal(objResult.objHash);

            // TEST 4
            await Storage.createManyObjectsThroughPlan(
                {
                    module: 'lib/identity',
                    versionMapPolicy: {'Person': Storage.VERSION_UPDATES.NONE}
                },
                obj1, obj1, obj1, obj1
            );
            versions = await Storage.listVersionsByIdObj(obj1);
            expect(versions.length).to.equal(3);
            expect(versions[0].objHash).to.equal(objResult.objHash);
            expect(versions[1].objHash).to.equal(objResult.objHash);
            expect(versions[2].objHash).to.equal(objResult.objHash);

            // Prepare for failures: Load a code module that stores a random Person object each
            // time it is called.
            const result = await StorageTestInit.createCodeModule(
                'CreateRandomPerson', moduleCodeForRandomPersonObj
            );

            expect(result.obj.type).to.equal('Module');
            expect(result.obj.name).to.equal('@module/CreateRandomPerson');
            expect(result.obj.requires).to.deep.equal(['lib/system/crypto-helpers.js']);
            expect(result.obj.code).to.equal(
                await CryptoHelpers.createCryptoHash(moduleCodeForRandomPersonObj)
            );

            // TEST 5 (FAILURE)
            // A) SETUP
            objResult = await Storage.createSingleObjectThroughPlan(
                {
                    module: '@module/CreateRandomPerson',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
                }, 'FirstName LastName'
            );
            versions = await Storage.listVersionsByIdObj(objResult.obj);
            expect(objResult.obj.name).to.equal('FirstName LastName');
            expect(versions.length).to.equal(1);

            // B) RE-RUN FAILURE (exact same Plan as in (A) - different result)
            const failure = await Storage.createSingleObjectThroughPlan(
                {
                    module: '@module/CreateRandomPerson',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE},
                    force: true
                }, 'FirstName LastName'
            )
            .then(() => ({isError: false, message: ''}))
            .catch(err => ({isError: err instanceof Error, message: err.message}));

            const expectedPlanMicrodata =
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://gecko.io/Plan">' +
                    '<span itemprop="parameters">["FirstName LastName"]</span>' +
                    '<span itemprop="moduleName">@module/CreateRandomPerson</span>' +
                    '<span itemprop="moduleHash" itemscope itemtype="http://gecko.io/Reference">' +
                        '<a itemprop="hash" href="d3631ba2a8347af430edf6fe286297f98557ad80a3a99129a0c11afdb5e3fc6a">' +
                            'd3631ba2a8347af430edf6fe286297f98557ad80a3a99129a0c11afdb5e3fc6a' +
                        '</a>' +
                    '</span>' +
                    '<span itemprop="namedDependency">lib/system/crypto-helpers</span>' +
                '</span>';
                /*eslint-enabled indent*/ // @formatter:on

            const expectedPlanHash = await CryptoHelpers.createCryptoHash(expectedPlanMicrodata);

            let planMicrodata;

            try {
                planMicrodata = await StorageBase.readUTF8TextFile(expectedPlanHash);
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }

            expect(planMicrodata).to.equal(expectedPlanMicrodata);
            expect(failure.isError).to.equal(true);
            expect(failure.message).to.have.string(
                'Previous PlanEnd object different from new results for Plan ' +
                expectedPlanHash + '\n\n"[object]" item differs'
            );
        }
    );

    it(
        'should rollback a Plan that crashes after creating versioned objects',
        async () => {
            const moduleCodeForCrashingPlan = '"use strict;"\nmodule.exports.createObjects = ' +
                (async function (WriteStorage) {
                    const fromPersonResult/*: VersionedObjectCreation<PersonObj>*/ =
                        await WriteStorage.storeVersionedObject({
                            type: 'Person',
                            email: 'from@plan.com',
                            name: 'Mr. From'
                        });

                    const toPersonResult/*: VersionedObjectCreation<PersonObj>*/ =
                        await WriteStorage.storeVersionedObject({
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
                }).toString();

            const result = await StorageTestInit.createCodeModule(
                'CrashingPlan', moduleCodeForCrashingPlan
            );

            expect(result.obj.type).to.equal('Module');
            expect(result.obj.name).to.equal('@module/CrashingPlan');
            expect(result.obj.requires.length).to.equal(0);
            expect(result.obj.code).to.equal(
                await CryptoHelpers.createCryptoHash(moduleCodeForCrashingPlan)
            );

            // Let one of the Person objects in the test already exist, so that the rollback
            // only removes the latest version but not all of them. This ensures that the new
            // version map _entry_ is removed but not the entire map.
            await Storage.createSingleObjectThroughPlan(
                {module: 'lib/identity'}, {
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
            const failure = await Storage.createSingleObjectThroughPlan(
                {
                    module: '@module/CrashingPlan',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
                }
            )
            .then(() => ({isError: false, message: ''}))
            .catch(err => ({isError: err instanceof Error, message: err.message}));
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
            expect(filesAfterPlan.size).to.equal(3);
            expect(versionMapsAfterPlan.size).to.equal(2);
            expect(reverseMapsAfterPlan.size).to.equal(3);
        }
    );

    it('should load types stored with an instance', async () => {
        const instanceObjInitial/*: InstanceObj*/ = await StorageTestInit.init(
            'test@test.com',  // email (Person, owner)
            'test',    // instanceName (Instance)
            'testDb',  // dbKey (directory)
            true,      // createIfMissing
            false,     // addTypes
            true       // deleteDb
        );

        const instanceObj1/*: InstanceObj*/ = await Storage.getObjectByIdObj(instanceObjInitial);
        expect(instanceObj1.recipe.length).to.equal(0);
        expect(instanceObj1.module.length).to.equal(0);

        // Array<VersionedObjectCreation<InstanceObj|RecipeObj|PersonObj>>
        const r1 = await Instance.registerRecipes(TEST_RECIPES);
        expect(r1.length).to.equal(TEST_RECIPES.length + 1);

        const instanceObj2/*: InstanceObj*/ = await Storage.getObjectByIdObj(instanceObjInitial);
        expect(instanceObj2.recipe.length).to.equal(TEST_RECIPES.length);
        expect(instanceObj2.module.length).to.equal(0);

        Instance.close();

        const instanceObjReloaded/*: InstanceObj*/ = await StorageTestInit.init(
            'test@test.com',
            'test',
            'testDb',
            false,  // NO "CREATE IF MISSING"
            false,  // NO ADDING OF TEST TYPES (must come from the instance)
            false   // NO DATABASE DELETION
        );

        expect(instanceObjReloaded.recipe.length).to.equal(TEST_RECIPES.length);
        expect(instanceObjReloaded.module.length).to.equal(0);

        for (const refObj/*: ReferenceObj*/ of instanceObjReloaded.recipe) {
            const recipeObj/*: RecipeObj*/ = await Storage.getObjectWithType(refObj.hash, 'Recipe');
            expect(
                ObjectRecipes.hasRecipe(recipeObj.name),
                'Type not installed: ' + recipeObj.name
            ).to.be.true;
        }
    });

    const moduleCodeForPerfTestSingle = '"use strict;"\nmodule.exports.createObjects = ' +
        (function (WriteStorage)/*: Promise<Array<UnversionedObjectCreation<any>>>*/ {
            const objsPromises = new Array(1000);

            for (let i = 0; i < objsPromises.length; i++) {
                objsPromises[i] = WriteStorage.storeUnversionedObject({
                    type: 'OneTest$TestUnversioned',
                    value: [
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
        }).toString();

    it.skip(
        'should create objects in one by one and measure the time it takes',
        async function () {
            // eslint-disable-next-line no-invalid-this
            this.timeout(250000);

            const result = await StorageTestInit.createCodeModule(
                'CreateUnversionedSingleTest', moduleCodeForPerfTestSingle
            );

            expect(result.obj.type).to.equal('Module');
            expect(result.obj.name).to.equal('@module/CreateUnversionedSingleTest');
            expect(result.obj.requires.length).to.equal(0);
            expect(result.obj.code).to.equal(
                await CryptoHelpers.createCryptoHash(moduleCodeForPerfTestSingle)
            );

            const start = Date.now();
            console.log('Start one-by-one unversioned obj. creation... (this may take a while)');

            await Storage.createManyObjectsThroughPlan(
                {
                    module: '@module/CreateUnversionedSingleTest',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
                }
            );

            console.log('Done, duration ' + String((Date.now() - start) / 1000) + 's');
        }
    );

    // WriteStorage.storeUnversionedObjects thus far is browser-only and with the limitation
    // that no maps are updated

    const moduleCodeForPerfTestBulk = '"use strict;"\nmodule.exports.createObjects = ' +
        (function (WriteStorage)/*: Promise<Array<UnversionedObjectCreation<any>>>*/ {
            const objs = new Array(1000);

            for (let i = 0; i < objs.length; i++) {
                objs[i] = {
                    type: 'OneTest$TestUnversioned',
                    value: [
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
        }).toString();

    it.skip(
        'should create objects in bulk and measure the time it takes',
        async function () {
            // eslint-disable-next-line no-invalid-this
            this.timeout(250000);

            const result = await StorageTestInit.createCodeModule(
                'CreateUnversionedBulkTest', moduleCodeForPerfTestBulk
            );

            expect(result.obj.type).to.equal('Module');
            expect(result.obj.name).to.equal('@module/CreateUnversionedBulkTest');
            expect(result.obj.requires.length).to.equal(0);
            expect(result.obj.code).to.equal(
                await CryptoHelpers.createCryptoHash(moduleCodeForPerfTestBulk)
            );

            const start = Date.now();
            console.log('Start bulk unversioned obj. creation... (this may take a while)');

            await Storage.createManyObjectsThroughPlan(
                {
                    module: '@module/CreateUnversionedBulkTest',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
                }
            );

            console.log('Done, duration ' + String((Date.now() - start) / 1000) + 's');
        }
    );

    after(() => StorageTestInit.deleteTestDB());
});
