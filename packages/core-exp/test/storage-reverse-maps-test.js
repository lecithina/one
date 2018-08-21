// @flow
'use strict';

/* eslint-disable no-console, arrow-parens */

/*::
import type {AnyObjectCreation} from '../lib/storage.js.flow';
import type {
    InstanceObj,PersonObj,PlanObj,RecipeObj,ReferenceObj,OneUnversionedObjectTypes,
    OneVersionedObjectTypes
} from '../lib/core-types.js.flow';
 */

const expect = require('chai').expect;

// Load the logger module - it will listen on the MessageBus and log certain events
// require('../lib/logger.js').start();

const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const ObjectRecipes = require('../lib/object-recipes.js');
const ReverseMapQuery = require('../lib/reverse-map-query.js');
const Storage = require('../lib/storage.js');
const StorageBase = require('../lib/system/storage-base.js');

const StorageTestInit = require('./_storage-helpers.js');

const createRefObj = (o/*: AnyObjectCreation*/)/*: ReferenceObj*/ => ({
    type: 'Reference',
    hash: o.objHash,
    // $FlowExpectedError - idHash can be undefined
    id: o.idHash
});

// Shortcut to call the identity Plan module
const identity = {
    module: 'lib/identity',
    versionMapPolicy: {'Person': Storage.VERSION_UPDATES.NONE}
};

const fn = async function (WriteStorage) {
    const unversioned = await WriteStorage.storeUnversionedObject({
        type: 'OneTest$KeyValueMap',
        name: 'Demo Map',
        keyJsType: 'string',
        valueJsType: 'string',
        valuesAreArrays: false,
        item: [
            {
                type: 'OneTest$KeyValueMapItem',
                key: 'key 1',
                value: ['value 1']
            },
            {
                type: 'OneTest$KeyValueMapItem',
                key: 'key 2',
                value: ['value 2']
            },
            {
                type: 'OneTest$KeyValueMapItem',
                key: 'key 3',
                value: ['value 3']
            }
        ]
    });

    const versionedObj = {
        type: 'Person',
        email: 'reference-test@plan.com',
        name: 'Mr. Reference Test'
    };

    const versioned = await WriteStorage.storeVersionedObject(versionedObj);

    await WriteStorage.storeUnversionedObject({
        type: 'OneTest$ReferenceTest',
        versionedRef: [
            {
                type: 'Reference',
                hash: versioned.objHash,
                id: versioned.idHash
            }
        ],
        unversionedRef: [
            {
                type: 'Reference',
                hash: unversioned.objHash
            }
        ],
        idRef: [
            {
                type: 'ReferenceToId',
                id: versioned.idHash
            }
        ]
    });

    return versioned;
};

describe('Storage reverse map test', () => {
    before(() => StorageTestInit.init());

    it(
        'should create cross-referencing versioned and unversioned objects and reverse maps"',
        async () => {
            const moduleCodeForReferenceTestPlan/*: string*/ = `'use strict;'
            module.exports.createObjects = ${fn.toString()}`;

            const codeCreationResult = await
             StorageTestInit.createCodeModule(
                'ReferenceTestPlan', moduleCodeForReferenceTestPlan
            );

            expect(codeCreationResult.obj.type).to.equal('Module');
            expect(codeCreationResult.obj.name).to.equal('@module/ReferenceTestPlan');
            expect(codeCreationResult.obj.requires.length).to.equal(0);
            expect(codeCreationResult.obj.code).to.equal(
                await CryptoHelpers.createCryptoHash(moduleCodeForReferenceTestPlan)
            );

            const filesBeforePlan = new Set(
                await StorageBase.listAllObjectHashes()
            );

            const versionMapFilesBeforePlan = new Set(
                await StorageBase.listAllIdHashes()
            );

            const reverseMapFilesBeforePlan = new Set(
                await StorageBase.listAllReverseMapNames()
            );

            // Creates
            // - 1 Plan object
            // - 1 unversioned OneTest$KeyValueMap
            // - 1 versioned Person object
            // - 1 version map (Person)
            // - 1 unversioned OneTest$ReferenceTest
            // - 2 reverse maps OneTest$KeyValueMap, Person => OneTest$ReferenceTest
            // - 1 PlanEnd object
            // - 2 reverse maps OneTest$KeyValueMap, Person => PlanEnd
            await Storage.createSingleObjectThroughPlan(
                {
                    module: '@module/ReferenceTestPlan',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
                }
            );

            // Find the difference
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

            let actualObjects;
            let actualVersionMaps;
            let actualReverseMaps;

            try {
                actualObjects = new Map(
                    (
                        await Promise.all(
                            filesAfterPlan.map(file => StorageBase.readUTF8TextFile(file))
                        )
                    )
                    .map((obj, index) => [filesAfterPlan[index], obj])
                );
                actualVersionMaps = new Map(
                    (
                        await Promise.all(
                            versionMapFilesAfterPlan.map(
                                file => StorageBase.readUTF8TextFile(file, 'version-maps')
                            )
                        )
                    )
                    .map((obj, index) => [versionMapFilesAfterPlan[index], obj])
                );
                actualReverseMaps = new Map(
                    (
                        await Promise.all(
                            reverseMapFilesAfterPlan.map(
                                file => StorageBase.readUTF8TextFile(file, 'reverse-maps')
                            )
                        )
                    )
                    .map((obj, index) => [reverseMapFilesAfterPlan[index], obj])
                );
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }

            // =============================================================================
            // Checking the results
            // =============================================================================

            // console.log(actualObjects);

            // =============================================================================
            // 1 Plan
            // =============================================================================

            const expectedPlanObj =
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://gecko.io/Plan">' +
                    '<span itemprop="parameters">[]</span>' +
                    '<span itemprop="moduleName">@module/ReferenceTestPlan</span>' +
                    '<span itemprop="moduleHash" itemscope itemtype="http://gecko.io/Reference">' +
                        '<a itemprop="hash" href="' + codeCreationResult.objHash + '">' +
                            codeCreationResult.objHash +
                        '</a>' +
                        '<span itemprop="id">' + codeCreationResult.idHash + '</span>' +
                    '</span>' +
                '</span>';
                /*eslint-enabled indent*/ // @formatter:on

            const expectedPlanObjHash = await CryptoHelpers.createCryptoHash(expectedPlanObj);

            expect(actualObjects.get(expectedPlanObjHash)).to.equal(expectedPlanObj);

            actualObjects.delete(expectedPlanObjHash);

            // =============================================================================
            // 2 OneTest$KeyValueMap
            // =============================================================================

            const expectedKeyValueMapObj =
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://gecko.io/OneTest$KeyValueMap">' +
                    '<span itemprop="name">Demo Map</span>' +
                    '<span itemprop="valuesAreArrays">false</span>' +
                    '<span itemprop="keyJsType">string</span>' +
                    '<span itemprop="valueJsType">string</span>' +
                    '<span itemprop="item" itemscope itemtype="http://gecko.io/OneTest$KeyValueMapItem">' +
                        '<span itemprop="key">key 1</span>' +
                        '<span itemprop="value">value 1</span>' +
                    '</span>' +
                    '<span itemprop="item" itemscope itemtype="http://gecko.io/OneTest$KeyValueMapItem">' +
                        '<span itemprop="key">key 2</span>' +
                        '<span itemprop="value">value 2</span>' +
                    '</span>' +
                    '<span itemprop="item" itemscope itemtype="http://gecko.io/OneTest$KeyValueMapItem">' +
                        '<span itemprop="key">key 3</span>' +
                        '<span itemprop="value">value 3</span>' +
                    '</span>' +
                '</span>';
                /*eslint-enabled indent*/ // @formatter:on

            const expectedKeyValueMapObjHash = await CryptoHelpers.createCryptoHash(
                expectedKeyValueMapObj
            );

            expect(actualObjects.get(expectedKeyValueMapObjHash)).to.equal(expectedKeyValueMapObj);

            actualObjects.delete(expectedKeyValueMapObjHash);

            // =============================================================================
            // 3 Person
            // =============================================================================

            const expectedPersonObj =
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://gecko.io/Person">' +
                    '<span itemprop="email">reference-test@plan.com</span>' +
                    '<span itemprop="name">Mr. Reference Test</span>' +
                '</span>';
                /*eslint-enabled indent*/ // @formatter:on

            const expectedPersonObjHash = await CryptoHelpers.createCryptoHash(expectedPersonObj);

            expect(actualObjects.get(expectedPersonObjHash)).to.equal(expectedPersonObj);

            actualObjects.delete(expectedPersonObjHash);

            // =============================================================================
            // 4 VersionMap (Person)
            // =============================================================================

            const expectedPersonIdHash = await CryptoHelpers.createCryptoHash(
                /*eslint-disable indent*/ // @formatter:off
                '<span data-id-object="true" itemscope itemtype="http://gecko.io/Person">' +
                    '<span itemprop="email">reference-test@plan.com</span>' +
                '</span>'
                /*eslint-enabled indent*/ // @formatter:on
            );

            // stored under expectedPersonIdHash
            const expectedPersonVersionMapObj = expectedPlanObjHash + ',' + expectedPersonObjHash + '\n';

            expect(
                // $FlowExpectedError - ignore Flow's complaint about possible undefined
                actualVersionMaps.get(expectedPersonIdHash).substr(17)
            ).to.equal(expectedPersonVersionMapObj);

            actualVersionMaps.delete(expectedPersonIdHash);

            // =============================================================================
            // 5 OneTest$ReferenceTest
            // =============================================================================

            const expectedReferenceTestObj =
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://gecko.io/OneTest$ReferenceTest">' +
                    '<span itemprop="versionedRef" itemscope itemtype="http://gecko.io/Reference">' +
                        '<a itemprop="hash" href="' + expectedPersonObjHash + '">' +
                            expectedPersonObjHash +
                        '</a>' +
                        '<span itemprop="id">' + expectedPersonIdHash + '</span>' +
                    '</span>' +
                    '<span itemprop="unversionedRef" itemscope itemtype="http://gecko.io/Reference">' +
                        '<a itemprop="hash" href="' + expectedKeyValueMapObjHash + '">' +
                            expectedKeyValueMapObjHash +
                        '</a>' +
                    '</span>' +
                    '<span itemprop="idRef" itemscope itemtype="http://gecko.io/ReferenceToId">' +
                        '<span itemprop="id">' + expectedPersonIdHash + '</span>' +
                    '</span>' +
                '</span>';
                /*eslint-enabled indent*/ // @formatter:on

            const expectedReferenceTestObjHash = await CryptoHelpers.createCryptoHash(
                expectedReferenceTestObj
            );

            expect(actualObjects.get(expectedReferenceTestObjHash)).to
            .equal(expectedReferenceTestObj);

            if (!actualObjects.delete(expectedReferenceTestObjHash)) {
                console.log('Could not delete expectedReferenceTestObjHash');
            }

            // =============================================================================
            // 6 Reverse map (Person (ID) => OneTest$ReferenceTest) TWO ENTRIES
            // =============================================================================

            const expectedReverseMap1Obj =
                expectedPersonObjHash + ',,' + expectedReferenceTestObjHash + '\n' +
                expectedPersonIdHash + ',,' + expectedReferenceTestObjHash + '\n';

            const expectedReverseMap1ObjHash = expectedPersonIdHash + '.I.to.OneTest$ReferenceTest';

            expect(
                actualReverseMaps.get(expectedReverseMap1ObjHash)
            ).to.equal(expectedReverseMap1Obj);

            actualReverseMaps.delete(expectedReverseMap1ObjHash);

            // =============================================================================
            // 7 Reverse map (OneTest$KeyValueMap => OneTest$ReferenceTest)
            // =============================================================================

            const expectedReverseMap2Obj = expectedKeyValueMapObjHash + ',,' + expectedReferenceTestObjHash + '\n';

            const expectedReverseMap2ObjHash = expectedKeyValueMapObjHash + '.H.to.OneTest$ReferenceTest';

            expect(
                actualReverseMaps.get(expectedReverseMap2ObjHash)
            ).to.equal(expectedReverseMap2Obj);

            actualReverseMaps.delete(expectedReverseMap2ObjHash);

            // =============================================================================
            // 8 PlanEnd
            // =============================================================================

            const expectedPlanEndObjHash = await CryptoHelpers.createCryptoHash(
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://gecko.io/PlanEnd">' +
                    '<span itemprop="plan">' + expectedPlanObjHash + '</span>' +
                '</span>'
                /*eslint-enabled indent*/ // @formatter:on
            );

            const actualPlanEndObj = await Storage.getObjectWithType(
                expectedPlanEndObjHash, 'PlanEnd'
            );

            // SHA-256 variable - depends on startTime/endTime timestamps
            const expectedPlanEndObj =
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://gecko.io/PlanEnd">' +
                    '<span itemprop="plan">' + expectedPlanObjHash + '</span>' +
                    '<span itemprop="startTime">' + actualPlanEndObj.startTime + '</span>' +
                    '<span itemprop="endTime">' + actualPlanEndObj.endTime + '</span>' +
                    '<span itemprop="objectVersioned">' +
                        '<span itemprop="object" itemscope itemtype="http://gecko.io/Reference">' +
                            '<a itemprop="hash" href="' + expectedPersonObjHash + '">' +
                                expectedPersonObjHash +
                            '</a>' +
                            '<span itemprop="id">' + expectedPersonIdHash + '</span>' +
                        '</span>' +
                        '<span itemprop="objType">Person</span>' +
                        '<span itemprop="status">new</span>' +
                        '<span itemprop="timestamp">' +
                            actualPlanEndObj.objectVersioned[0].timestamp +
                        '</span>' +
                    '</span>' +
                    '<span itemprop="objectUnversioned">' +
                        '<span itemprop="object" itemscope itemtype="http://gecko.io/Reference">' +
                            '<a itemprop="hash" href="' + expectedKeyValueMapObjHash + '">' +
                                expectedKeyValueMapObjHash +
                            '</a>' +
                        '</span>' +
                        '<span itemprop="objType">OneTest$KeyValueMap</span>' +
                        '<span itemprop="status">new</span>' +
                    '</span>' +
                    '<span itemprop="objectUnversioned">' +
                        '<span itemprop="object" itemscope itemtype="http://gecko.io/Reference">' +
                            '<a itemprop="hash" href="' + expectedReferenceTestObjHash + '">' +
                                expectedReferenceTestObjHash +
                            '</a>' +
                        '</span>' +
                        '<span itemprop="objType">OneTest$ReferenceTest</span>' +
                        '<span itemprop="status">new</span>' +
                    '</span>' +
                    '<span itemprop="returns">' + expectedPersonObjHash + '</span>' +
                '</span>';
                /*eslint-enabled indent*/ // @formatter:on

            expect(actualObjects.get(expectedPlanEndObjHash)).to.equal(expectedPlanEndObj);

            actualObjects.delete(expectedPlanEndObjHash);

            // =============================================================================
            // 9 Reverse map (OneTest$ReferenceTest => PlanEnd)
            // =============================================================================

            const expectedReverseMap3Obj = expectedReferenceTestObjHash + ',,' + expectedPlanEndObjHash + '\n';

            const expectedReverseMap3ObjHash = expectedReferenceTestObjHash + '.H.to.PlanEnd';

            expect(
                actualReverseMaps.get(expectedReverseMap3ObjHash)
            ).to.equal(expectedReverseMap3Obj);

            if (!actualReverseMaps.delete(expectedReverseMap3ObjHash)) {
                console.log('Could not delete expectedReferenceTestObjHash');
            }

            // =============================================================================
            // 10 Reverse map (OneTest$KeyValueMap => PlanEnd)
            // =============================================================================

            const expectedReverseMap4Obj = expectedKeyValueMapObjHash + ',,' + expectedPlanEndObjHash + '\n';

            const expectedReverseMap4ObjHash = expectedKeyValueMapObjHash + '.H.to.PlanEnd';

            expect(
                actualReverseMaps.get(expectedReverseMap4ObjHash)
            ).to.equal(expectedReverseMap4Obj);

            actualReverseMaps.delete(expectedReverseMap4ObjHash);

            // =============================================================================
            // 11 Reverse map (Person => PlanEnd)
            // =============================================================================

            const expectedReverseMap5Obj = expectedPersonObjHash + ',,' + expectedPlanEndObjHash + '\n';

            const expectedReverseMap5ObjHash = expectedPersonIdHash + '.I.to.PlanEnd';

            expect(
                actualReverseMaps.get(expectedReverseMap5ObjHash)
            ).to.equal(expectedReverseMap5Obj);

            actualReverseMaps.delete(expectedReverseMap5ObjHash);

            // =============================================================================
            // 12 Reverse map (Module => Plan)
            // =============================================================================

            const expectedReverseMap6Obj = codeCreationResult.objHash + ',,' + expectedPlanObjHash + '\n';

            const expectedReverseMap6ObjHash = codeCreationResult.idHash + '.I.to.Plan';

            expect(
                actualReverseMaps.get(expectedReverseMap6ObjHash)
            ).to.equal(expectedReverseMap6Obj);

            actualReverseMaps.delete(expectedReverseMap6ObjHash);

            if (actualObjects.size > 0) {
                console.log('Unaccounted objects:\n', actualObjects);
            }

            if (actualVersionMaps.size > 0) {
                console.log('Unaccounted version maps:\n', actualVersionMaps);
            }

            if (actualReverseMaps.size > 0) {
                console.log('Unaccounted reverse maps:\n', actualReverseMaps);
            }

            expect(actualObjects.size).to.equal(0);
            expect(actualVersionMaps.size).to.equal(0);
            expect(actualReverseMaps.size).to.equal(0);
        }
    );

    it(
        'should read all values of reverse maps"',
        async () => {
            const reverseMapFiles = new Set(
                await StorageBase.listAllReverseMapNames()
            );

            for (const name of reverseMapFiles.keys()) {
                // eslint-disable-next-line no-await-in-loop
                const allValues = await ReverseMapQuery.getAllValues(name);
                // TODO well, no error is a good start
                // console.log('allValues', allValues);
                expect(Array.isArray(allValues)).to.be.true;
            }
        }
    );

    it(
        'should read all entries of reverse maps"',
        async () => {
            const reverseMapFiles = new Set(
                await StorageBase.listAllReverseMapNames()
            );

            for (const name of reverseMapFiles.keys()) {
                // eslint-disable-next-line no-await-in-loop
                const allEntries = await ReverseMapQuery.getAllEntries(name);
                // TODO well, no error is a good start
                // console.log('allEntries', allEntries);
                expect(allEntries instanceof Map).to.be.true;
            }
        }
    );

    it(
        'should read entries of reverse maps linking most current version"',
        async () => {
            const versionedTypes = new Set(
                ObjectRecipes.getKnownTypes().filter(t => ObjectRecipes.isVersionedObjectType(t))
            );

            const [person1, person2, person3] = await Storage.createManyObjectsThroughPlan(
                identity,
                {type: 'Person', email: 'Asomeone@somewhere.org'},
                {type: 'Person', email: 'Bsomeother@someother.com'},
                {type: 'Person', email: 'Cyetanother@somewhereelse.com'}
            );

            await Storage.createManyObjectsThroughPlan(
                identity,
                {
                    type: 'OneTest$VersionedReferenceTest',
                    name: 'Test',
                    versionedRef: [
                        createRefObj(person1),createRefObj(person2),createRefObj(person3)
                    ]
                }
            );

            const reverseMapFiles = new Set(
                await StorageBase.listAllReverseMapNames()
            );

            for (const name of reverseMapFiles.keys()) {
                if (versionedTypes.has(name.split('.').pop())) {
                    // eslint-disable-next-line no-await-in-loop
                    const onlyToLatest = await ReverseMapQuery.getAllValuesLinkingMostCurrent(name);
                    // TODO well, no error is a good start
                    // console.log(onlyToLatest);
                    expect(onlyToLatest.length).to.equal(1);
                }
            }
        }
    );

    after(() => StorageTestInit.deleteTestDB());
});
