// @flow
'use strict';

const expect = require('chai').expect;

// Load the logger module - it will listen on the MessageBus and log certain events
// require('../lib/logger.js').start();

require('./_register-types.js');

const StorageBase = require('../lib/system/storage-base.js');
const Storage = require('../lib/storage.js');
const CryptoHelpers = require('../lib/system/crypto-helpers.js');

const StorageTestInit = require('./_storage-helpers.js');

describe('Storage ReverseMap test', () => {
    before(StorageTestInit.init);

    const moduleCodeForReferenceTestPlan = `
'use strict;'

module.exports.createObjects = async function (WriteStorage) {
    const unversioned = await WriteStorage.storeUnversionedObject({
        type: 'KeyValueMap',
        name: 'Demo Map',
        valuesAreArrays: false,
        item: [
            {
                type: 'KeyValueMapItem',
                key: 'key 1',
                value: 'value 1' 
            },
            {
                type: 'KeyValueMapItem',
                key: 'key 2',
                value: 'value 2' 
            },
            {
                type: 'KeyValueMapItem',
                key: 'key 3',
                value: 'value 3' 
            }
        ]
    });
    
    const versionedObj = {
        type: 'Person',
        email: 'reference-test@plan.com',
        name: 'Mr. Reference Test'
    };

    const versioned = await WriteStorage.storeVersionedObject(versionedObj);

    const referencing = await WriteStorage.storeUnversionedObject({
        type: 'ReferenceTest',
        versionedRef: {
            type: 'Reference',
            hash: versioned.objHash,
            id: versioned.idHash
        },
        unversionedRef: {
            type: 'Reference',
            hash: unversioned.objHash
        },
        idRef: {
            type: 'Reference',
            id: versioned.idHash
        }
    });

    return versioned;
};
`;

    it('should create cross-referencing versioned and unversioned objects and ReverseMaps"',
        async () => {
            const codeCreationResult = await StorageTestInit.createCodeModule(
                'ReferenceTestPlan', moduleCodeForReferenceTestPlan
            );

            expect(codeCreationResult.obj.type).to.equal('Module');
            expect(codeCreationResult.obj.name).to.equal('@module/ReferenceTestPlan');
            expect(codeCreationResult.obj.requires.length).to.equal(0);
            expect(codeCreationResult.obj.code).to.equal(
                CryptoHelpers.createCryptoHash(moduleCodeForReferenceTestPlan)
            );

            const filesBeforePlan = new Set(
                await StorageBase.listAllHashes()
            );

            // Creates
            // - 1 Plan object
            // - 1 unversioned KeyValueMap
            // - 1 versioned Person object
            // - 1 VersionMap (Person)
            // - 1 unversioned ReferenceTest
            // - 2 ReverseMaps KeyValueMap, Person => ReferenceTest
            // - 1 PlanEnd object
            // - 2 ReverseMaps KeyValueMap, Person => PlanEnd
            await Storage.createSingleObjectThroughPlan(
                {
                    module: '@module/ReferenceTestPlan',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
                }
            );

            // Find the difference
            const filesAfterPlan = await (async () => {
                const s = new Set(await StorageBase.listAllHashes());
                filesBeforePlan.forEach(file => s.delete(file));
                return Array.from(s);
            })();

            let actualObjects;

            try {
                actualObjects = new Map(
                    (
                        await Promise.all(
                            filesAfterPlan.map(file => StorageBase.readUTF8TextFile(file))
                        )
                    )
                    .map((obj, index) => [filesAfterPlan[index], obj])
                );
            } catch (err) {
                // A method to get a full stack trace from async. function calls
                err.stack += (new Error()).stack;
                throw err;
            }

            // =============================================================================
            // Checking the results
            // =============================================================================

            // eslint-disable-next-line no-console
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

            const expectedPlanObjHash = CryptoHelpers.createCryptoHash(expectedPlanObj);

            expect(actualObjects.get(expectedPlanObjHash)).to.equal(expectedPlanObj);

            actualObjects.delete(expectedPlanObjHash);

            // =============================================================================
            // 2 KeyValueMap
            // =============================================================================

            const expectedKeyValueMapObj =
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://gecko.io/KeyValueMap">' +
                    '<span itemprop="name">Demo Map</span>' +
                    '<span itemprop="valuesAreArrays">false</span>' +
                    '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">' +
                        '<span itemprop="key">key 1</span>' +
                        '<span itemprop="value">value 1</span>' +
                    '</span>' +
                    '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">' +
                        '<span itemprop="key">key 2</span>' +
                        '<span itemprop="value">value 2</span>' +
                    '</span>' +
                    '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">' +
                        '<span itemprop="key">key 3</span>' +
                        '<span itemprop="value">value 3</span>' +
                    '</span>' +
                '</span>';
                /*eslint-enabled indent*/ // @formatter:on

            const expectedKeyValueMapObjHash = CryptoHelpers.createCryptoHash(expectedKeyValueMapObj);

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

            const expectedPersonObjHash = CryptoHelpers.createCryptoHash(expectedPersonObj);

            expect(actualObjects.get(expectedPersonObjHash)).to.equal(expectedPersonObj);

            actualObjects.delete(expectedPersonObjHash);

            // =============================================================================
            // 4 VersionMap (Person)
            // =============================================================================

            const expectedPersonIdHash = CryptoHelpers.createCryptoHash(
                /*eslint-disable indent*/ // @formatter:off
                '<span data-id-object="true" itemscope itemtype="http://gecko.io/Person">' +
                    '<span itemprop="email">reference-test@plan.com</span>' +
                '</span>'
                /*eslint-enabled indent*/ // @formatter:on
            );

            // stored under expectedPersonIdHash
            const expectedPersonVersionMapObj =
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://gecko.io/VersionMap">' +
                expectedPlanObjHash + ',' + expectedPersonObjHash;
                /*eslint-enabled indent*/ // @formatter:on

            expect(actualObjects.get(expectedPersonIdHash)).to.equal(expectedPersonVersionMapObj);

            actualObjects.delete(expectedPersonIdHash);

            // =============================================================================
            // 5 ReferenceTest
            // =============================================================================

            const expectedReferenceTestObj =
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://gecko.io/ReferenceTest">' +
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
                    '<span itemprop="idRef" itemscope itemtype="http://gecko.io/Reference">' +
                        '<span itemprop="id">' + expectedPersonIdHash + '</span>' +
                    '</span>' +
                '</span>';
                /*eslint-enabled indent*/ // @formatter:on

            const expectedReferenceTestObjHash = CryptoHelpers.createCryptoHash(
                expectedReferenceTestObj
            );

            expect(actualObjects.get(expectedReferenceTestObjHash)).to
            .equal(expectedReferenceTestObj);

            actualObjects.delete(expectedReferenceTestObjHash);

            // =============================================================================
            // 6 ReverseMap (Person (ID) => ReferenceTest) TWO ENTRIES
            // =============================================================================

            const expectedReverseMap1Obj =
                '<span itemscope itemtype="http://gecko.io/ReverseMap">' +
                expectedPersonIdHash + ',ReferenceTest|' +
                expectedPersonObjHash + ',' + expectedReferenceTestObjHash + ';' +
                expectedPersonIdHash + ',' + expectedReferenceTestObjHash;

            const expectedReverseMap1ObjHash = CryptoHelpers.createCryptoHash(
                '<span itemscope itemtype="http://gecko.io/ReverseMap">' +
                expectedPersonIdHash + ',ReferenceTest|'
            );

            expect(actualObjects.get(expectedReverseMap1ObjHash)).to.equal(expectedReverseMap1Obj);

            actualObjects.delete(expectedReverseMap1ObjHash);

            // =============================================================================
            // 7 ReverseMap (KeyValueMap => ReferenceTest)
            // =============================================================================

            const expectedReverseMap2Obj =
                '<span itemscope itemtype="http://gecko.io/ReverseMap">' +
                expectedKeyValueMapObjHash + ',ReferenceTest|' +
                expectedKeyValueMapObjHash + ',' + expectedReferenceTestObjHash;

            const expectedReverseMap2ObjHash = CryptoHelpers.createCryptoHash(
                '<span itemscope itemtype="http://gecko.io/ReverseMap">' +
                expectedKeyValueMapObjHash + ',ReferenceTest|'
            );

            expect(actualObjects.get(expectedReverseMap2ObjHash)).to.equal(expectedReverseMap2Obj);

            actualObjects.delete(expectedReverseMap2ObjHash);

            // =============================================================================
            // 8 PlanEnd
            // =============================================================================

            const expectedPlanEndObjHash = CryptoHelpers.createCryptoHash(
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://gecko.io/PlanEnd">' +
                    '<span itemprop="plan">' + expectedPlanObjHash + '</span>' +
                '</span>'
                /*eslint-enabled indent*/ // @formatter:on
            );

            const actualPlanEndObj = await Storage.getObjectAsObjectWithType(
                expectedPlanEndObjHash, 'PlanEnd'
            );

            // SHA-256 variable - depends on startTime/endTime timestamps
            const expectedPlanEndObj =
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://gecko.io/PlanEnd">' +
                    '<span itemprop="plan">' + expectedPlanObjHash + '</span>' +
                    '<span itemprop="startTime">' + actualPlanEndObj.startTime + '</span>' +
                    '<span itemprop="endTime">' + actualPlanEndObj.endTime + '</span>' +
                    '<span itemprop="objectVersioned" itemscope itemtype="http://gecko.io/VersionedCreationResult">' +
                        '<span itemprop="object" itemscope itemtype="http://gecko.io/Reference">' +
                            '<a itemprop="hash" href="' + expectedPersonObjHash + '">' +
                                expectedPersonObjHash +
                            '</a>' +
                            '<span itemprop="id">' + expectedPersonIdHash + '</span>' +
                        '</span>' +
                        '<span itemprop="objType">Person</span>' +
                        '<span itemprop="status">new</span>' +
                        '<span itemprop="reverseMapUpdates">[]</span>' +
                        '<span itemprop="versionMapUpdate">new</span>' +
                    '</span>' +
                    '<span itemprop="objectUnversioned" itemscope itemtype="http://gecko.io/UnversionedCreationResult">' +
                        '<span itemprop="object" itemscope itemtype="http://gecko.io/Reference">' +
                            '<a itemprop="hash" href="' + expectedKeyValueMapObjHash + '">' +
                                expectedKeyValueMapObjHash +
                            '</a>' +
                        '</span>' +
                        '<span itemprop="objType">KeyValueMap</span>' +
                        '<span itemprop="status">new</span>' +
                        '<span itemprop="reverseMapUpdates">[]</span>' +
                    '</span>' +
                    '<span itemprop="objectUnversioned" itemscope itemtype="http://gecko.io/UnversionedCreationResult">' +
                        '<span itemprop="object" itemscope itemtype="http://gecko.io/Reference">' +
                            '<a itemprop="hash" href="' + expectedReferenceTestObjHash + '">' +
                                expectedReferenceTestObjHash +
                            '</a>' +
                        '</span>' +
                        '<span itemprop="objType">ReferenceTest</span>' +
                        '<span itemprop="status">new</span>' +
                        '<span itemprop="reverseMapUpdates">[' +
                            '["' + expectedPersonObjHash + '","new"],' +
                            '["' + expectedKeyValueMapObjHash + '","new"],' +
                            '["' + expectedPersonIdHash + '","appended"]' +
                        ']</span>' +
                    '</span>' +
                    '<span itemprop="returns">' + expectedPersonObjHash + '</span>' +
                '</span>';
                /*eslint-enabled indent*/ // @formatter:on

            expect(actualObjects.get(expectedPlanEndObjHash)).to.equal(expectedPlanEndObj);

            actualObjects.delete(expectedPlanEndObjHash);

            // =============================================================================
            // 9 ReverseMap (ReferenceTest => PlanEnd)
            // =============================================================================

            const expectedReverseMap3Obj =
                '<span itemscope itemtype="http://gecko.io/ReverseMap">' +
                expectedReferenceTestObjHash + ',PlanEnd|' +
                expectedReferenceTestObjHash + ',' + expectedPlanEndObjHash;

            const expectedReverseMap3ObjHash = CryptoHelpers.createCryptoHash(
                '<span itemscope itemtype="http://gecko.io/ReverseMap">' +
                expectedReferenceTestObjHash + ',PlanEnd|'
            );

            expect(actualObjects.get(expectedReverseMap3ObjHash)).to.equal(expectedReverseMap3Obj);

            actualObjects.delete(expectedReverseMap3ObjHash);

            // =============================================================================
            // 10 ReverseMap (KeyValueMap => PlanEnd)
            // =============================================================================

            const expectedReverseMap4Obj =
                '<span itemscope itemtype="http://gecko.io/ReverseMap">' +
                expectedKeyValueMapObjHash + ',PlanEnd|' +
                expectedKeyValueMapObjHash + ',' + expectedPlanEndObjHash;

            const expectedReverseMap4ObjHash = CryptoHelpers.createCryptoHash(
                '<span itemscope itemtype="http://gecko.io/ReverseMap">' +
                expectedKeyValueMapObjHash + ',PlanEnd|'
            );

            expect(actualObjects.get(expectedReverseMap4ObjHash)).to.equal(expectedReverseMap4Obj);

            actualObjects.delete(expectedReverseMap4ObjHash);

            // =============================================================================
            // 11 ReverseMap (Person => PlanEnd)
            // =============================================================================

            const expectedReverseMap5Obj =
                '<span itemscope itemtype="http://gecko.io/ReverseMap">' +
                expectedPersonIdHash + ',PlanEnd|' +
                expectedPersonObjHash + ',' + expectedPlanEndObjHash;

            const expectedReverseMap5ObjHash = CryptoHelpers.createCryptoHash(
                '<span itemscope itemtype="http://gecko.io/ReverseMap">' +
                expectedPersonIdHash + ',PlanEnd|'
            );

            expect(actualObjects.get(expectedReverseMap5ObjHash)).to.equal(expectedReverseMap5Obj);

            actualObjects.delete(expectedReverseMap5ObjHash);

            // =============================================================================
            // 12 ReverseMap (Module => Plan)
            // =============================================================================

            const expectedReverseMap6Obj =
                '<span itemscope itemtype="http://gecko.io/ReverseMap">' +
                codeCreationResult.idHash + ',Plan|' +
                codeCreationResult.objHash + ',' + expectedPlanObjHash;

            const expectedReverseMap6ObjHash = CryptoHelpers.createCryptoHash(
                '<span itemscope itemtype="http://gecko.io/ReverseMap">' +
                codeCreationResult.idHash + ',Plan|'
            );

            expect(actualObjects.get(expectedReverseMap6ObjHash)).to.equal(expectedReverseMap6Obj);

            actualObjects.delete(expectedReverseMap6ObjHash);

            if (actualObjects.size > 0) {
                // eslint-disable-next-line no-console
                console.log('Unaccounted objects:\n', actualObjects);
            }

            expect(actualObjects.size).to.equal(0);
        }
    );

    after(StorageTestInit.deleteTestDB);
});
