// @flow
'use strict';

/* eslint-disable no-console, no-await-in-loop, arrow-parens */

/*::
import type {IteratorCbParam} from '../lib/object-graph-iterator.js.flow';
import type {Null} from '../lib/type-checks.js.flow';
 */

const chai = require('chai');
const expect = chai.expect;

const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const ObjectUtils = require('../lib/util/object.js');
const Storage = require('../lib/storage.js');
const ObjectGraphIterator = require('../lib/object-graph-iterator.js');

const clone = require('../lib/util/clone-object.js').clone;

const StorageTestInit = require('./_storage-helpers.js');

/**
 * INCOMPLETE PICTURE: The actual graph below has several cross-links, it is NOT A TREE.
 *
 *                                    root
 *     o1                   o2                             o3
 *  o11  o12       o21  o22  o23  o24                     o31
 * o111           o211                          o311 (2 versions)         o312
 *                o2111                 o3111  o3112  [o3113-semiOrphan]
 *                o21111
 *
 * PARENT => CHILD
 * ===============
 *
 *   root => o1, o2, o3
 *
 *   o1 => o11, o12
 *   o12 => LEAF
 *   o11 => o111, o1 (ID)
 *   o111 => -
 *
 *   o2 => o21, o22, o23, o24
 *   o21 => o211
 *   o22 => -
 *   o23 => o21111 (ID)
 *   o24 => o1, o1 (ID)
 *   o211 => o2111
 *   o2111 => o21111, o2111 (ID)
 *   o21111 => o1 (ID)
 *
 *   o3 => o31
 *   o31 => o312, o2111 (ID), o311 (ID)
 *   o311[0] => o3113-semiOrphan, o3111, o3112
 *   o311[1] => o3111, o3112
 *   o312 => -
 *   o3111 => -
 *   o3112 => -
 *   o3113-semiOrphan => -
 *
 * CHILD <= PARENT
 * ===============
 *
 *   root => -
 *
 *   o1 => o21111 (by ID), o24, root, o24 (by ID)
 *   o11 => o1
 *   o12 => o1
 *   o111 => o11
 *
 *   o2 => root
 *   o21 => o2
 *   o22 => o2
 *   o23 => o2
 *   o24 => o2
 *   o211 => o21
 *   o21111 => o2111, o23 (by ID)
 *   o2111 => o211, o2111 (by ID), o31 (by ID)
 *
 *   o3 => root
 *   o31 => o3
 *   o311[0] => o31 (by ID)
 *   o311[1] => o31 (by ID)
 *   o312 => o31
 *   o3111 => o311[0], o311[1]
 *   o3112 => o311[0], o311[1]
 *   o3113-semiOrphan => o311[0]
 */
const createTestObjects = async function (WriteStorage) {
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

    const o11/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o11.name = 'o11';
    o11.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o111)
        }
    ];
    o11.idRef = [
        // LOOP
        {
            type: 'ReferenceToId',
            // o1 is not yet defined, let's do it manually - we just need the ID hash
            idHash: await ObjectUtils.calculateIdHashOfObj({
                type: 'OneTest$VersionedReferenceTest',
                name: 'o1'
            })
        }
    ];

    const o12/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o12.name = 'o12';

    const o1/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o1.name = 'o1';
    o1.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o11)
        },
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o12)
        }
    ];


    // o2

    const o21111/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o21111.name = 'o21111';
    o21111.idRef = [
        {
            type: 'ReferenceToId',
            idHash: await ObjectUtils.calculateIdHashOfObj(o1)
        }
    ];

    const o2111/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o2111.name = 'o2111';
    o2111.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o21111)
        }
    ];
    o2111.idRef = [
        // ID hash LOOP (to self)
        {
            type: 'ReferenceToId',
            idHash: await ObjectUtils.calculateIdHashOfObj(o2111)
        }
    ];

    const o211/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o211.name = 'o211';
    o211.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o2111)
        }
    ];

    const o21/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o21.name = 'o21';
    o21.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o211)
        }
    ];

    const o22/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o22.name = 'o22';

    const o23/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o23.name = 'o23';
    o23.idRef = [
        {
            type: 'ReferenceToId',
            idHash: await ObjectUtils.calculateIdHashOfObj(o21111)
        }
    ];

    const o24/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o24.name = 'o24';
    o24.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o1)
        }
    ];
    o24.idRef = [
        {
            type: 'ReferenceToId',
            idHash: await ObjectUtils.calculateIdHashOfObj(o1)
        }
    ];

    const o2/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o2.name = 'o2';
    o2.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o21)
        },
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o22)
        },
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o23)
        },
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o24)
        }
    ];


    // o3

    const o3111/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o3111.name = 'o3111';

    const o3112/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o3112.name = 'o3112';


    // EXTRA: This will be connected to the graph only by an old version of node o311
    const o3113SemiOrphan/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o3113SemiOrphan.name = 'o3113-semiOrphan';

    const o311v1/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o311v1.name = 'o311';
    // VERSION #1
    o311v1.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o3113SemiOrphan)
        },
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o3111)
        },
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o3112)
        }
    ];

    // VERSION #2
    const o311v2/*: OneTest$VersionedReferenceTestObj*/ = clone(o311v1);
    o311v2.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o3111)
        },
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o3112)
        }
    ];

    const o312/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o312.name = 'o312';

    const o31/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o31.name = 'o31';
    o31.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o312)
        }
    ];
    o31.idRef = [
        {
            type: 'ReferenceToId',
            idHash: await ObjectUtils.calculateIdHashOfObj(o2111)
        },
        {
            type: 'ReferenceToId',
            idHash: await ObjectUtils.calculateIdHashOfObj(o311v1)
        }
    ];

    const o3/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    o3.name = 'o3';
    o3.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o31)
        }
    ];


    // ROOT

    const root/*: OneTest$VersionedReferenceTestObj*/ = clone(o);
    root.name = 'root';
    root.versionedRef = [
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o1)
        },
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o2)
        },
        {
            type: 'Reference',
            hash: await ObjectUtils.calculateHashOfObj(o3)
        }
    ];

    return Promise.all([
        WriteStorage.storeVersionedObject(o2),
        WriteStorage.storeVersionedObject(o24),
        WriteStorage.storeVersionedObject(o23),
        WriteStorage.storeVersionedObject(o22),
        WriteStorage.storeVersionedObject(o21),
        WriteStorage.storeVersionedObject(o211),
        WriteStorage.storeVersionedObject(o111),
        WriteStorage.storeVersionedObject(o11),
        WriteStorage.storeVersionedObject(o12),
        WriteStorage.storeVersionedObject(o1),
        WriteStorage.storeVersionedObject(o21111),
        WriteStorage.storeVersionedObject(o2111),
        WriteStorage.storeVersionedObject(o3111),
        WriteStorage.storeVersionedObject(o3112),
        WriteStorage.storeVersionedObject(o3113SemiOrphan),
        WriteStorage.storeVersionedObject(o311v1),
        WriteStorage.storeVersionedObject(o311v2),
        WriteStorage.storeVersionedObject(o312),
        WriteStorage.storeVersionedObject(o31),
        WriteStorage.storeVersionedObject(o3),
        WriteStorage.storeVersionedObject(root)
    ]);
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
            'const clone = require(\'lib/util/clone-object.js\').clone;\n' +
            'const ObjectUtils = require(\'lib/util/object.js\');\n' +
            'module.exports.createObjects = ' +
            await createTestObjects.toString();

        const result = await StorageTestInit.createCodeModule(
            'CreateTestObjects', moduleCode
        );
        expect(result.obj.type).to.equal('Module');
        expect(result.obj.name).to.equal('@module/CreateTestObjects');
        expect(result.obj.requires).to.deep
        .equal(['lib/util/clone-object.js', 'lib/util/object.js']);
        expect(result.obj.code).to.equal(
            await CryptoHelpers.createCryptoHash(moduleCode)
        );

        let planResults;

        try {
            planResults = await Storage.createManyObjectsThroughPurePlan(
                {
                    module: '@module/CreateTestObjects',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
                }
            );

            expect(planResults.length).to.equal(21);

            planResults.forEach(result => {
                const newItem = {
                    hash: result.hash,
                    idHash: result.idHash
                };

                const previousByNameEntry = testObjsByName.get(result.obj.name);

                if (Array.isArray(previousByNameEntry)) {
                    previousByNameEntry.push(newItem);
                } else {
                    testObjsByName.set(result.obj.name, [newItem]);
                }

                testObjsByHash.set(result.hash, result.obj.name);
            });
        } catch (error) {
            expect(error, error).to.be.undefined;
        }
    });

    it('Should ignore duplicates and use all versions of versioned objects', async () => {
        const rootIdHash/*: SHA256Hash*/ = await ObjectUtils.calculateIdHashOfObj({
            type: 'OneTest$VersionedReferenceTest',
            name: 'root'
        });
        const rootHash/*: SHA256Hash*/ = await Storage.getHashByIdHash(rootIdHash);

        const seqBottomUp/*: Array<[SHA256Hash, Array<?string>, Array<SHA256Hash>]> */ = [];

        const status1 = await ObjectGraphIterator.iterate(
            rootHash,
            ({hash, obj, links, path, hashesForIdReferences}/*: IteratorCbParam */) => {
                seqBottomUp.push([
                    hash,
                    path.map(h => getName(h)),
                    hashesForIdReferences
                ]);

                // Test that all dependencies - excl. ID reference dependencies - have already
                // been seen. We can make no such guarantee for ID references since they may
                // create loops back to a higher level object.
                for (const h of links.references) {
                    expect(
                        seqBottomUp.findIndex(item => item[0] === h)
                    ).to.be.above(-1);
                }
            },
            {
                topDown: false,
                idObjectsLatestOnly: false
            }
        );

        expect(status1).to.be.true;

        const seqTopDown/*: Array<[SHA256Hash, Array<?string>, Array<SHA256Hash>]> */ = [];

        const status2 = await ObjectGraphIterator.iterate(
            rootHash,
            ({hash, obj, path, hashesForIdReferences}/*: IteratorCbParam */) => {
                seqTopDown.push([
                    hash,
                    path.map(h => getName(h)),
                    hashesForIdReferences
                ]);
            },
            {
                topDown: true,
                idObjectsLatestOnly: false
            }
        );

        expect(status2).to.be.true;

        // console.log(
        //     seqBottomUp.map(
        //         ([hash, path, hashesForIdRefs]) =>
        //             '[[' + path.map(s => `'${String(s)}'`).join(', ') + '], []],\n'
        //     ).join('')
        // );

        // Parent: First object referencing it, see createTestObjects()
        expect(seqBottomUp.length).to.equal(21);
        expect(
            seqBottomUp.map(([hash, path, hashesForIdRefs]) => [path, hashesForIdRefs])
        ).to.deep.equal([
            [['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1', 'o12'], []],
            [['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1', 'o11', 'o111'], []],
            [['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1', 'o11'], [getHash('o1')]],
            [['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1'], []],
            [['root', 'o2', 'o21', 'o211', 'o2111', 'o21111'], [getHash('o1')]],
            [['root', 'o2', 'o21', 'o211', 'o2111'], [getHash('o2111')]],
            [['root', 'o2', 'o21', 'o211'], []],
            [['root', 'o2', 'o21'], []],
            [['root', 'o2', 'o22'], []],
            [['root', 'o2', 'o23'], [getHash('o21111')]],
            [['root', 'o2', 'o24'], [getHash('o1')]],
            [['root', 'o2'], []],
            [['root', 'o3', 'o31', 'o312'], []],
            [['root', 'o3', 'o31', 'o311', 'o3113-semiOrphan'], []],
            [['root', 'o3', 'o31', 'o311', 'o3111'], []],
            [['root', 'o3', 'o31', 'o311', 'o3112'], []],
            [['root', 'o3', 'o31', 'o311'], []],
            [['root', 'o3', 'o31', 'o311'], []],
            [['root', 'o3', 'o31'], [getHash('o2111'), getHash('o311', 0), getHash('o311', 1)]],
            [['root', 'o3'], []],
            [['root'], []]
        ]);


        // console.log(
        //     seqTopDown.map(
        //         ([hash, path, hashesForIdRefs]) =>
        //             '[[' + path.map(s => `'${String(s)}'`).join(', ') + '], []],\n'
        //     ).join('')
        // );

        expect(seqTopDown.length).to.equal(21);
        expect(
            seqTopDown.map(([hash, path, hashesForIdRefs]) => [path, hashesForIdRefs])
        ).to.deep.equal([
            [['root'], []],
            [['root', 'o2'], []],
            [['root', 'o2', 'o21'], []],
            [['root', 'o2', 'o21', 'o211'], []],
            [['root', 'o2', 'o21', 'o211', 'o2111'], [getHash('o2111')]],
            [['root', 'o2', 'o21', 'o211', 'o2111', 'o21111'], [getHash('o1')]],
            [['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1'], []],
            [['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1', 'o12'], []],
            [['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1', 'o11'], [getHash('o1')]],
            [['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1', 'o11', 'o111'], []],
            [['root', 'o2', 'o22'], []],
            [['root', 'o2', 'o23'], [getHash('o21111')]],
            [['root', 'o2', 'o24'], [getHash('o1')]],
            [['root', 'o3'], []],
            [['root', 'o3', 'o31'], [getHash('o2111'), getHash('o311', 0), getHash('o311', 1)]],
            [['root', 'o3', 'o31', 'o312'], []],
            [['root', 'o3', 'o31', 'o311'], []],
            [['root', 'o3', 'o31', 'o311', 'o3113-semiOrphan'], []],
            [['root', 'o3', 'o31', 'o311', 'o3111'], []],
            [['root', 'o3', 'o31', 'o311', 'o3112'], []],
            [['root', 'o3', 'o31', 'o311'], []]
        ]);
    });

    it(
        'Should ignore duplicates and use only the latest version of versioned objects',
        async () => {
            const idObj = {
                type: 'OneTest$VersionedReferenceTest',
                name: 'root'
            };
            const rootIdHash/*: SHA256Hash*/ = await ObjectUtils.calculateIdHashOfObj(idObj);
            const rootHash/*: SHA256Hash*/ = await Storage.getHashByIdHash(rootIdHash);

            const seqBottomUp = [];

            const status1 = await ObjectGraphIterator.iterate(
                rootHash,
                ({hash, obj, path}/*: IteratorCbParam*/) => {
                    seqBottomUp.push([
                        hash,
                        path.map(h => getName(h))
                    ]);
                },
                {
                    topDown: false,
                    idObjectsLatestOnly: true
                }
            );

            expect(status1).to.be.true;

            const seqTopDown = [];

            const status2 = await ObjectGraphIterator.iterate(
                rootHash,
                ({hash, obj, path}/*: IteratorCbParam*/) => {
                    seqTopDown.push([
                        hash,
                        path.map(h => getName(h))
                    ]);
                },
                {
                    topDown: true,
                    idObjectsLatestOnly: true
                }
            );

            expect(status2).to.be.true;

            // Missing from the 21 total: the first version of "0311" and "o3113-semiOrphan" only
            // linked from that version

            expect(seqBottomUp.length).to.equal(19);
            expect(seqBottomUp).to.deep.equal([
                [getHash('o12'), ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1', 'o12']],
                [getHash('o111'), ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1', 'o11', 'o111']],
                [getHash('o11'), ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1', 'o11']],
                [getHash('o1'), ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1']],
                [getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111']],
                [getHash('o2111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
                [getHash('o211'), ['root', 'o2', 'o21', 'o211']],
                [getHash('o21'), ['root', 'o2', 'o21']],
                [getHash('o22'), ['root', 'o2', 'o22']],
                [getHash('o23'), ['root', 'o2', 'o23']],
                [getHash('o24'), ['root', 'o2', 'o24']],
                [getHash('o2'), ['root', 'o2']],
                [getHash('o312'), ['root', 'o3', 'o31', 'o312']],
                [getHash('o3111'), ['root', 'o3', 'o31', 'o311', 'o3111']],
                [getHash('o3112'), ['root', 'o3', 'o31', 'o311', 'o3112']],
                [getHash('o311', 1), ['root', 'o3', 'o31', 'o311']],
                [getHash('o31'), ['root', 'o3', 'o31']],
                [getHash('o3'), ['root', 'o3']],
                [getHash('root'), ['root']]
            ]);

            expect(seqTopDown.length).to.equal(19);
            expect(seqTopDown).to.deep.equal([
                [getHash('root'), ['root']],
                [getHash('o2'), ['root', 'o2']],
                [getHash('o21'), ['root', 'o2', 'o21']],
                [getHash('o211'), ['root', 'o2', 'o21', 'o211']],
                [getHash('o2111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
                [getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111']],
                [getHash('o1'), ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1']],
                [getHash('o12'), ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1', 'o12']],
                [getHash('o11'), ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1', 'o11']],
                [getHash('o111'), ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1', 'o11', 'o111']],
                [getHash('o22'), ['root', 'o2', 'o22']],
                [getHash('o23'), ['root', 'o2', 'o23']],
                [getHash('o24'), ['root', 'o2', 'o24']],
                [getHash('o3'), ['root', 'o3']],
                [getHash('o31'), ['root', 'o3', 'o31']],
                [getHash('o312'), ['root', 'o3', 'o31', 'o312']],
                [getHash('o311', 1), ['root', 'o3', 'o31', 'o311']],
                [getHash('o3111'), ['root', 'o3', 'o31', 'o311', 'o3111']],
                [getHash('o3112'), ['root', 'o3', 'o31', 'o311', 'o3112']]
            ]);
        }
    );

    it('Should stop iteration with rejection when the callback function throws', async () => {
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
        const rootIdHash/*: SHA256Hash*/ = await ObjectUtils.calculateIdHashOfObj(idObj);
        const rootHash/*: SHA256Hash*/ = await Storage.getHashByIdHash(rootIdHash);

        const seqBottomUp = [];
        let status;

        try {
            let count = 0;
            status = await ObjectGraphIterator.iterate(
                rootHash,
                ({hash, obj, path}/*: IteratorCbParam*/) => {
                    if (count === 10) {
                        throw new CustomError('Stop after 10 iterations');
                    }

                    seqBottomUp.push(path.map(h => getName(h)));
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

        // Make sure the try/catch had an error
        expect(status).to.be.undefined;

        expect(seqBottomUp.length).to.equal(10);
        expect(seqBottomUp).to.deep.equal([
            ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1', 'o12'],
            ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1', 'o11', 'o111'],
            ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1', 'o11'],
            ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1'],
            ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111'],
            ['root', 'o2', 'o21', 'o211', 'o2111'],
            ['root', 'o2', 'o21', 'o211'],
            ['root', 'o2', 'o21'],
            ['root', 'o2', 'o22'],
            ['root', 'o2', 'o23']
        ]);
    });

    it(
        'Should stop iteration without rejection using special Error class in callback',
        async () => {
            const idObj = {
                type: 'OneTest$VersionedReferenceTest',
                name: 'root'
            };
            const rootIdHash/*: SHA256Hash*/ = await ObjectUtils.calculateIdHashOfObj(idObj);
            const rootHash/*: SHA256Hash*/ = await Storage.getHashByIdHash(rootIdHash);

            const seqBottomUp = [];
            let status;

            try {
                let count = 0;
                status = await ObjectGraphIterator.iterate(
                    rootHash,
                    ({hash, idHash, obj, path}/*: IteratorCbParam*/) => {
                        if (count === 10) {
                            throw new ObjectGraphIterator.StopIterator();
                        }

                        seqBottomUp.push(path.map(h => getName(h)));
                        count += 1;
                    },
                    {
                        topDown: false,
                        idObjectsLatestOnly: true
                    }
                );
            } catch (err) {
                expect(true, err).to.equal(false);
            }

            expect(status).to.be.false;

            expect(seqBottomUp.length).to.equal(10);
            expect(seqBottomUp).to.deep.equal([
                ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1', 'o12'],
                ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1', 'o11', 'o111'],
                ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1', 'o11'],
                ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111', 'o1'],
                ['root', 'o2', 'o21', 'o211', 'o2111', 'o21111'],
                ['root', 'o2', 'o21', 'o211', 'o2111'],
                ['root', 'o2', 'o21', 'o211'],
                ['root', 'o2', 'o21'],
                ['root', 'o2', 'o22'],
                ['root', 'o2', 'o23']
            ]);
        }
    );

    after(() => StorageTestInit.deleteTestDB());
});
