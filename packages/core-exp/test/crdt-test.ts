import {start} from '../lib/logger';
import {VERSION_UPDATES, getObjectByIdObj, createManyObjectsThroughPurePlan} from '../lib/storage';
import type {VersionedObjectResult, WriteStorageApi} from '../lib/storage';
import {createCryptoHash} from '../lib/system/crypto-helpers';
import {getCrdtMetaObject} from '../lib/crdt';
import type {SHA256Hash, SHA256IdHash} from '../lib/util/type-checks';

import * as StorageTestInit from './_helpers';
import {expect} from 'chai';
import type {OneTest$CRDT, OneTest$NESTED_CRDT} from './_register-types';

// Load the logger module - it will listen on the MessageBus and log certain events
start({types: ['error']});

interface ObjHashesContainer {
    [key: string]: undefined | SHA256Hash;
}
interface ObjIdHashesContainer {
    [key: string]: undefined | SHA256IdHash;
}

const UnversionedObjectHashesContainer: ObjHashesContainer = {
    o111: undefined,
    o112: undefined,
    o113: undefined,
    o11_V1: undefined,
    o11_V2: undefined,
    o11: undefined,
    root: undefined,
    root_V1: undefined,
    root_V2: undefined
};

const VersionedObjectIdHashesContainer: ObjIdHashesContainer = {
    versioned_root: undefined,
    a: undefined,
    b: undefined,
    a1: undefined,
    a2: undefined,
    b1: undefined,
    b2: undefined,
    b3: undefined
};

/**
 * Creates test objects for the test
 * @param {WriteStorageApi} WriteStorage
 * @param {ObjHashesContainer} unversionedObjectHashesContainer
 * @param {ObjIdHashesContainer} versionedObjIdHashesContainer
 * @returns {Promise<Array<VersionedObjectResult<OneTest$CRDT>>>}
 */
async function createTestObjects(
    WriteStorage: WriteStorageApi,
    unversionedObjectHashesContainer: ObjHashesContainer,
    versionedObjIdHashesContainer: ObjIdHashesContainer
): Promise<Array<VersionedObjectResult<OneTest$CRDT | OneTest$NESTED_CRDT>>> {
    // prepare the nested references - a tree structures that looks like this for the
    // Unversioned References
    //
    //                   root                       root_V1     root_V2
    //                   o11                        o11_V1      o11_V2
    //          o111     o112     o113              o111        o112 o113
    // Versioned References
    //
    //                   root
    //                a        b
    //              a1 a2     b1 b2 b3

    // ----------------------------
    // Unversioned Object Creation
    // ----------------------------
    const o111 = await WriteStorage.storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceListTest',
        reference: []
    });
    unversionedObjectHashesContainer.o111 = o111.hash;

    const o112 = await WriteStorage.storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceListTest',
        reference: []
    });
    unversionedObjectHashesContainer.o112 = o112.hash;

    const o113 = await WriteStorage.storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceListTest',
        reference: []
    });
    unversionedObjectHashesContainer.o113 = o113.hash;

    const o11_V1 = await WriteStorage.storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceListTest',
        reference: [o111.hash]
    });
    unversionedObjectHashesContainer.o11_V1 = o11_V1.hash;

    const o11_V2 = await WriteStorage.storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceListTest',
        reference: [o112.hash, o113.hash]
    });
    unversionedObjectHashesContainer.o11_V2 = o11_V2.hash;

    const o11 = await WriteStorage.storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceListTest',
        reference: [o111.hash, o112.hash, o113.hash]
    });
    unversionedObjectHashesContainer.o11 = o11.hash;

    const root = await WriteStorage.storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceListTest',
        reference: [o11.hash]
    });
    unversionedObjectHashesContainer.root = root.hash;

    const root_V1 = await WriteStorage.storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceListTest',
        reference: [o11_V1.hash]
    });
    unversionedObjectHashesContainer.root_V1 = root_V1.hash;

    const root_V2 = await WriteStorage.storeUnversionedObject({
        $type$: 'OneTest$UnversionedReferenceListTest',
        reference: [o11_V2.hash]
    });
    unversionedObjectHashesContainer.root_V2 = root_V2.hash;

    // ----------------------------
    // Versioned Object Creation
    // ----------------------------

    const a1 = await WriteStorage.storeVersionedObject({
        $type$: 'OneTest$VersionedReferenceListTest',
        identifier: 'a1',
        name: 'a1',
        reference: []
    });
    versionedObjIdHashesContainer.a1 = a1.idHash;

    const a2 = await WriteStorage.storeVersionedObject({
        $type$: 'OneTest$VersionedReferenceListTest',
        identifier: 'a2',
        name: 'a2',
        reference: []
    });
    versionedObjIdHashesContainer.a2 = a2.idHash;

    const b1 = await WriteStorage.storeVersionedObject({
        $type$: 'OneTest$VersionedReferenceListTest',
        identifier: 'b1',
        name: 'b1',
        reference: []
    });
    versionedObjIdHashesContainer.b1 = b1.idHash;

    const b2 = await WriteStorage.storeVersionedObject({
        $type$: 'OneTest$VersionedReferenceListTest',
        identifier: 'b2',
        name: 'b2',
        reference: []
    });
    versionedObjIdHashesContainer.b2 = b2.idHash;

    const b3 = await WriteStorage.storeVersionedObject({
        $type$: 'OneTest$VersionedReferenceListTest',
        identifier: 'b3',
        name: 'b3',
        reference: []
    });
    versionedObjIdHashesContainer.b3 = b3.idHash;

    const a = await WriteStorage.storeVersionedObject({
        $type$: 'OneTest$VersionedReferenceListTest',
        identifier: 'a',
        name: 'a',
        reference: [a1.idHash, a2.idHash]
    });
    versionedObjIdHashesContainer.a = a.idHash;

    const b = await WriteStorage.storeVersionedObject({
        $type$: 'OneTest$VersionedReferenceListTest',
        identifier: 'b',
        name: 'b',
        reference: [b1.idHash, b2.idHash]
    });
    versionedObjIdHashesContainer.b = b.idHash;

    const versioned_root = await WriteStorage.storeVersionedObject({
        $type$: 'OneTest$VersionedReferenceListTest',
        identifier: 'root',
        name: 'root',
        reference: [a.idHash]
    });
    versionedObjIdHashesContainer.versioned_root = versioned_root.idHash;

    // The order in which they are saved it's not important, in the end, it should always be the
    // same result no matter the saving order
    const createdObjects: Array<VersionedObjectResult<OneTest$CRDT | OneTest$NESTED_CRDT>> =
        await Promise.all([
            // ----------------------------
            // those are non-nested objects
            // ----------------------------
            WriteStorage.storeVersionedObjectCRDT({
                $type$: 'OneTest$CRDT',
                id: 'id_value',
                str: 'str_value',
                num: 1,
                listStrOne: ['o1'],
                listStrApp: ['o11'],
                listNumOne: [1, 2, 3],
                rule: {
                    rstr: 'rule.rstr_value',
                    rlistStrOne: []
                }
            }),
            WriteStorage.storeVersionedObjectCRDT({
                $type$: 'OneTest$CRDT',
                id: 'id_value',
                str: 'str_value',
                num: 2,
                listStrOne: ['o1', 'o2'],
                listStrApp: ['o11', 'o22'],
                listNumOne: [1, 2, 3],
                rule: {
                    rstr: 'rule.rstr_value',
                    rlistStrOne: []
                }
            }),
            WriteStorage.storeVersionedObjectCRDT({
                $type$: 'OneTest$CRDT',
                id: 'id_value',
                str: 'str_value',
                num: 3,
                listStrOne: ['o3'],
                listStrApp: ['o33'],
                listNumOne: [4, 5, 6],
                rule: {
                    rstr: 'rule.rstr_value',
                    rlistStrOne: ['rule.some_new_value_appeared']
                }
            }),
            // ----------------------------
            // those are nested objects
            // ----------------------------
            WriteStorage.storeVersionedObjectCRDT({
                $type$: 'OneTest$NESTED_CRDT',
                id: 'id_value',
                hashListStrOne: [root_V1.hash],
                idHashListStrOne: [],
                rule: {
                    rstr: 'rule.rstr_value',
                    hashrlistStrOne: [root_V1.hash]
                }
            }),
            WriteStorage.storeVersionedObjectCRDT({
                $type$: 'OneTest$NESTED_CRDT',
                id: 'id_value',
                hashListStrOne: [root_V2.hash],
                idHashListStrOne: [],
                rule: {
                    rstr: 'rule.rstr_value',
                    hashrlistStrOne: [root_V2.hash]
                }
            }),
            WriteStorage.storeVersionedObjectCRDT({
                $type$: 'OneTest$NESTED_CRDT',
                id: 'id_value',
                hashListStrOne: [root_V1.hash, root_V2.hash],
                idHashListStrOne: [],
                rule: {
                    rstr: 'rule.rstr_value',
                    hashrlistStrOne: [root_V1.hash, root_V2.hash]
                }
            }),
            WriteStorage.storeVersionedObjectCRDT({
                $type$: 'OneTest$NESTED_CRDT',
                id: 'id_value',
                hashListStrOne: [root.hash],
                idHashListStrOne: [versioned_root.idHash],
                rule: {
                    rstr: 'rule.rstr_value',
                    hashrlistStrOne: [root.hash]
                }
            })
        ]);

    // Explanation:
    // The id references tree was created like this in the NESTED_CRDT object
    // root -> a -> [a1,a2]
    //
    // Later, it's edited like this
    // root -> b -> [b1,b2,b3]
    //
    // The final result should look like this
    // root -> [a,b] -> [[a1,a2], [b1,b2,b3]]

    const updatedB3 = await WriteStorage.storeVersionedObject({
        $type$: 'OneTest$VersionedReferenceListTest',
        identifier: 'b3',
        name: 'b3_UPDATED',
        reference: []
    });

    const updatedB = await WriteStorage.storeVersionedObject({
        $type$: 'OneTest$VersionedReferenceListTest',
        identifier: 'root',
        name: 'root',
        reference: [b1.idHash, b2.idHash, updatedB3.idHash]
    });

    const updatedVersionedRoot = await WriteStorage.storeVersionedObject({
        $type$: 'OneTest$VersionedReferenceListTest',
        identifier: 'root',
        name: 'root',
        reference: [updatedB.idHash]
    });
    versionedObjIdHashesContainer.versioned_root = updatedVersionedRoot.idHash;

    await WriteStorage.storeVersionedObjectCRDT({
        $type$: 'OneTest$NESTED_CRDT',
        id: 'id_value',
        hashListStrOne: [root.hash],
        idHashListStrOne: [updatedVersionedRoot.idHash],
        rule: {
            rstr: 'rule.rstr_value',
            hashrlistStrOne: [root.hash]
        }
    });

    return createdObjects;
}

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
                UnversionedObjectHashesContainer,
                VersionedObjectIdHashesContainer
            );
        expect(planResults.length).to.equal(7); /**/
    });

    it('Should test the latest version of the non-nested created object', async () => {
        const {obj} = await getObjectByIdObj({
            $type$: 'OneTest$CRDT',
            id: 'id_value'
        });

        expect(obj).to.deep.equal({
            $type$: 'OneTest$CRDT',
            id: 'id_value',
            str: 'str_value',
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
                UnversionedObjectHashesContainer.root_V1,
                UnversionedObjectHashesContainer.root,
                UnversionedObjectHashesContainer.root_V2
            ],
            idHashListStrOne: [VersionedObjectIdHashesContainer.versioned_root],
            rule: {
                rstr: 'rule.rstr_value',
                hashrlistStrOne: [
                    UnversionedObjectHashesContainer.root_V1,
                    UnversionedObjectHashesContainer.root,
                    UnversionedObjectHashesContainer.root_V2
                ]
            }
        });
    });
});
