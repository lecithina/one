/* eslint-disable no-console, no-await-in-loop, arrow-parens, quotes */

import {expect} from 'chai';

import {closeAndDeleteCurrentInstance} from '../lib/instance.js';
import {startLogger, stopLogger} from '../lib/logger.js';
import {
    ID_LINK_ITERATION,
    iterateGraphFromObjectBottomUp
} from '../lib/object-graph-bottom-up-iterator.js';
import type {BLOB, CLOB, HashTypes} from '../lib/recipes.js';
import type {FileCreation} from '../lib/storage-base-common.js';
import {storeArrayBufferAsBlob, storeUTF8Clob} from '../lib/storage-blob.js';
import type {VersionedObjectResult} from '../lib/storage-versioned-objects.js';
import {storeVersionedObject} from '../lib/storage-versioned-objects.js';
import {clone} from '../lib/util/clone-object.js';
import {calculateHashOfObj, calculateIdHashOfObj} from '../lib/util/object.js';
import type {SHA256Hash, SHA256IdHash} from '../lib/util/type-checks.js';
import {getNthVersionMapHash} from '../lib/version-map-query.js';

import {init} from './_helpers.js';
import type {OneTest$VersionedReferenceTest} from './_register-types.js';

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
 * @returns {Promise<*>}
 */
async function createTestObjects(): Promise<{
    blobs: [FileCreation<BLOB>, FileCreation<BLOB>];
    clobs: [FileCreation<CLOB>, FileCreation<CLOB>];
    objs: Array<VersionedObjectResult<OneTest$VersionedReferenceTest>>;
}> {
    // TEMPLATE
    const o: OneTest$VersionedReferenceTest = {
        $type$: 'OneTest$VersionedReferenceTest',
        name: '',
        versionedRef: [],
        unversionedRef: [],
        idRef: []
    };

    // Some BLOBs and CLOBs to sprinkle them in as true leaf nodes
    const uint8Array1 = new Uint8Array(9888);

    for (let j = 0; j < uint8Array1.byteLength; j++) {
        uint8Array1[j] = 255 - (j % 256);
    }

    const blobResult1 = await storeArrayBufferAsBlob(uint8Array1);

    const uint8Array2 = new Uint8Array(4096);

    for (let j = 0; j < uint8Array2.byteLength; j++) {
        uint8Array2[j] = j % 256;
    }

    const blobResult2 = await storeArrayBufferAsBlob(uint8Array2);

    const clobResult1 = await storeUTF8Clob(
        `
<h2>5.3 Somatosensory Neurons have Receptive Fields</h2>h2>

<p>Each subcortical somatosensory neuron responds to modality-specific stimuli applied to a specific
region of the body or face.</p>

<p>For example, an axon in the medial lemniscus (i.e., the fiber tract) that responds to tactile
stimulation of the right index finger pad will not respond to tactile stimulation of any other
area in the hand, body or face. The stimulated area producing the response is called the neuron’s
receptive field (Figure 5.3). The neuron’s receptive field can also be defined anatomically as
that area of the sense organ (i.e., skin, muscles or joints) innervated directly or indirectly by
the neuron. Consequently, a somatosensory neuron can be described to channel information about
stimulus location - as well as stimulus modality. Furthermore, the size of a neuron’s receptive
field is related to the body area innervated/represented. The receptive fields of neurons
innervating/representing the finger pads, lips, and tongue are the smallest, whereas those of
neurons innervating/representing the shoulders, back and legs are the largest. For greater
accuracy in locating the point of stimulus contact or movement, smaller cutaneous receptive fields
are required. For fine motor control, as in playing the piano or speaking, small proprioceptive
receptive fields are required.</p>

`.repeat(5)
    );

    const clobResult2 = await storeUTF8Clob(
        'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor' +
            ' incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud' +
            ' exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure' +
            ' dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.' +
            ' Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt' +
            ' mollit anim id est laborum.\n\n'.repeat(10)
    );

    // Start with the leaf nodes - we need their hashes to construct the parent

    // o1

    const o111: OneTest$VersionedReferenceTest = clone(o);
    o111.name = 'o111';

    const o11: OneTest$VersionedReferenceTest = clone(o);
    o11.name = 'o11';
    o11.versionedRef = [await calculateHashOfObj(o111)];
    o11.idRef = [
        // LOOP
        // o1 is not yet defined, let's do it manually - we just need the ID hash
        await calculateIdHashOfObj({
            $type$: 'OneTest$VersionedReferenceTest',
            name: 'o1'
        })
    ];
    o11.blob = [blobResult1.hash, blobResult2.hash];

    const o12: OneTest$VersionedReferenceTest = clone(o);
    o12.name = 'o12';

    const o1: OneTest$VersionedReferenceTest = clone(o);
    o1.name = 'o1';
    o1.versionedRef = [await calculateHashOfObj(o11), await calculateHashOfObj(o12)];

    // o2

    const o21111: OneTest$VersionedReferenceTest = clone(o);
    o21111.name = 'o21111';
    o21111.idRef = [await calculateIdHashOfObj(o1)];

    const o2111: OneTest$VersionedReferenceTest = clone(o);
    o2111.name = 'o2111';
    o2111.versionedRef = [await calculateHashOfObj(o21111)];
    o2111.idRef = [
        // ID hash LOOP (to self)
        await calculateIdHashOfObj(o2111)
    ];
    o2111.blob = [blobResult1.hash];
    o2111.clob = [clobResult1.hash, clobResult2.hash];

    const o211: OneTest$VersionedReferenceTest = clone(o);
    o211.name = 'o211';
    o211.versionedRef = [await calculateHashOfObj(o2111)];

    const o21: OneTest$VersionedReferenceTest = clone(o);
    o21.name = 'o21';
    o21.versionedRef = [await calculateHashOfObj(o211)];

    const o22: OneTest$VersionedReferenceTest = clone(o);
    o22.name = 'o22';

    const o23: OneTest$VersionedReferenceTest = clone(o);
    o23.name = 'o23';
    o23.idRef = [await calculateIdHashOfObj(o21111)];

    const o24: OneTest$VersionedReferenceTest = clone(o);
    o24.name = 'o24';
    o24.versionedRef = [await calculateHashOfObj(o1)];
    o24.idRef = [await calculateIdHashOfObj(o1)];

    const o2: OneTest$VersionedReferenceTest = clone(o);
    o2.name = 'o2';
    o2.versionedRef = [
        await calculateHashOfObj(o21),
        await calculateHashOfObj(o22),
        await calculateHashOfObj(o23),
        await calculateHashOfObj(o24)
    ];

    // o3

    const o3111: OneTest$VersionedReferenceTest = clone(o);
    o3111.name = 'o3111';
    o3111.clob = [clobResult1.hash, clobResult2.hash];

    const o3112: OneTest$VersionedReferenceTest = clone(o);
    o3112.name = 'o3112';

    // EXTRA: This will be connected to the graph only by an old version of node o311
    const o3113SemiOrphan: OneTest$VersionedReferenceTest = clone(o);
    o3113SemiOrphan.name = 'o3113-semiOrphan';

    const o311v1: OneTest$VersionedReferenceTest = clone(o);
    o311v1.name = 'o311';
    // VERSION #1
    o311v1.versionedRef = [
        await calculateHashOfObj(o3113SemiOrphan),
        await calculateHashOfObj(o3111),
        await calculateHashOfObj(o3112)
    ];

    // VERSION #2
    const o311v2: OneTest$VersionedReferenceTest = clone(o311v1);
    o311v2.versionedRef = [await calculateHashOfObj(o3111), await calculateHashOfObj(o3112)];

    const o312: OneTest$VersionedReferenceTest = clone(o);
    o312.name = 'o312';

    const o31: OneTest$VersionedReferenceTest = clone(o);
    o31.name = 'o31';
    o31.versionedRef = [await calculateHashOfObj(o312)];
    o31.idRef = [await calculateIdHashOfObj(o2111), await calculateIdHashOfObj(o311v1)];

    const o3: OneTest$VersionedReferenceTest = clone(o);
    o3.name = 'o3';
    o3.versionedRef = [await calculateHashOfObj(o31)];

    // ROOT

    const root: OneTest$VersionedReferenceTest = clone(o);
    root.name = 'root';
    root.versionedRef = [
        await calculateHashOfObj(o1),
        await calculateHashOfObj(o2),
        await calculateHashOfObj(o3)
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
        results.push(await storeVersionedObject(oo));
    }

    return {
        blobs: [blobResult1, blobResult2],
        clobs: [clobResult1, clobResult2],
        objs: results
    };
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

    before(async () => {
        startLogger({types: ['error']});

        await init();

        const {blobs, clobs, objs} = await createTestObjects();

        expect(blobs.length).to.equal(2);
        expect(clobs.length).to.equal(2);
        expect(objs.length).to.equal(21);

        blobs.forEach((res, idx) => {
            testObjsByName.set('blob' + String(idx), [
                {
                    hash: res.hash,
                    idHash: undefined
                }
            ]);
            testObjsByHash.set(res.hash, 'blob' + String(idx));
        });

        clobs.forEach((res, idx) => {
            testObjsByName.set('clob' + String(idx), [
                {
                    hash: res.hash,
                    idHash: undefined
                }
            ]);
            testObjsByHash.set(res.hash, 'clob' + String(idx));
        });

        objs.forEach(res => {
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

    after(async () => {
        await closeAndDeleteCurrentInstance();
        stopLogger();
    });

    it('Should ignore duplicates and not iterate past ID links', async () => {
        const rootIdHash = await calculateIdHashOfObj({
            $type$: 'OneTest$VersionedReferenceTest',
            name: 'root'
        });
        const rootHash = await getNthVersionMapHash(rootIdHash);

        const sequence: Array<[SHA256Hash<HashTypes> | SHA256IdHash, Array<undefined | string>]> =
            [];

        const status1 = await iterateGraphFromObjectBottomUp(
            rootHash,
            o => {
                sequence.push([o.hash, o.path.map(h => getNameFromHash(h))]);

                // Test that all dependencies - excl. ID reference dependencies - have already
                // been seen. We can make no such guarantee for ID references since they may
                // create loops back to a higher level object.
                if (o.type === 'obj' || o.type === 'id') {
                    for (const h of o.links.references) {
                        expect(sequence.findIndex(item => item[0] === h)).to.be.above(-1);
                    }
                }
            },
            {
                idLinkIteration: ID_LINK_ITERATION.NONE
            }
        );

        expect(status1).to.be.true;

        // console.log(
        //     sequence
        //         .map(
        //             ([hash, path]) =>
        //                 `[${getNameFromHash(hash)}, [ ${path.map(s => String(s)).join(', ')}]]`
        //         )
        //         .join(',\n')
        // );

        // Parent: First object referencing it, see createTestObjects()
        expect(sequence.length).to.equal(20);

        expect(sequence.map(([hash, path]) => [hash, path])).to.deep.equal([
            [getHash('o111'), ['root', 'o1', 'o11']],
            [getHash('blob0'), ['root', 'o1', 'o11']],
            [getHash('blob1'), ['root', 'o1', 'o11']],
            [getHash('o11'), ['root', 'o1']],
            [getHash('o12'), ['root', 'o1']],
            [getHash('o1'), ['root']],
            [getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('clob0'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('clob1'), ['root', 'o2', 'o21', 'o211', 'o2111']],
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
    });

    it('Should ignore duplicates and use all versions of versioned objects', async () => {
        const rootIdHash = await calculateIdHashOfObj({
            $type$: 'OneTest$VersionedReferenceTest',
            name: 'root'
        });
        const rootHash = await getNthVersionMapHash(rootIdHash);

        const sequence: Array<[SHA256Hash<HashTypes> | SHA256IdHash, Array<undefined | string>]> =
            [];

        const status1 = await iterateGraphFromObjectBottomUp(
            rootHash,
            o => {
                sequence.push([o.hash, o.path.map(h => getNameFromHash(h))]);

                // Test that all dependencies - excl. ID reference dependencies - have already
                // been seen. We can make no such guarantee for ID references since they may
                // create loops back to a higher level object.
                if (o.type === 'obj' || o.type === 'id') {
                    for (const h of o.links.references) {
                        expect(sequence.findIndex(item => item[0] === h)).to.be.above(-1);
                    }
                }
            },
            {
                idLinkIteration: ID_LINK_ITERATION.ALL_VERSIONS
            }
        );

        expect(status1).to.be.true;

        // console.log(
        //     sequence
        //         .map(
        //             ([hash, path]) =>
        //                 `[${getNameFromHash(hash)}, [${path.map(s => String(s)).join(', ')}]]`
        //         )
        //         .join(',\n')
        // );

        // Parent: First object referencing it, see createTestObjects()
        expect(sequence.length).to.equal(25);
        expect(sequence.map(([hash, path]) => [hash, path])).to.deep.equal([
            [getHash('o111'), ['root', 'o1', 'o11']],
            [getHash('blob0'), ['root', 'o1', 'o11']],
            [getHash('blob1'), ['root', 'o1', 'o11']],
            [getHash('o11'), ['root', 'o1']],
            [getHash('o12'), ['root', 'o1']],
            [getHash('o1'), ['root']],
            [getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('clob0'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('clob1'), ['root', 'o2', 'o21', 'o211', 'o2111']],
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
    });

    it('Should ignore duplicates and use only the latest version of versioned objects', async () => {
        const idObj: OneTest$VersionedReferenceTest = {
            $type$: 'OneTest$VersionedReferenceTest',
            name: 'root'
        };
        const rootIdHash = await calculateIdHashOfObj(idObj);
        const rootHash = await getNthVersionMapHash(rootIdHash);

        const sequence: Array<[SHA256Hash<HashTypes> | SHA256IdHash, Array<undefined | string>]> =
            [];

        const status1 = await iterateGraphFromObjectBottomUp(
            rootHash,
            ({hash, path}) => {
                sequence.push([hash, path.map(h => getNameFromHash(h))]);
            },
            {
                idLinkIteration: ID_LINK_ITERATION.LATEST_VERSION
            }
        );

        expect(status1).to.be.true;

        // Missing from the 21 total: the first version of "0311" and "o3113-semiOrphan" only
        // linked from that version

        // console.log(
        //     sequence
        //         .map(
        //             ([hash, path]) =>
        //                 `[${getNameFromHash(hash)}, [${path.map(s => String(s)).join(', ')}]]`
        //         )
        //         .join(',\n')
        // );

        expect(sequence.length).to.equal(23);
        expect(sequence).to.deep.equal([
            [getHash('o111'), ['root', 'o1', 'o11']],
            [getHash('blob0'), ['root', 'o1', 'o11']],
            [getHash('blob1'), ['root', 'o1', 'o11']],
            [getHash('o11'), ['root', 'o1']],
            [getHash('o12'), ['root', 'o1']],
            [getHash('o1'), ['root']],
            [getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('clob0'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('clob1'), ['root', 'o2', 'o21', 'o211', 'o2111']],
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
    });

    it('Should ignore duplicates and iterate over ID objects', async () => {
        const idObj: OneTest$VersionedReferenceTest = {
            $type$: 'OneTest$VersionedReferenceTest',
            name: 'root'
        };
        const rootIdHash = await calculateIdHashOfObj(idObj);
        const rootHash = await getNthVersionMapHash(rootIdHash);

        const sequence: Array<
            [string, SHA256Hash<HashTypes> | SHA256IdHash, Array<undefined | string>]
        > = [];

        const status1 = await iterateGraphFromObjectBottomUp(
            rootHash,
            ({type, hash, path}) => {
                sequence.push([type, hash, path.map(h => getNameFromHash(h))]);
            },
            {
                idLinkIteration: ID_LINK_ITERATION.ID_OBJECT
            }
        );

        expect(status1).to.be.true;

        // Missing from the 21 total: the first version of "0311" and "o3113-semiOrphan" only
        // linked from that version

        // console.log(
        //     sequence
        //         .map(
        //             ([type, hash, path]) =>
        //                 `[${type}, ${getNameFromHash(hash)}, [${path
        //                     .map(s => String(s))
        //                     .join(', ')}]]`
        //         )
        //         .join(',\n')
        // );

        expect(sequence.length).to.equal(24);
        expect(sequence).to.deep.equal([
            ['obj', getHash('o111'), ['root', 'o1', 'o11']],
            ['id', getIdHash('o1'), ['root', 'o1', 'o11']],
            ['blob', getHash('blob0'), ['root', 'o1', 'o11']],
            ['blob', getHash('blob1'), ['root', 'o1', 'o11']],
            ['obj', getHash('o11'), ['root', 'o1']],
            ['obj', getHash('o12'), ['root', 'o1']],
            ['obj', getHash('o1'), ['root']],
            ['obj', getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            ['id', getIdHash('o2111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            ['clob', getHash('clob0'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            ['clob', getHash('clob1'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            ['obj', getHash('o2111'), ['root', 'o2', 'o21', 'o211']],
            ['obj', getHash('o211'), ['root', 'o2', 'o21']],
            ['obj', getHash('o21'), ['root', 'o2']],
            ['obj', getHash('o22'), ['root', 'o2']],
            ['id', getIdHash('o21111'), ['root', 'o2', 'o23']],
            ['obj', getHash('o23'), ['root', 'o2']],
            ['obj', getHash('o24'), ['root', 'o2']],
            ['obj', getHash('o2'), ['root']],
            ['obj', getHash('o312'), ['root', 'o3', 'o31']],
            ['id', getIdHash('o311'), ['root', 'o3', 'o31']],
            ['obj', getHash('o31'), ['root', 'o3']],
            ['obj', getHash('o3'), ['root']],
            ['obj', getHash('root'), []]
        ]);
    });

    it('Should stop iteration with rejection when the callback function throws', async () => {
        const idObj: OneTest$VersionedReferenceTest = {
            $type$: 'OneTest$VersionedReferenceTest',
            name: 'root'
        };
        const rootIdHash = await calculateIdHashOfObj(idObj);
        const rootHash = await getNthVersionMapHash(rootIdHash);

        const sequence: Array<[string, Array<undefined | string>]> = [];
        let status;

        try {
            let count = 0;
            status = await iterateGraphFromObjectBottomUp(
                rootHash,
                ({hash, path}) => {
                    if (count === 10) {
                        throw new Error('Stop after 10 iterations');
                    }

                    sequence.push([hash, path.map(h => getNameFromHash(h))]);
                    count += 1;
                },
                {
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
        //     sequence
        //         .map(
        //             ([hash, path]) =>
        //                 `[${getNameFromHash(hash)}, [${path.map(s => String(s)).join(', ')}]]`
        //         )
        //         .join(',\n')
        // );

        expect(sequence.length).to.equal(10);
        expect(sequence).to.deep.equal([
            [getHash('o111'), ['root', 'o1', 'o11']],
            [getHash('blob0'), ['root', 'o1', 'o11']],
            [getHash('blob1'), ['root', 'o1', 'o11']],
            [getHash('o11'), ['root', 'o1']],
            [getHash('o12'), ['root', 'o1']],
            [getHash('o1'), ['root']],
            [getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('clob0'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('clob1'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('o2111'), ['root', 'o2', 'o21', 'o211']]
        ]);
    });

    it('Should stop iteration without rejection using special Error name in callback', async () => {
        const idObj: OneTest$VersionedReferenceTest = {
            $type$: 'OneTest$VersionedReferenceTest',
            name: 'root'
        };
        const rootIdHash = await calculateIdHashOfObj(idObj);
        const rootHash = await getNthVersionMapHash(rootIdHash);

        const sequence: Array<[string, Array<undefined | string>]> = [];
        let status;

        try {
            let count = 0;
            status = await iterateGraphFromObjectBottomUp(
                rootHash,
                ({hash, path}) => {
                    if (count === 10) {
                        const err = new Error();
                        err.name = 'StopIteratorError';
                        throw err;
                    }

                    sequence.push([hash, path.map(h => getNameFromHash(h))]);
                    count += 1;
                },
                {
                    idLinkIteration: ID_LINK_ITERATION.LATEST_VERSION
                }
            );
        } catch (err) {
            expect(true, err).to.equal(false);
        }

        expect(status).to.be.false;

        // console.log(
        //     sequence
        //         .map(
        //             ([hash, path]) =>
        //                 `[${getNameFromHash(hash)}, [${path.map(s => String(s)).join(', ')}]]`
        //         )
        //         .join(',\n')
        // );

        expect(sequence.length).to.equal(10);
        expect(sequence).to.deep.equal([
            [getHash('o111'), ['root', 'o1', 'o11']],
            [getHash('blob0'), ['root', 'o1', 'o11']],
            [getHash('blob1'), ['root', 'o1', 'o11']],
            [getHash('o11'), ['root', 'o1']],
            [getHash('o12'), ['root', 'o1']],
            [getHash('o1'), ['root']],
            [getHash('o21111'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('clob0'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('clob1'), ['root', 'o2', 'o21', 'o211', 'o2111']],
            [getHash('o2111'), ['root', 'o2', 'o21', 'o211']]
        ]);
    });
});
