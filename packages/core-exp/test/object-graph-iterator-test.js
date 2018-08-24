// @flow
'use strict';

/*::
import type {IteratorCbParam} from '../lib/object-graph-iterator.js.flow';
import type {Null} from '../lib/type-checks.js.flow';
 */

const chai = require('chai');
const expect = chai.expect;

const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const ObjectHelpers = require('../lib/object-helpers.js');
const Storage = require('../lib/storage.js');
const ObjectGraphIterator = require('../lib/object-graph-iterator.js');

const clone = require('../lib/clone-object.js').clone;

const StorageTestInit = require('./_storage-helpers.js');

/**
 * INCOMPLETE PICTURE: The actual graph below has several cross-links, it is NOT A TREE.
 *
 *                             root
 *      o1                 o2                              o3
 *  o11  o12      o21  o22  o23  o24                       o31 (ID-link => o2111)
 * o111          o211                          o311 (2 versions)       o312
 *               o2111                 o3111  o3112  [semiOrphan]
 *               o21111 (ID-link => o1)
 *
     PARENT => CHILD
     o111: LEAF
     o11: o111, o1 (ID)
     o12: LEAF
     o1: o11, o12

     o21111: o1 (ID)
     o2111: o21111, o2111 (ID)
     o211: o2111
     o21: o211
     o22: LEAF
     o23: o21111 (ID)
     o24: o1, o1 (ID)
     o2: o21, o22, o23, o24

     o3111: LEAF
     o3112: LEAF
     o311[0]: semiOrphan, o3111, o3112
     o311[1]: o3111, o3112
     o312: LEAF
     o31: o312, o2111 (ID), o311 (ID)
     o3: o31

     semiOrphan: LEAF

     root: o1, o2, o3



    CHILD <= PARENT
     o111: o11
        o11: o1
        o12: o1
        o1: o21111 (by ID), o24, root, o24 (by ID)

        o21111: o2111, o23 (by ID)
        o2111: o211, o2111 (by ID), o31 (by ID)
        o211: o21
        o21: o2
        o22: o2
        o23: o2
        o24: o2
        o2: root

        o3111: o311[0], o311[1]
        o3112: o311[0], o311[1]
        o311[0]: o31 (by ID)
        o311[1]: o31 (by ID)
        o312: o31
        o31: o3
        o3: root

        semiOrphan: o311[0]

        root: -
*/
const createTestObjects = async function (WriteStorage) {
    const writes = [];

    // TEMPLATE
    const o = {
        type: 'OneTest$VersionedReferenceTest',
        name: '',
        versionedRef: [],
        unversionedRef: [],
        idRef: []
    };

    // Start with the leaf nodes - we need their hashes to construct the parent

    // o1

    const o111/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o111.name = 'o111';
    writes.push(WriteStorage.storeVersionedObject(o111));

    const o11/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o11.name = 'o11';
    o11.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o111),
            id: await ObjectHelpers.calculateIdHashOfObj(o111)
        }
    ];
    o11.idRef = [
        // LOOP
        {
            type: 'ReferenceToId',
            // o1 is not yet defined, let's do it manually - we just need the ID hash
            id: await ObjectHelpers.calculateIdHashOfObj({
                type: 'OneTest$VersionedReferenceTest',
                name: 'o1'
            })
        }
    ];
    writes.push(WriteStorage.storeVersionedObject(o11));

    const o12/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o12.name = 'o12';
    writes.push(WriteStorage.storeVersionedObject(o12));

    const o1/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o1.name = 'o1';
    o1.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o11),
            id: await ObjectHelpers.calculateIdHashOfObj(o11)
        },
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o12),
            id: await ObjectHelpers.calculateIdHashOfObj(o12)
        }
    ];
    writes.push(WriteStorage.storeVersionedObject(o1));


    // o2

    const o21111/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o21111.name = 'o21111';
    o21111.idRef = [
        {
            type: 'ReferenceToId',
            id: await ObjectHelpers.calculateIdHashOfObj(o1)
        }
    ];
    writes.push(WriteStorage.storeVersionedObject(o21111));

    const o2111/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o2111.name = 'o2111';
    o2111.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o21111),
            id: await ObjectHelpers.calculateIdHashOfObj(o21111)
        }
    ];
    o2111.idRef = [
        // ID hash LOOP (to self)
        {
            type: 'ReferenceToId',
            id: await ObjectHelpers.calculateIdHashOfObj(o2111)
        }
    ];
    writes.push(WriteStorage.storeVersionedObject(o2111));

    const o211/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o211.name = 'o211';
    o211.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o2111),
            id: await ObjectHelpers.calculateIdHashOfObj(o2111)
        }
    ];
    writes.push(WriteStorage.storeVersionedObject(o211));

    const o21/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o21.name = 'o21';
    o21.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o211),
            id: await ObjectHelpers.calculateIdHashOfObj(o211)
        }
    ];
    writes.push(WriteStorage.storeVersionedObject(o21));

    const o22/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o22.name = 'o22';
    writes.push(WriteStorage.storeVersionedObject(o22));

    const o23/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o23.name = 'o23';
    o23.idRef = [
        {
            type: 'ReferenceToId',
            id: await ObjectHelpers.calculateIdHashOfObj(o21111)
        }
    ];
    writes.push(WriteStorage.storeVersionedObject(o23));

    const o24/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o24.name = 'o24';
    o24.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o1),
            id: await ObjectHelpers.calculateIdHashOfObj(o1)
        }
    ];
    o24.idRef = [
        {
            type: 'ReferenceToId',
            id: await ObjectHelpers.calculateIdHashOfObj(o1)
        }
    ];
    writes.push(WriteStorage.storeVersionedObject(o24));

    const o2/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o2.name = 'o2';
    o2.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o21),
            id: await ObjectHelpers.calculateIdHashOfObj(o21)
        },
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o22),
            id: await ObjectHelpers.calculateIdHashOfObj(o22)
        },
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o23),
            id: await ObjectHelpers.calculateIdHashOfObj(o23)
        },
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o24),
            id: await ObjectHelpers.calculateIdHashOfObj(o24)
        }
    ];
    writes.push(WriteStorage.storeVersionedObject(o2));


    // o3

    const o3111/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o3111.name = 'o3111';
    writes.push(WriteStorage.storeVersionedObject(o3111));

    const o3112/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o3112.name = 'o3112';
    writes.push(WriteStorage.storeVersionedObject(o3112));


    // EXTRA: This will be connected to the graph only by an old version of node o311
    const semiOrphan/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    semiOrphan.name = 'semiOrphan';
    writes.push(WriteStorage.storeVersionedObject(semiOrphan));

    const o311v1/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o311v1.name = 'o311';
    // VERSION #1
    o311v1.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(semiOrphan),
            id: await ObjectHelpers.calculateIdHashOfObj(semiOrphan)
        },
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o3111),
            id: await ObjectHelpers.calculateIdHashOfObj(o3111)
        },
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o3112),
            id: await ObjectHelpers.calculateIdHashOfObj(o3112)
        }
    ];
    writes.push(WriteStorage.storeVersionedObject(o311v1));

    // VERSION #2
    const o311v2/*: OneTest$VersionedReferenceTestObj*/ = clone(o311v1);
    o311v2.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o3111),
            id: await ObjectHelpers.calculateIdHashOfObj(o3111)
        },
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o3112),
            id: await ObjectHelpers.calculateIdHashOfObj(o3112)
        }
    ];
    writes.push(WriteStorage.storeVersionedObject(o311v2));

    const o312/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o312.name = 'o312';
    writes.push(WriteStorage.storeVersionedObject(o312));

    const o31/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o31.name = 'o31';
    o31.versionedRef = [
        {
            type: 'ReferenceToId',
            id: await ObjectHelpers.calculateIdHashOfObj(o2111)
        },
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o312),
            id: await ObjectHelpers.calculateIdHashOfObj(o312)
        }
    ];
    o31.idRef = [
        {
            type: 'ReferenceToId',
            id: await ObjectHelpers.calculateIdHashOfObj(o311v1)
        }
    ];
    writes.push(WriteStorage.storeVersionedObject(o31));

    const o3/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o3.name = 'o3';
    o3.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o31),
            id: await ObjectHelpers.calculateIdHashOfObj(o31)
        }
    ];
    writes.push(WriteStorage.storeVersionedObject(o3));


    // ROOT

    const root/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    root.name = 'root';
    root.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o1),
            id: await ObjectHelpers.calculateIdHashOfObj(o1)
        },
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o2),
            id: await ObjectHelpers.calculateIdHashOfObj(o2)
        },
        {
            type: 'Reference',
            hash: await ObjectHelpers.calculateHashOfObj(o3),
            id: await ObjectHelpers.calculateIdHashOfObj(o3)
        }
    ];
    writes.push(WriteStorage.storeVersionedObject(root));

    return Promise.all(writes);
};


describe('Object graph iterator test', () => {
    const testObjsByName/*: Map<string, Array<{hash:SHA256Hash, idHash?:SHA256Hash}>>*/ = new Map();
    const testObjsByHash/*: Map<SHA256Hash, string>*/ = new Map();

    const getHash = (name/*: string*/, idx/*?: number*/ = 0)/*: Null<SHA256Hash>*/ => {
        const objects = testObjsByName.get(name);
        return Array.isArray(objects) ? objects[idx].hash : null;
    };
    const getName = (hash/*: SHA256Hash*/)/*: ?string*/ => testObjsByHash.get(hash);

    // eslint-disable-next-line no-console
    before(() => StorageTestInit.init());

    it('Should create test object graph', async () => {
        const moduleCode = '"use strict;"\n' +
            'const clone = require(\'lib/clone-object.js\').clone;\n' +
            'const ObjectHelpers = require(\'lib/object-helpers.js\');\n' +
            'module.exports.createObjects = ' +
            await createTestObjects.toString();

        const result = await StorageTestInit.createCodeModule(
            'CreateTestObjects', moduleCode
        );
        expect(result.obj.type).to.equal('Module');
        expect(result.obj.name).to.equal('@module/CreateTestObjects');
        expect(result.obj.requires).to.deep.equal(['lib/clone-object.js', 'lib/object-helpers.js']);
        expect(result.obj.code).to.equal(
            await CryptoHelpers.createCryptoHash(moduleCode)
        );

        const planResults = await Storage.createManyObjectsThroughPlan(
            {
                module: '@module/CreateTestObjects',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
            }
        );

        expect(planResults.length).to.equal(21);

        planResults.forEach(result => {
            const newItem = {
                hash: result.objHash,
                idHash: result.idHash
            };

            const previousByNameEntry = testObjsByName.get(result.obj.name);

            if (Array.isArray(previousByNameEntry)) {
                previousByNameEntry.push(newItem);
            } else {
                testObjsByName.set(result.obj.name, [newItem]);
            }

            testObjsByHash.set(result.objHash, result.obj.name);
        });
    });

    it('Should ignore duplicates and use only latest versions of versioned objects', async () => {
        const rootIdHash/*: SHA256Hash*/ = await ObjectHelpers.calculateIdHashOfObj({
            type: 'OneTest$VersionedReferenceTest',
            name: 'root'
        });
        const rootHash/*: SHA256Hash*/ = await Storage.getHashByIdHash(rootIdHash);

        const seqBottomUp/*: Array<[string, SHA256Hash, Array<SHA256Hash>]> */ = [];

        const status1 = await ObjectGraphIterator.iterate(
            {hash: rootHash, idHash: rootIdHash},
            ({hash, idHash, obj, hashesForIdReferences}/*: IteratorCbParam */) => {
                seqBottomUp.push([(obj/*: Object */).name, hash, hashesForIdReferences]);
            },
            {
                topDown: false,
                idObjectsLatestOnly: false
            }
        );

        expect(status1).to.be.true;

        const seqTopDown/*: Array<[string, SHA256Hash, Array<SHA256Hash>]> */ = [];

        const status2 = await ObjectGraphIterator.iterate(
            {hash: rootHash, idHash: rootIdHash},
            ({hash, idHash, obj, hashesForIdReferences}/*: IteratorCbParam */) => {
                seqTopDown.push([(obj/*: Object */).name, hash, hashesForIdReferences]);
            },
            {
                topDown: true,
                idObjectsLatestOnly: false
            }
        );

        expect(status2).to.be.true;

        expect(seqBottomUp.length).to.equal(21);

        // Parent: First object referencing it, see createTestObjects()
        expect(seqBottomUp).to.deep.equal([
            ['o312', getHash('o31'), false],
            ['o111', getHash('o11'), false],
            ['o11', getHash('o1'), false],
            ['o12', getHash('o1'), false],
            ['o1', getHash('o21111'), true],
            ['o21111', getHash('o2111'), false],
            ['o2111', getHash('o31'), true],
            ['o3111', getHash('o311'), false],
            ['semiOrphan', getHash('o311'), false],  // from v1 of o311
            ['o3112', getHash('o311'), false],
            ['o311', getHash('o31'), true],  // v1
            ['o311', getHash('o31'), true],  // v2
            ['o31', getHash('o3'), false],
            ['o3', getHash('root'), false],
            ['o23', getHash('o2'), false],
            ['o22', getHash('o2'), false],
            ['o24', getHash('o2'), false],
            ['o211', getHash('o21'), false],
            ['o21', getHash('o2'), false],
            ['o2', getHash('root'), false],
            ['root', undefined, false]
        ]);

        expect(seqTopDown.length).to.equal(21);
        expect(seqTopDown).to.deep.equal([
            ['root', undefined, false],
            ['o3', getHash('root'), false],
            ['o31', getHash('o3'), false],
            ['o312', getHash('o31'), false],
            ['o2111', getHash('o31'), true],
            ['o21111', getHash('o2111'), false],
            ['o1', getHash('o21111'), true],
            ['o11', getHash('o1'), false],
            ['o111', getHash('o11'), false],
            ['o12', getHash('o1'), false],
            ['o311', getHash('o31'), true],  // v1
            ['o3111', getHash('o311'), false],
            ['semiOrphan', getHash('o311'), false],  // from v1 of o311
            ['o3112', getHash('o311'), false],
            ['o311', getHash('o31'), true],  // v2
            ['o2', getHash('root'), false],
            ['o23', getHash('o2'), false],
            ['o22', getHash('o2'), false],
            ['o24', getHash('o2'), false],
            ['o21', getHash('o2'), false],
            ['o211', getHash('o21'), false]
        ]);
    });

    it.skip('Should ignore duplicates and use all versions of versioned objects', async () => {
        const idObj = {
            type: 'OneTest$VersionedReferenceTest',
            name: 'root'
        };
        // $FlowFixMe
        const rootIdHash/*: SHA256Hash*/ = await ObjectHelpers.calculateIdHashOfObj(idObj);
        const rootHash/*: SHA256Hash*/ = await Storage.getHashByIdHash(rootIdHash);

        const seqBottomUp = [];

        const status1 = await ObjectGraphIterator.iterate(
            {hash: rootHash, idHash: rootIdHash},
            ({hash, idHash, obj, links}/*: Object*/) => {
                seqBottomUp.push(obj.name);
            },
            {
                topDown: false,
                idObjectsLatestOnly: true
            }
        );

        expect(status1).to.be.true;

        const seqTopDown = [];

        const status2 = await ObjectGraphIterator.iterate(
            {hash: rootHash, idHash: rootIdHash},
            ({hash, idHash, obj, links}/*: Object*/) => {
                seqTopDown.push(obj.name);
            },
            {
                topDown: true,
                idObjectsLatestOnly: true
            }
        );

        expect(status2).to.be.true;

        // Missing from the 21 total: "semiOrphan" and the old version of "0311"

        expect(seqBottomUp.length).to.equal(19);
        expect(seqBottomUp).to.deep.equal([
            'o312',
            'o111',
            'o11',
            'o12',
            'o1',
            'o21111',
            'o2111',
            'o3111',
            'o3112',
            'o311',  // v2
            'o31',
            'o3',
            'o23',
            'o22',
            'o24',
            'o211',
            'o21',
            'o2',
            'root'
        ]);

        expect(seqTopDown.length).to.equal(19);
        expect(seqTopDown).to.deep.equal([
            'root',
            'o3',
            'o31',
            'o312',
            'o2111',
            'o21111',
            'o1',
            'o11',
            'o111',
            'o12',
            'o311',
            'o3111',
            'o3112',
            'o2',
            'o23',
            'o22',
            'o24',
            'o21',
            'o211'
        ]);
    });

    it.skip('Should ignore duplicates and use only latest versions of versioned objects', async () => {
        const idObj = {
            type: 'OneTest$VersionedReferenceTest',
            name: 'root'
        };
        // $FlowFixMe
        const rootIdHash/*: SHA256Hash*/ = await ObjectHelpers.calculateIdHashOfObj(idObj);
        const rootHash/*: SHA256Hash*/ = await Storage.getHashByIdHash(rootIdHash);

        const seqBottomUp = [];

        const status1 = await ObjectGraphIterator.iterate(
            {hash: rootHash, idHash: rootIdHash},
            ({hash, idHash, obj, links}/*: Object*/) => {
                seqBottomUp.push(obj.name);
            },
            {
                topDown: false,
                idObjectsLatestOnly: false
            }
        );

        expect(status1).to.be.true;

        const seqTopDown = [];

        const status2 = await ObjectGraphIterator.iterate(
            {hash: rootHash, idHash: rootIdHash},
            ({hash, idHash, obj, links}/*: Object*/) => {
                seqTopDown.push(obj.name);
            },
            {
                topDown: true,
                idObjectsLatestOnly: false
            }
        );

        expect(status2).to.be.true;

        expect(seqBottomUp.length).to.equal(21);
        expect(seqBottomUp).to.deep.equal([
            'o312',
            'o111',
            'o11',
            'o12',
            'o1',
            'o21111',
            'o2111',
            'o3111',
            'semiOrphan',
            'o3112',
            'o311',  // v1
            'o311',  // v2
            'o31',
            'o3',
            'o23',
            'o22',
            'o24',
            'o211',
            'o21',
            'o2',
            'root'
        ]);

        expect(seqTopDown.length).to.equal(21);
        expect(seqTopDown).to.deep.equal([
            'root',
            'o3',
            'o31',
            'o312',
            'o2111',
            'o21111',
            'o1',
            'o11',
            'o111',
            'o12',
            'o311',  // v1
            'o3111',
            'semiOrphan',
            'o3112',
            'o311',  // v2
            'o2',
            'o23',
            'o22',
            'o24',
            'o21',
            'o211'
        ]);
    });

    it.skip('Should stop iteration with rejection when the callback function throws', async () => {
        class CustomError extends Error {
            constructor (msg/*: string*/) {
                super(msg);
                this.name = 'CustomError';
            }
        }

        const idObj = {
            type: 'OneTest$VersionedReferenceTest',
            name: 'root'
        };
        // $FlowFixMe
        const rootIdHash/*: SHA256Hash*/ = await ObjectHelpers.calculateIdHashOfObj(idObj);
        const rootHash/*: SHA256Hash*/ = await Storage.getHashByIdHash(rootIdHash);

        const seqBottomUp = [];
        let status;

        try {
            let count = 0;
            status = await ObjectGraphIterator.iterate(
                {hash: rootHash, idHash: rootIdHash},
                ({hash, idHash, obj, links}/*: Object*/) => {
                    if (count >= 10) {
                        throw new CustomError('Stop after 10 iterations');
                    }

                    seqBottomUp.push(obj.name);
                    count += 1;
                },
                {
                    topDown: false,
                    idObjectsLatestOnly: true
                }
            );
        } catch (err) {
            expect(err).to.be.an.instanceof(CustomError);
            expect(err.name).to.equal('CustomError');
            expect(err.message).to.equal('Stop after 10 iterations');
        }

        expect(status).to.be.undefined;

        expect(seqBottomUp.length).to.equal(10);
        expect(seqBottomUp).to.deep.equal([
            'o312',
            'o111',
            'o11',
            'o12',
            'o1',
            'o21111',
            'o2111',
            'o3111',
            'o3112',
            'o311'
        ]);
    });

    it.skip(
        'Should stop iteration without rejection using special Error class in callback',
        async () => {
            const idObj = {
                type: 'OneTest$VersionedReferenceTest',
                name: 'root'
            };
            // $FlowFixMe
            const rootIdHash/*: SHA256Hash*/ = await ObjectHelpers.calculateIdHashOfObj(idObj);
            const rootHash/*: SHA256Hash*/ = await Storage.getHashByIdHash(rootIdHash);

            const seqBottomUp = [];
            let status;

            try {
                let count = 0;
                status = await ObjectGraphIterator.iterate(
                    {hash: rootHash, idHash: rootIdHash},
                    ({hash, idHash, obj, links}/*: Object*/) => {
                        if (count >= 10) {
                            throw new ObjectGraphIterator.StopIterator();
                        }

                        seqBottomUp.push(obj.name);
                        count += 1;
                    },
                    {
                        topDown: false,
                        idObjectsLatestOnly: true
                    }
                );
            } catch (err) {
                expect(true).to.equal(false);
            }

            expect(status).to.be.false;

            expect(seqBottomUp.length).to.equal(10);
            expect(seqBottomUp).to.deep.equal([
                'o312',
                'o111',
                'o11',
                'o12',
                'o1',
                'o21111',
                'o2111',
                'o3111',
                'o3112',
                'o311'
            ]);
        }
    );

    after(() => StorageTestInit.deleteTestDB());
});
