import {expect} from 'chai';
import {getCrdtMetaObject} from '../lib/crdt';
import {start} from '../lib/logger';
import type {VersionedObjectResult, WriteStorageApi} from '../lib/storage';
import {
    createManyObjectsThroughPurePlan,
    createSingleObjectThroughPurePlan,
    getObjectByIdObj,
    getObject,
    VERSION_UPDATES
} from '../lib/storage';
import {storeUnversionedObject} from '../lib/storage-unversioned-objects';
import {createCryptoHash} from '../lib/system/crypto-helpers';
import type {SHA256Hash, SHA256IdHash} from '../lib/util/type-checks';
import {calculateHashOfObj} from '../lib/util/object';

import * as StorageTestInit from './_helpers';
import type {
    OneTest$CRDT,
    OneTest$NESTED_CRDT,
    OneTest$UnversionedReferenceListTest,
    OneTest$UnversionedReferenceTest,
    OneTest$VersionedReferenceListTest
} from './_register-types';

// Load the logger module - it will listen on the MessageBus and log certain events
start({types: ['error']});

interface HashesContainer {
    OneTest$UnversionedReferenceListTest: {
        [key: string]: SHA256Hash<OneTest$UnversionedReferenceListTest> | undefined;
    };
    OneTest$UnversionedReferenceTest: {
        [key: string]: SHA256Hash<OneTest$UnversionedReferenceTest> | undefined;
    };
    OneTest$VersionedReferenceListTest: {
        [key: string]: SHA256IdHash<OneTest$VersionedReferenceListTest> | undefined;
    };
}

/** Contains all the hashes of the generated objects **/
const hashesOf: HashesContainer = {
    OneTest$UnversionedReferenceListTest: {
        o111: undefined,
        o112: undefined,
        o113: undefined,
        o11_V1: undefined,
        o11_V2: undefined,
        o11: undefined,
        root: undefined,
        root_V1: undefined,
        root_V2: undefined
    },
    OneTest$UnversionedReferenceTest: {
        ref4: undefined,
        ref3: undefined,
        ref2: undefined,
        ref1: undefined
    },
    OneTest$VersionedReferenceListTest: {
        a1: undefined,
        a2: undefined,
        b1: undefined,
        b2: undefined,
        b3: undefined,
        a: undefined,
        b: undefined,
        versioned_root: undefined
    }
};

/** Test objects generator **/
const Generator = {
    generateObjectsWithIdReferences,
    generateObjectsWithReferenceList,
    generateObjectsWithReferences
};

describe('CRDT object creation & merging test', () => {
    before(async () => {
        await StorageTestInit.init();
    });
    after(() => StorageTestInit.deleteTestDB());

    it('Should create test objects for the test', async () => {
        const moduleCode =
            '"use strict;"\nmodule.exports.createObjects = ' + createTestObjects.toString();

        const result = await StorageTestInit.createCodeModule('CreateCRDTsTestObjects', moduleCode);

        expect(result.obj.$type$).to.equal('Module');
        expect(result.obj.name).to.equal('@module/CreateCRDTsTestObjects');
        expect(result.obj.code).to.equal(await createCryptoHash(moduleCode));

        const planResults: Array<VersionedObjectResult<OneTest$CRDT | OneTest$NESTED_CRDT>> =
            await createManyObjectsThroughPurePlan(
                {
                    module: '@module/CreateCRDTsTestObjects',
                    versionMapPolicy: {'*': VERSION_UPDATES.NONE}
                },
                Generator.generateObjectsWithReferences,
                Generator.generateObjectsWithReferenceList,
                Generator.generateObjectsWithIdReferences
            );
        expect(planResults.length).to.equal(7);
    });

    //TODO This test will fail for the 'ref' property, as it expects the unversioned object circular
    // dependency to be handled recursively. This is not happening in the first iteration of CRDTs.
    it('Should test the latest version of the non-nested created object', async () => {
        const {obj} = await getObjectByIdObj({
            $type$: 'OneTest$CRDT',
            id: 'id_value'
        });

        const referenceObject1 = await getObject(
            hashesOf.OneTest$UnversionedReferenceTest
                .ref1 as SHA256Hash<OneTest$UnversionedReferenceTest>
        );
        const referenceObject2 = await getObject(
            hashesOf.OneTest$UnversionedReferenceTest
                .ref2 as SHA256Hash<OneTest$UnversionedReferenceTest>
        );
        const referenceObject3 = await getObject(
            hashesOf.OneTest$UnversionedReferenceTest
                .ref3 as SHA256Hash<OneTest$UnversionedReferenceTest>
        );
        const referenceObject4 = await getObject(
            hashesOf.OneTest$UnversionedReferenceTest
                .ref4 as SHA256Hash<OneTest$UnversionedReferenceTest>
        );

        // the desired object after the merge should look like this
        //
        // {
        //   '$type$': 'OneTest$UnversionedReferenceTest',
        //   arr: [ 'a', 'b', 'c', 'd' ],
        //   str: 'some-other-string',
        //   ref: '284fc8bcfd70902fbc3d6b9270e5820cb275459482295078d4552f657c4d246e'
        // }
        //
        // where '284fc8bcfd70902fbc3d6b9270e5820cb275459482295078d4552f657c4d246e' is
        //
        // {
        //   '$type$': 'OneTest$UnversionedReferenceTest',
        //   arr: [ 'a1', 'b1', 'c1', 'd1' ],
        //   str: 'some-other-string'
        // }
        //
        const desiredReferenceObjectAfterMergeHash = await calculateHashOfObj({
            $type$: 'OneTest$UnversionedReferenceTest',
            arr: referenceObject1.arr.concat(referenceObject3.arr),
            str: referenceObject3.str,
            ref: await calculateHashOfObj({
                $type$: 'OneTest$UnversionedReferenceTest',
                arr: referenceObject2.arr.concat(referenceObject4.arr),
                str: referenceObject4.str
            })
        });

        expect(obj).to.deep.equal({
            $type$: 'OneTest$CRDT',
            id: 'id_value',
            str: 'str_value',
            ref: desiredReferenceObjectAfterMergeHash,
            num: 3,
            listStrOne: ['o1', 'o2', 'o3'],
            listStrApp: ['o11', 'o22', 'o33'],
            listNumOne: [1, 2, 3, 4, 5, 6],
            rule: {rstr: 'rule.rstr_value', rlistStrOne: ['rule.some_new_value_appeared']}
        });
    });

    it('Should test meta-data object of the non-nested created object', async () => {
        const {hash} = await getObjectByIdObj({
            $type$: 'OneTest$CRDT',
            id: 'id_value'
        });

        const {crdt, source} = await getCrdtMetaObject(hash, 'OneTest$CRDT');

        expect(source).to.be.equal('local');
        expect(crdt).to.have.property('id');
        expect(crdt).to.have.property('str');
        expect(crdt).to.have.property('num');
        expect(crdt).to.have.property('ref');

        expect(crdt).to.have.property('listStrOne');
        expect(crdt.listStrOne).to.have.property('addList');
        expect(crdt.listStrOne).to.have.property('removeList');

        expect(crdt).to.have.property('listStrApp');
        expect(crdt.listStrApp).to.have.property('addList');
        expect(crdt.listStrApp).to.have.property('removeList');

        expect(crdt).to.have.property('listNumOne');
        expect(crdt.listNumOne).to.have.property('addList');
        expect(crdt.listNumOne).to.have.property('removeList');

        expect(crdt.listStrOne.addList.length).to.not.equal(0);
        expect(crdt.listStrApp.addList.length).to.not.equal(0);
        expect(crdt.listNumOne.addList.length).to.not.equal(0);

        expect(crdt).to.have.property('rule');
        expect(crdt.rule).to.have.property('rstr');
        expect(crdt.rule).to.have.property('rlistStrOne');
        expect(crdt.rule.rlistStrOne).to.have.property('addList');
        expect(crdt.rule.rlistStrOne).to.have.property('removeList');
        expect(crdt.rule.rlistStrOne.addList.length).to.not.equal(0);
    });

    it('Should test the latest version of the nested created object', async () => {
        const {obj} = await getObjectByIdObj({
            $type$: 'OneTest$NESTED_CRDT',
            id: 'id_value'
        });
        expect(obj).to.deep.equal({
            $type$: 'OneTest$NESTED_CRDT',
            id: 'id_value',
            hashListStrOne: [
                hashesOf.OneTest$UnversionedReferenceListTest.root_V1,
                hashesOf.OneTest$UnversionedReferenceListTest.root,
                hashesOf.OneTest$UnversionedReferenceListTest.root_V2
            ],
            idHashListStrOne: [hashesOf.OneTest$VersionedReferenceListTest.versioned_root],
            rule: {
                rstr: 'rule.rstr_value',
                hashrlistStrOne: [
                    hashesOf.OneTest$UnversionedReferenceListTest.root_V1,
                    hashesOf.OneTest$UnversionedReferenceListTest.root,
                    hashesOf.OneTest$UnversionedReferenceListTest.root_V2
                ]
            }
        });
    });
});

//  ----------------------------------------- Test Helpers -----------------------------------------

/**
 * Creates test objects for the test
 * @param {WriteStorageApi} WriteStorage
 * @param {() => Promise<References$Test>} createReferenceObjects
 * @param {() => Promise<ListReferences$Test>} createReferenceListObjects
 * @param {() => Promise<IdReferences$Test>} createIdReferencesTestObjects
 * @returns {Promise<Array<VersionedObjectResult<OneTest$CRDT | OneTest$NESTED_CRDT>>>}
 */
async function createTestObjects(
    WriteStorage: WriteStorageApi,
    createReferenceObjects: () => Promise<GeneratedReferenceContainer>,
    createReferenceListObjects: () => Promise<GeneratedReferenceListContainer>,
    createIdReferencesTestObjects: () => Promise<GeneratedIdReferenceListContainer>
): Promise<Array<VersionedObjectResult<OneTest$CRDT | OneTest$NESTED_CRDT>>> {
    const {versioned_root} = await createIdReferencesTestObjects();
    const {ref1, ref3} = await createReferenceObjects();
    const {root, root_V1, root_V2} = await createReferenceListObjects();
    const testObjects: Array<VersionedObjectResult<OneTest$CRDT | OneTest$NESTED_CRDT>> = [];
    // The order in which they are saved it's not important, in the end, it should always be the
    // same result no matter the saving order

    // ----------------------------
    // those are non-nested array objects
    // ----------------------------
    testObjects.push(
        await WriteStorage.storeVersionedObjectCRDT({
            $type$: 'OneTest$CRDT',
            id: 'id_value',
            str: 'str_value',
            num: 1,
            ref: ref1,
            listStrOne: ['o1'],
            listStrApp: ['o11'],
            listNumOne: [1, 2, 3],
            rule: {
                rstr: 'rule.rstr_value',
                rlistStrOne: []
            }
        })
    );

    testObjects.push(
        await WriteStorage.storeVersionedObjectCRDT({
            $type$: 'OneTest$CRDT',
            id: 'id_value',
            str: 'str_value',
            num: 2,
            ref: ref1,
            listStrOne: ['o1', 'o2'],
            listStrApp: ['o11', 'o22'],
            listNumOne: [1, 2, 3],
            rule: {
                rstr: 'rule.rstr_value',
                rlistStrOne: []
            }
        })
    );

    testObjects.push(
        await WriteStorage.storeVersionedObjectCRDT({
            $type$: 'OneTest$CRDT',
            id: 'id_value',
            str: 'str_value',
            num: 3,
            ref: ref3,
            listStrOne: ['o3'],
            listStrApp: ['o33'],
            listNumOne: [4, 5, 6],
            rule: {
                rstr: 'rule.rstr_value',
                rlistStrOne: ['rule.some_new_value_appeared']
            }
        })
    );

    // ----------------------------
    // those are nested array objects
    // ----------------------------
    testObjects.push(
        await WriteStorage.storeVersionedObjectCRDT({
            $type$: 'OneTest$NESTED_CRDT',
            id: 'id_value',
            hashListStrOne: [root_V1],
            idHashListStrOne: [],
            rule: {
                rstr: 'rule.rstr_value',
                hashrlistStrOne: [root_V1]
            }
        })
    );

    testObjects.push(
        await WriteStorage.storeVersionedObjectCRDT({
            $type$: 'OneTest$NESTED_CRDT',
            id: 'id_value',
            hashListStrOne: [root_V2],
            idHashListStrOne: [],
            rule: {
                rstr: 'rule.rstr_value',
                hashrlistStrOne: [root_V2]
            }
        })
    );

    testObjects.push(
        await WriteStorage.storeVersionedObjectCRDT({
            $type$: 'OneTest$NESTED_CRDT',
            id: 'id_value',
            hashListStrOne: [root_V1, root_V2],
            idHashListStrOne: [],
            rule: {
                rstr: 'rule.rstr_value',
                hashrlistStrOne: [root_V1, root_V2]
            }
        })
    );

    testObjects.push(
        await WriteStorage.storeVersionedObjectCRDT({
            $type$: 'OneTest$NESTED_CRDT',
            id: 'id_value',
            hashListStrOne: [root],
            idHashListStrOne: [versioned_root],
            rule: {
                rstr: 'rule.rstr_value',
                hashrlistStrOne: [root]
            }
        })
    );

    return testObjects;
}

interface GeneratedReferenceListContainer {
    [key: string]: SHA256Hash<OneTest$UnversionedReferenceListTest>;
}

interface GeneratedReferenceContainer {
    [key: string]: SHA256Hash<OneTest$UnversionedReferenceTest>;
}

interface GeneratedIdReferenceListContainer {
    [key: string]: SHA256IdHash<OneTest$VersionedReferenceListTest>;
}

/**
 * Creates and populates the {@link idReferences$TestObjectsHashes} with idHashes
 * @returns {Promise<ObjIdHashesContainer>}
 */
async function generateObjectsWithIdReferences(): Promise<GeneratedIdReferenceListContainer> {
    // ----------------------------
    // Versioned Object Creation
    // ----------------------------
    const a1 = await createSingleObjectThroughPurePlan(
        {
            module: '@one/identity',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
        },
        {
            $type$: 'OneTest$VersionedReferenceListTest',
            identifier: 'a1',
            name: 'a1',
            reference: []
        }
    );
    hashesOf.OneTest$VersionedReferenceListTest.a1 = a1.idHash;

    const a2 = await createSingleObjectThroughPurePlan(
        {
            module: '@one/identity',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
        },
        {
            $type$: 'OneTest$VersionedReferenceListTest',
            identifier: 'a2',
            name: 'a2',
            reference: []
        }
    );
    hashesOf.OneTest$VersionedReferenceListTest.a2 = a2.idHash;

    const b1 = await createSingleObjectThroughPurePlan(
        {
            module: '@one/identity',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
        },
        {
            $type$: 'OneTest$VersionedReferenceListTest',
            identifier: 'b1',
            name: 'b1',
            reference: []
        }
    );
    hashesOf.OneTest$VersionedReferenceListTest.b1 = b1.idHash;

    const b2 = await createSingleObjectThroughPurePlan(
        {
            module: '@one/identity',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
        },
        {
            $type$: 'OneTest$VersionedReferenceListTest',
            identifier: 'b2',
            name: 'b2',
            reference: []
        }
    );
    hashesOf.OneTest$VersionedReferenceListTest.b2 = b2.idHash;

    const b3 = await createSingleObjectThroughPurePlan(
        {
            module: '@one/identity',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
        },
        {
            $type$: 'OneTest$VersionedReferenceListTest',
            identifier: 'b3',
            name: 'b3',
            reference: []
        }
    );
    hashesOf.OneTest$VersionedReferenceListTest.b3 = b3.idHash;

    const a = await createSingleObjectThroughPurePlan(
        {
            module: '@one/identity',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
        },
        {
            $type$: 'OneTest$VersionedReferenceListTest',
            identifier: 'a',
            name: 'a',
            reference: [a1.idHash, a2.idHash]
        }
    );
    hashesOf.OneTest$VersionedReferenceListTest.a = a.idHash;

    const b = await createSingleObjectThroughPurePlan(
        {
            module: '@one/identity',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
        },
        {
            $type$: 'OneTest$VersionedReferenceListTest',
            identifier: 'b',
            name: 'b',
            reference: [b1.idHash, b2.idHash]
        }
    );
    hashesOf.OneTest$VersionedReferenceListTest.b = b.idHash;

    const versioned_root = await createSingleObjectThroughPurePlan(
        {
            module: '@one/identity',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
        },
        {
            $type$: 'OneTest$VersionedReferenceListTest',
            identifier: 'root',
            name: 'root',
            reference: [a.idHash]
        }
    );
    hashesOf.OneTest$VersionedReferenceListTest.versioned_root = versioned_root.idHash;

    return {
        versioned_root: versioned_root.idHash,
        a: a.idHash,
        b: b.idHash,
        a1: a1.idHash,
        a2: a2.idHash,
        b1: b1.idHash,
        b2: b2.idHash,
        b3: b3.idHash
    };
}

/**
 * Creates and populates {@Link references$TestObjectsHashes} with hashes
 * @returns {Promise<GeneratedReferenceContainer>}
 */
async function generateObjectsWithReferences(): Promise<GeneratedReferenceContainer> {
    const ref4 = await storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceTest',
        arr: ['c1', 'd1'],
        str: 'some-other-string'
    });
    hashesOf.OneTest$UnversionedReferenceTest.ref4 = ref4.hash;

    const ref3 = await storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceTest',
        ref: ref4.hash,
        arr: ['c', 'd'],
        str: 'some-other-string'
    });
    hashesOf.OneTest$UnversionedReferenceTest.ref3 = ref3.hash;

    const ref2 = await storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceTest',
        arr: ['a1', 'b1'],
        str: 'some-string'
    });
    hashesOf.OneTest$UnversionedReferenceTest.ref2 = ref2.hash;

    const ref1 = await storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceTest',
        ref: ref2.hash,
        arr: ['a', 'b'],
        str: 'some-string'
    });
    hashesOf.OneTest$UnversionedReferenceTest.ref1 = ref1.hash;

    return {
        ref1: ref1.hash,
        ref2: ref2.hash,
        ref3: ref3.hash,
        ref4: ref4.hash
    };
}

/**
 * Creates and populates the {@Link listReferences$TestObjectsHashes} with hashes
 * @returns {Promise<ObjHashesContainer>}
 */
async function generateObjectsWithReferenceList(): Promise<GeneratedReferenceListContainer> {
    // ----------------------------
    // Unversioned Object Creation
    // ----------------------------
    const o111 = await storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceListTest',
        reference: []
    });
    hashesOf.OneTest$UnversionedReferenceListTest.o111 = o111.hash;

    const o112 = await storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceListTest',
        reference: []
    });
    hashesOf.OneTest$UnversionedReferenceListTest.o112 = o112.hash;

    const o113 = await storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceListTest',
        reference: []
    });
    hashesOf.OneTest$UnversionedReferenceListTest.o113 = o113.hash;

    const o11_V1 = await storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceListTest',
        reference: [o111.hash]
    });
    hashesOf.OneTest$UnversionedReferenceListTest.o11_V1 = o11_V1.hash;

    const o11_V2 = await storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceListTest',
        reference: [o112.hash, o113.hash]
    });
    hashesOf.OneTest$UnversionedReferenceListTest.o11_V2 = o11_V2.hash;

    const o11 = await storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceListTest',
        reference: [o111.hash, o112.hash, o113.hash]
    });
    hashesOf.OneTest$UnversionedReferenceListTest.o11 = o11.hash;

    const root = await storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceListTest',
        reference: [o11.hash]
    });
    hashesOf.OneTest$UnversionedReferenceListTest.root = root.hash;

    const root_V1 = await storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceListTest',
        reference: [o11_V1.hash]
    });
    hashesOf.OneTest$UnversionedReferenceListTest.root_V1 = root_V1.hash;

    const root_V2 = await storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceListTest',
        reference: [o11_V2.hash]
    });
    hashesOf.OneTest$UnversionedReferenceListTest.root_V2 = root_V2.hash;
    return {
        o111: o111.hash,
        o112: o112.hash,
        o113: o113.hash,
        o11_V1: o11_V1.hash,
        o11_V2: o11_V2.hash,
        o11: o11.hash,
        root: root.hash,
        root_V1: root_V1.hash,
        root_V2: root_V2.hash
    };
}
