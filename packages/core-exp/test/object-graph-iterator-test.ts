/* eslint-disable no-console, no-await-in-loop, arrow-parens, @typescript-eslint/no-var-requires,quotes */

import {expect} from 'chai';
import {closeAndDeleteCurrentInstance} from '../lib/instance';

import {start} from '../lib/logger';
import {ID_LINK_ITERATION, iterateGraphFromObject} from '../lib/object-graph-iterator';
import type {HashTypes} from '../lib/recipes';
import type {AnyObjectCreation, WriteStorageApi} from '../lib/storage';
import {createManyObjectsThroughPurePlan, getHashByIdHash, VERSION_UPDATES} from '../lib/storage';
import {createCryptoHash} from '../lib/system/crypto-helpers';
// "util/object must be an "all as object" import for the createTestObjects() function to be able
// to access the functions
import * as ObjectUtils from '../lib/util/object';
import type {SHA256Hash, SHA256IdHash} from '../lib/util/type-checks';
import {createCodeModule, init} from './_helpers';
import type {OneTest$VersionedReferenceTest} from './_register-types';

start({types: ['error']});

// "clone" MUST NOT BE IMPORTED:
// The transpilation of this .ts test file would change the name in the createTestObjects()
// function below, but that name is hard-coded in the Plan module creation, also below
declare function clone<O extends Record<string, any>>(objectToBeCloned: O): O;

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
 *   o12 => -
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
 * @param {object} WriteStorage
 * @returns {Promise<*>}
 */
async function createTestObjects(WriteStorage: WriteStorageApi): Promise<AnyObjectCreation[]> {
    // TEMPLATE
    const o: OneTest$VersionedReferenceTest = {
        $type$: 'OneTest$VersionedReferenceTest',
        name: '',
        versionedRef: [],
        unversionedRef: [],
        idRef: []
    };

    // Start with the leaf nodes - we need their hashes to construct the parent

    // o1

    const o111: OneTest$VersionedReferenceTest = clone(o);
    o111.name = 'o111';

    const o11: OneTest$VersionedReferenceTest = clone(o);
    o11.name = 'o11';
    o11.versionedRef = [await ObjectUtils.calculateHashOfObj(o111)];
    o11.idRef = [
        // LOOP
        // o1 is not yet defined, let's do it manually - we just need the ID hash
        await ObjectUtils.calculateIdHashOfObj({
            $type$: 'OneTest$VersionedReferenceTest',
            name: 'o1'
        })
    ];

    const o12: OneTest$VersionedReferenceTest = clone(o);
    o12.name = 'o12';

    const o1: OneTest$VersionedReferenceTest = clone(o);
    o1.name = 'o1';
    o1.versionedRef = [
        await ObjectUtils.calculateHashOfObj(o11),
        await ObjectUtils.calculateHashOfObj(o12)
    ];

    // o2

    const o21111: OneTest$VersionedReferenceTest = clone(o);
    o21111.name = 'o21111';
    o21111.idRef = [await ObjectUtils.calculateIdHashOfObj(o1)];

    const o2111: OneTest$VersionedReferenceTest = clone(o);
    o2111.name = 'o2111';
    o2111.versionedRef = [await ObjectUtils.calculateHashOfObj(o21111)];
    o2111.idRef = [
        // ID hash LOOP (to self)
        await ObjectUtils.calculateIdHashOfObj(o2111)
    ];

    const o211: OneTest$VersionedReferenceTest = clone(o);
    o211.name = 'o211';
    o211.versionedRef = [await ObjectUtils.calculateHashOfObj(o2111)];

    const o21: OneTest$VersionedReferenceTest = clone(o);
    o21.name = 'o21';
    o21.versionedRef = [await ObjectUtils.calculateHashOfObj(o211)];

    const o22: OneTest$VersionedReferenceTest = clone(o);
    o22.name = 'o22';

    const o23: OneTest$VersionedReferenceTest = clone(o);
    o23.name = 'o23';
    o23.idRef = [await ObjectUtils.calculateIdHashOfObj(o21111)];

    const o24: OneTest$VersionedReferenceTest = clone(o);
    o24.name = 'o24';
    o24.versionedRef = [await ObjectUtils.calculateHashOfObj(o1)];
    o24.idRef = [await ObjectUtils.calculateIdHashOfObj(o1)];

    const o2: OneTest$VersionedReferenceTest = clone(o);
    o2.name = 'o2';
    o2.versionedRef = [
        await ObjectUtils.calculateHashOfObj(o21),
        await ObjectUtils.calculateHashOfObj(o22),
        await ObjectUtils.calculateHashOfObj(o23),
        await ObjectUtils.calculateHashOfObj(o24)
    ];

    // o3

    const o3111: OneTest$VersionedReferenceTest = clone(o);
    o3111.name = 'o3111';

    const o3112: OneTest$VersionedReferenceTest = clone(o);
    o3112.name = 'o3112';

    // EXTRA: This will be connected to the graph only by an old version of node o311
    const o3113SemiOrphan: OneTest$VersionedReferenceTest = clone(o);
    o3113SemiOrphan.name = 'o3113-semiOrphan';

    const o311v1: OneTest$VersionedReferenceTest = clone(o);
    o311v1.name = 'o311';
    // VERSION #1
    o311v1.versionedRef = [
        await ObjectUtils.calculateHashOfObj(o3113SemiOrphan),
        await ObjectUtils.calculateHashOfObj(o3111),
        await ObjectUtils.calculateHashOfObj(o3112)
    ];

    // VERSION #2
    const o311v2: OneTest$VersionedReferenceTest = clone(o311v1);
    o311v2.versionedRef = [
        await ObjectUtils.calculateHashOfObj(o3111),
        await ObjectUtils.calculateHashOfObj(o3112)
    ];

    const o312: OneTest$VersionedReferenceTest = clone(o);
    o312.name = 'o312';

    const o31: OneTest$VersionedReferenceTest = clone(o);
    o31.name = 'o31';
    o31.versionedRef = [await ObjectUtils.calculateHashOfObj(o312)];
    o31.idRef = [
        await ObjectUtils.calculateIdHashOfObj(o2111),
        await ObjectUtils.calculateIdHashOfObj(o311v1)
    ];

    const o3: OneTest$VersionedReferenceTest = clone(o);
    o3.name = 'o3';
    o3.versionedRef = [await ObjectUtils.calculateHashOfObj(o31)];

    // ROOT

    const root: OneTest$VersionedReferenceTest = clone(o);
    root.name = 'root';
    root.versionedRef = [
        await ObjectUtils.calculateHashOfObj(o1),
        await ObjectUtils.calculateHashOfObj(o2),
        await ObjectUtils.calculateHashOfObj(o3)
    ];

    const objs = [
        o3113SemiOrphan,
        o3111,
        o3112,
        o312,
        o22,
        o111,
        o12,
        o311v1,
        o311v2,
        o21111,
        o2111,
        o211,
        o21,
        o23,
        o11,
        o1,
        o24,
        o2,
        o31,
        o3,
        root
    ];

    const results = [];

    // SERIALIZED TO GUARANTEE FIXED SEQUENCE (for version map entries specifically)
    for (const oo of objs) {
        results.push(await WriteStorage.storeVersionedObject(oo));
    }

    return results;
}

describe('Object graph iterator test', () => {
    const testObjsByName: Map<
        string,
        Array<{hash: SHA256Hash<HashTypes>; idHash?: SHA256IdHash}>
    > = new Map();
    const testObjsByHash: Map<SHA256Hash<HashTypes> | SHA256IdHash, string> = new Map();

    function getHash(name: string, idx: number = 0): null | SHA256Hash<HashTypes> {
        const objects = testObjsByName.get(name);
        return Array.isArray(objects) ? objects[idx].hash : null;
    }

    function getIdHash(name: string, idx: number = 0): null | undefined | SHA256IdHash {
        const objects = testObjsByName.get(name);
        return Array.isArray(objects) ? objects[idx].idHash : null;
    }

    function getNameFromHash(hash: SHA256Hash<HashTypes> | SHA256IdHash): string {
        const name = testObjsByHash.get(hash);

        if (name === undefined) {
            throw new Error(`No name for ${hash}`);
        }

        return name;
    }

    before(() => init());

    after(closeAndDeleteCurrentInstance);

    it('Should create test object graph', async () => {
        const moduleCode =
            '"use strict;"\n' +
            "const {clone} = require('@one/util/clone-object.js');\n" +
            "const ObjectUtils = require('@one/util/object.js');\n" +
            'module.exports.createObjects = ' +
            createTestObjects.toString();

        const result = await createCodeModule('CreateObjGraphIteratorTestObjs', moduleCode);
        expect(result.obj.$type$).to.equal('Module');
        expect(result.obj.name).to.equal('@module/CreateObjGraphIteratorTestObjs');
        expect(result.obj.requires).to.deep.equal([
            '@one/util/clone-object.js',
            '@one/util/object.js'
        ]);
        expect(result.obj.code).to.equal(await createCryptoHash(moduleCode));

        const planResults = await createManyObjectsThroughPurePlan({
            module: '@module/CreateObjGraphIteratorTestObjs',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE}
        });

        expect(planResults.length).to.equal(21);

        planResults.forEach(res => {
            const newItem = {
                hash: res.hash,
                idHash: res.idHash
            };

            const previousByNameEntry = testObjsByName.get(res.obj.name);

            if (Array.isArray(previousByNameEntry)) {
                previousByNameEntry.push(newItem);
            } else {
                testObjsByName.set(res.obj.name, [newItem]);
            }

            testObjsByHash.set(res.hash, res.obj.name);

            if (res.idHash !== undefined) {
                testObjsByHash.set(res.idHash, '[ID] ' + res.obj.name);
            }
        });
    });

    it('Should ignore duplicates and not iterate past ID links', async () => {
        const rootIdHash = await ObjectUtils.calculateIdHashOfObj({
            $type$: 'OneTest$VersionedReferenceTest',
            name: 'root'
        });
        const rootHash = await getHashByIdHash(rootIdHash);

        const seqBottomUp: Array<
            [SHA256Hash<HashTypes> | SHA256IdHash, Array<undefined | string>]
        > = [];

        const status1 = await iterateGraphFromObject(
            rootHash,
            o => {
                seqBottomUp.push([o.hash, o.path.map(h => getNameFromHash(h))]);

                // Test that all dependencies - excl. ID reference dependencies - have already
                // been seen. We can make no such guarantee for ID references since they may
                // create loops back to a higher level object.
                if (o.type === 'hash' || o.type === 'id') {
                    for (const h of o.links.references) {
                        expect(seqBottomUp.findIndex(item => item[0] === h)).to.be.above(-1);
                    }
                }
            },
            {
                topDown: false,
                idLinkIteration: ID_LINK_ITERATION.NONE
            }
        );

        expect(status1).to.be.true;

        const seqTopDown: Array<[SHA256Hash<HashTypes> | SHA256IdHash, Array<undefined | string>]> =
            [];

        const status2 = await iterateGraphFromObject(
            rootHash,
            ({hash, path}) => {
                seqTopDown.push([hash, path.map(h => getNameFromHash(h))]);
            },
            {
                topDown: true,
                idLinkIteration: ID_LINK_ITERATION.NONE
            }
        );

        expect(status2).to.be.true;

        // console.log(
        //     seqBottomUp.map(
        //         ([hash, path]) =>
        //             '[[' + path.map(s => `'${String(s)}'`).join(', ') + '], []]'
        //     ).join(',\n')
        // );

        // Parent: First object referencing it, see createTestObjects()
        expect(seqBottomUp.length).to.equal(16);

        expect(seqBottomUp.map(([hash, path]) => [hash, path])).to.deep.equal([
            [getHash('o111'), ['root', 'o1', 'o11']],
            [getHash('o11'), ['root', 'o1']],
            [getHash('o12'), ['root', 'o1']],
            [getHash('o1'), ['root']],
            [getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('o2111'), ['root', 'o2', 'o21', 'o211']],
            [getHash('o211'), ['root', 'o2', 'o21']],
            [getHash('o21'), ['root', 'o2']],
            [getHash('o22'), ['root', 'o2']],
            [getHash('o23'), ['root', 'o2']],
            [getHash('o24'), ['root', 'o2']],
            [getHash('o2'), ['root']],
            [getHash('o312'), ['root', 'o3', 'o31']],
            [getHash('o31'), ['root', 'o3']],
            [getHash('o3'), ['root']],
            [getHash('root'), []]
        ]);

        // console.log(
        //     seqTopDown.map(
        //         ([hash, path]) =>
        //             '[[' + path.map(s => `'${String(s)}'`).join(', ') + '], []]'
        //     ).join(',\n')
        // );

        expect(seqTopDown.length).to.equal(16);

        expect(seqTopDown.map(([hash, path]) => [hash, path])).to.deep.equal([
            [getHash('root'), []],
            [getHash('o1'), ['root']],
            [getHash('o11'), ['root', 'o1']],
            [getHash('o111'), ['root', 'o1', 'o11']],
            [getHash('o12'), ['root', 'o1']],
            [getHash('o2'), ['root']],
            [getHash('o21'), ['root', 'o2']],
            [getHash('o211'), ['root', 'o2', 'o21']],
            [getHash('o2111'), ['root', 'o2', 'o21', 'o211']],
            [getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('o22'), ['root', 'o2']],
            [getHash('o23'), ['root', 'o2']],
            [getHash('o24'), ['root', 'o2']],
            [getHash('o3'), ['root']],
            [getHash('o31'), ['root', 'o3']],
            [getHash('o312'), ['root', 'o3', 'o31']]
        ]);
    });

    it('Should ignore duplicates and use all versions of versioned objects', async () => {
        const rootIdHash = await ObjectUtils.calculateIdHashOfObj({
            $type$: 'OneTest$VersionedReferenceTest',
            name: 'root'
        });
        const rootHash = await getHashByIdHash(rootIdHash);

        const seqBottomUp: Array<
            [SHA256Hash<HashTypes> | SHA256IdHash, Array<undefined | string>]
        > = [];

        const status1 = await iterateGraphFromObject(
            rootHash,
            o => {
                seqBottomUp.push([o.hash, o.path.map(h => getNameFromHash(h))]);

                // Test that all dependencies - excl. ID reference dependencies - have already
                // been seen. We can make no such guarantee for ID references since they may
                // create loops back to a higher level object.
                if (o.type === 'hash' || o.type === 'id') {
                    for (const h of o.links.references) {
                        expect(seqBottomUp.findIndex(item => item[0] === h)).to.be.above(-1);
                    }
                }
            },
            {
                topDown: false,
                idLinkIteration: ID_LINK_ITERATION.ALL_VERSIONS
            }
        );

        expect(status1).to.be.true;

        const seqTopDown: Array<[SHA256Hash<HashTypes> | SHA256IdHash, Array<undefined | string>]> =
            [];

        const status2 = await iterateGraphFromObject(
            rootHash,
            ({hash, path}) => {
                seqTopDown.push([hash, path.map(h => getNameFromHash(h))]);
            },
            {
                topDown: true,
                idLinkIteration: ID_LINK_ITERATION.ALL_VERSIONS
            }
        );

        expect(status2).to.be.true;

        // console.log(
        //     seqBottomUp.map(
        //         ([hash, path]) =>
        //             '[[' + path.map(s => `'${String(s)}'`).join(', ') + '], []]'
        //     ).join(',\n')
        // );

        // Parent: First object referencing it, see createTestObjects()
        expect(seqBottomUp.length).to.equal(21);
        expect(seqBottomUp.map(([hash, path]) => [hash, path])).to.deep.equal([
            [getHash('o111'), ['root', 'o1', 'o11']],
            [getHash('o11'), ['root', 'o1']],
            [getHash('o12'), ['root', 'o1']],
            [getHash('o1'), ['root']],
            [getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('o2111'), ['root', 'o2', 'o21', 'o211']],
            [getHash('o211'), ['root', 'o2', 'o21']],
            [getHash('o21'), ['root', 'o2']],
            [getHash('o22'), ['root', 'o2']],
            [getHash('o23'), ['root', 'o2']],
            [getHash('o24'), ['root', 'o2']],
            [getHash('o2'), ['root']],
            [getHash('o312'), ['root', 'o3', 'o31']],
            [getHash('o3113-semiOrphan'), ['root', 'o3', 'o31', 'o311']],
            [getHash('o3111'), ['root', 'o3', 'o31', 'o311']],
            [getHash('o3112'), ['root', 'o3', 'o31', 'o311']],
            [getHash('o311', 0), ['root', 'o3', 'o31']],
            [getHash('o311', 1), ['root', 'o3', 'o31']],
            [getHash('o31'), ['root', 'o3']],
            [getHash('o3'), ['root']],
            [getHash('root'), []]
        ]);

        // console.log(
        //     seqTopDown.map(
        //         ([hash, path]) =>
        //             '[[' + path.map(s => `'${String(s)}'`).join(', ') + '], []]'
        //     ).join(',\n')
        // );

        expect(seqTopDown.length).to.equal(21);
        expect(seqTopDown.map(([hash, path]) => [hash, path])).to.deep.equal([
            [getHash('root'), []],
            [getHash('o1'), ['root']],
            [getHash('o11'), ['root', 'o1']],
            [getHash('o111'), ['root', 'o1', 'o11']],
            [getHash('o12'), ['root', 'o1']],
            [getHash('o2'), ['root']],
            [getHash('o21'), ['root', 'o2']],
            [getHash('o211'), ['root', 'o2', 'o21']],
            [getHash('o2111'), ['root', 'o2', 'o21', 'o211']],
            [getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('o22'), ['root', 'o2']],
            [getHash('o23'), ['root', 'o2']],
            [getHash('o24'), ['root', 'o2']],
            [getHash('o3'), ['root']],
            [getHash('o31'), ['root', 'o3']],
            [getHash('o312'), ['root', 'o3', 'o31']],
            [getHash('o311'), ['root', 'o3', 'o31']],
            [getHash('o3113-semiOrphan'), ['root', 'o3', 'o31', 'o311']],
            [getHash('o3111'), ['root', 'o3', 'o31', 'o311']],
            [getHash('o3112'), ['root', 'o3', 'o31', 'o311']],
            [getHash('o311', 1), ['root', 'o3', 'o31']]
        ]);
    });

    it('Should ignore duplicates and use only the latest version of versioned objects', async () => {
        const idObj: OneTest$VersionedReferenceTest = {
            $type$: 'OneTest$VersionedReferenceTest',
            name: 'root'
        };
        const rootIdHash = await ObjectUtils.calculateIdHashOfObj(idObj);
        const rootHash = await getHashByIdHash(rootIdHash);

        const seqBottomUp: Array<
            [SHA256Hash<HashTypes> | SHA256IdHash, Array<undefined | string>]
        > = [];

        const status1 = await iterateGraphFromObject(
            rootHash,
            ({hash, path}) => {
                seqBottomUp.push([hash, path.map(h => getNameFromHash(h))]);
            },
            {
                topDown: false,
                idLinkIteration: ID_LINK_ITERATION.LATEST_VERSION
            }
        );

        expect(status1).to.be.true;

        const seqTopDown: Array<[SHA256Hash<HashTypes> | SHA256IdHash, Array<undefined | string>]> =
            [];

        const status2 = await iterateGraphFromObject(
            rootHash,
            ({hash, path}) => {
                seqTopDown.push([hash, path.map(h => getNameFromHash(h))]);
            },
            {
                topDown: true,
                idLinkIteration: ID_LINK_ITERATION.LATEST_VERSION
            }
        );

        expect(status2).to.be.true;

        // Missing from the 21 total: the first version of "0311" and "o3113-semiOrphan" only
        // linked from that version

        // console.log(
        //     seqBottomUp.map(
        //         ([hash, path, hashesForIdRefs]) =>
        //             '[getHash(\'' + path[path.length - 1] + '\'), [' +
        //             path.map(s => `'${String(s)}'`).join(', ') +
        //             ']]'
        //     ).join(',\n')
        // );

        expect(seqBottomUp.length).to.equal(19);
        expect(seqBottomUp).to.deep.equal([
            [getHash('o111'), ['root', 'o1', 'o11']],
            [getHash('o11'), ['root', 'o1']],
            [getHash('o12'), ['root', 'o1']],
            [getHash('o1'), ['root']],
            [getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('o2111'), ['root', 'o2', 'o21', 'o211']],
            [getHash('o211'), ['root', 'o2', 'o21']],
            [getHash('o21'), ['root', 'o2']],
            [getHash('o22'), ['root', 'o2']],
            [getHash('o23'), ['root', 'o2']],
            [getHash('o24'), ['root', 'o2']],
            [getHash('o2'), ['root']],
            [getHash('o312'), ['root', 'o3', 'o31']],
            [getHash('o3111'), ['root', 'o3', 'o31', 'o311']],
            [getHash('o3112'), ['root', 'o3', 'o31', 'o311']],
            [getHash('o311', 1), ['root', 'o3', 'o31']],
            [getHash('o31'), ['root', 'o3']],
            [getHash('o3'), ['root']],
            [getHash('root'), []]
        ]);

        // console.log(
        //     seqTopDown.map(
        //         ([hash, path, hashesForIdRefs]) =>
        //             '[getHash(\'' + path[path.length - 1] + '\'), [' +
        //             path.map(s => `'${String(s)}'`).join(', ') +
        //             ']]'
        //     ).join(',\n')
        // );

        expect(seqTopDown.length).to.equal(19);
        expect(seqTopDown).to.deep.equal([
            [getHash('root'), []],
            [getHash('o1'), ['root']],
            [getHash('o11'), ['root', 'o1']],
            [getHash('o111'), ['root', 'o1', 'o11']],
            [getHash('o12'), ['root', 'o1']],
            [getHash('o2'), ['root']],
            [getHash('o21'), ['root', 'o2']],
            [getHash('o211'), ['root', 'o2', 'o21']],
            [getHash('o2111'), ['root', 'o2', 'o21', 'o211']],
            [getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('o22'), ['root', 'o2']],
            [getHash('o23'), ['root', 'o2']],
            [getHash('o24'), ['root', 'o2']],
            [getHash('o3'), ['root']],
            [getHash('o31'), ['root', 'o3']],
            [getHash('o312'), ['root', 'o3', 'o31']],
            [getHash('o311', 1), ['root', 'o3', 'o31']],
            [getHash('o3111'), ['root', 'o3', 'o31', 'o311']],
            [getHash('o3112'), ['root', 'o3', 'o31', 'o311']]
        ]);
    });

    it('Should ignore duplicates and iterate over ID objects', async () => {
        const idObj: OneTest$VersionedReferenceTest = {
            $type$: 'OneTest$VersionedReferenceTest',
            name: 'root'
        };
        const rootIdHash = await ObjectUtils.calculateIdHashOfObj(idObj);
        const rootHash = await getHashByIdHash(rootIdHash);

        const seqBottomUp: Array<
            [string, SHA256Hash<HashTypes> | SHA256IdHash, Array<undefined | string>]
        > = [];

        const status1 = await iterateGraphFromObject(
            rootHash,
            ({type, hash, path}) => {
                seqBottomUp.push([type, hash, path.map(h => getNameFromHash(h))]);
            },
            {
                topDown: false,
                idLinkIteration: ID_LINK_ITERATION.ID_OBJECT
            }
        );

        expect(status1).to.be.true;

        const seqTopDown: Array<
            [string, SHA256Hash<HashTypes> | SHA256IdHash, Array<undefined | string>]
        > = [];

        const status2 = await iterateGraphFromObject(
            rootHash,
            ({type, hash, path}) => {
                seqTopDown.push([type, hash, path.map(h => getNameFromHash(h))]);
            },
            {
                topDown: true,
                idLinkIteration: ID_LINK_ITERATION.ID_OBJECT
            }
        );

        expect(status2).to.be.true;

        // Missing from the 21 total: the first version of "0311" and "o3113-semiOrphan" only
        // linked from that version

        // console.log(
        //     seqBottomUp.map(
        //         ([hash, path, hashesForIdRefs]) =>
        //             '[getHash(\'' + path[path.length - 1] + '\'), [' +
        //             path.map(s => `'${String(s)}'`).join(', ') +
        //             ']]'
        //     ).join(',\n')
        // );

        expect(seqBottomUp.length).to.equal(20);
        expect(seqBottomUp).to.deep.equal([
            ['hash', getHash('o111'), ['root', 'o1', 'o11']],
            ['id', getIdHash('o1'), ['root', 'o1', 'o11']],
            ['hash', getHash('o11'), ['root', 'o1']],
            ['hash', getHash('o12'), ['root', 'o1']],
            ['hash', getHash('o1'), ['root']],
            ['hash', getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            ['id', getIdHash('o2111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            ['hash', getHash('o2111'), ['root', 'o2', 'o21', 'o211']],
            ['hash', getHash('o211'), ['root', 'o2', 'o21']],
            ['hash', getHash('o21'), ['root', 'o2']],
            ['hash', getHash('o22'), ['root', 'o2']],
            ['id', getIdHash('o21111'), ['root', 'o2', 'o23']],
            ['hash', getHash('o23'), ['root', 'o2']],
            ['hash', getHash('o24'), ['root', 'o2']],
            ['hash', getHash('o2'), ['root']],
            ['hash', getHash('o312'), ['root', 'o3', 'o31']],
            ['id', getIdHash('o311'), ['root', 'o3', 'o31']],
            ['hash', getHash('o31'), ['root', 'o3']],
            ['hash', getHash('o3'), ['root']],
            ['hash', getHash('root'), []]
        ]);

        // console.log(
        //     seqTopDown.map(
        //         ([hash, path, hashesForIdRefs]) =>
        //             '[getHash(\'' + path[path.length - 1] + '\'), [' +
        //             path.map(s => `'${String(s)}'`).join(', ') +
        //             ']]'
        //     ).join(',\n')
        // );

        expect(seqTopDown.length).to.equal(20);
        expect(seqTopDown).to.deep.equal([
            ['hash', getHash('root'), []],
            ['hash', getHash('o1'), ['root']],
            ['hash', getHash('o11'), ['root', 'o1']],
            ['hash', getHash('o111'), ['root', 'o1', 'o11']],
            ['id', getIdHash('o1'), ['root', 'o1', 'o11']],
            ['hash', getHash('o12'), ['root', 'o1']],
            ['hash', getHash('o2'), ['root']],
            ['hash', getHash('o21'), ['root', 'o2']],
            ['hash', getHash('o211'), ['root', 'o2', 'o21']],
            ['hash', getHash('o2111'), ['root', 'o2', 'o21', 'o211']],
            ['hash', getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            ['id', getIdHash('o2111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            ['hash', getHash('o22'), ['root', 'o2']],
            ['hash', getHash('o23'), ['root', 'o2']],
            ['id', getIdHash('o21111'), ['root', 'o2', 'o23']],
            ['hash', getHash('o24'), ['root', 'o2']],
            ['hash', getHash('o3'), ['root']],
            ['hash', getHash('o31'), ['root', 'o3']],
            ['hash', getHash('o312'), ['root', 'o3', 'o31']],
            ['id', getIdHash('o311'), ['root', 'o3', 'o31']]
        ]);
    });

    it('Should stop iteration with rejection when the callback function throws', async () => {
        const idObj: OneTest$VersionedReferenceTest = {
            $type$: 'OneTest$VersionedReferenceTest',
            name: 'root'
        };
        const rootIdHash = await ObjectUtils.calculateIdHashOfObj(idObj);
        const rootHash = await getHashByIdHash(rootIdHash);

        const seqBottomUp: Array<[string, Array<undefined | string>]> = [];
        let status;

        try {
            let count = 0;
            status = await iterateGraphFromObject(
                rootHash,
                ({hash, path}) => {
                    if (count === 10) {
                        throw new Error('Stop after 10 iterations');
                    }

                    seqBottomUp.push([hash, path.map(h => getNameFromHash(h))]);
                    count += 1;
                },
                {
                    topDown: false,
                    idLinkIteration: ID_LINK_ITERATION.LATEST_VERSION
                }
            );
        } catch (err) {
            expect(err).to.be.an.instanceof(Error);
            expect(err.name).to.equal('Error');
            expect(err.message).to.equal('Stop after 10 iterations');
        }

        // Make sure the try/catch had an error
        expect(status).to.be.undefined;

        // console.log(
        //     seqBottomUp.map(
        //         path => '[' + path.map(s => `'${String(s)}'`).join(', ') + ']'
        //     ).join(',\n')
        // );

        expect(seqBottomUp.length).to.equal(10);
        expect(seqBottomUp).to.deep.equal([
            [getHash('o111'), ['root', 'o1', 'o11']],
            [getHash('o11'), ['root', 'o1']],
            [getHash('o12'), ['root', 'o1']],
            [getHash('o1'), ['root']],
            [getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('o2111'), ['root', 'o2', 'o21', 'o211']],
            [getHash('o211'), ['root', 'o2', 'o21']],
            [getHash('o21'), ['root', 'o2']],
            [getHash('o22'), ['root', 'o2']],
            [getHash('o23'), ['root', 'o2']]
        ]);
    });

    it('Should stop iteration without rejection using special Error name in callback', async () => {
        const idObj: OneTest$VersionedReferenceTest = {
            $type$: 'OneTest$VersionedReferenceTest',
            name: 'root'
        };
        const rootIdHash = await ObjectUtils.calculateIdHashOfObj(idObj);
        const rootHash = await getHashByIdHash(rootIdHash);

        const seqBottomUp: Array<[string, Array<undefined | string>]> = [];
        let status;

        try {
            let count = 0;
            status = await iterateGraphFromObject(
                rootHash,
                ({hash, path}) => {
                    if (count === 10) {
                        const err = new Error();
                        err.name = 'StopIteratorError';
                        throw err;
                    }

                    seqBottomUp.push([getNameFromHash(hash), path.map(h => getNameFromHash(h))]);
                    count += 1;
                },
                {
                    topDown: false,
                    idLinkIteration: ID_LINK_ITERATION.LATEST_VERSION
                }
            );
        } catch (err) {
            expect(true, err).to.equal(false);
        }

        expect(status).to.be.false;

        // console.log(
        //     seqBottomUp.map(
        //         path => '[' + path.map(s => `'${String(s)}'`).join(', ') + ']'
        //     ).join(',\n')
        // );

        expect(seqBottomUp.length).to.equal(10);
        expect(seqBottomUp).to.deep.equal([
            ['o111', ['root', 'o1', 'o11']],
            ['o11', ['root', 'o1']],
            ['o12', ['root', 'o1']],
            ['o1', ['root']],
            ['o21111', ['root', 'o2', 'o21', 'o211', 'o2111']],
            ['o2111', ['root', 'o2', 'o21', 'o211']],
            ['o211', ['root', 'o2', 'o21']],
            ['o21', ['root', 'o2']],
            ['o22', ['root', 'o2']],
            ['o23', ['root', 'o2']]
        ]);
    });
});
