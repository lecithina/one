// @flow
'use strict';

/* eslint-disable no-await-in-loop */

/*::
import type {IteratorCbParam} from '../lib/object-graph-iterator.js.flow';
import type {Null} from '../lib/type-checks.js.flow';
import type {WriteStorageApi} from '../lib/storage.js.flow';
 */

const expect = require('chai').expect;

const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const MicrodataToIdHash = require('../lib/microdata-to-id-hash.js');
const ObjectUtils = require('../lib/util/object.js');
const Storage = require('../lib/storage.js');

const StorageTestInit = require('./_storage-helpers.js');

const fn = async function (WriteStorage/*: WriteStorageApi*/) {
    const v1 = await WriteStorage.storeVersionedObject({
        type: 'OneTest$Email',
        messageID: 'dummy-123.123@dummy.com',
        from: [
            {
                type: 'ReferenceToId',
                idHash: 'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184'
            }
        ],
        to: [
            {
                type: 'ReferenceToId',
                idHash: '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184'
            },
            {
                type: 'ReferenceToId',
                idHash: 'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208'
            }
        ],
        subject: 'Zwei Anhänge',
        date: 1438418318011,
        rawEmail: '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95',
        html: '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4',
        text: '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
        attachment: [
            '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71',
            'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
        ]
    });

    // This object has an ID property that is a reference
    const v2 = await WriteStorage.storeVersionedObject({
        type: 'Instance',
        name: 'Instance Name',
        ownerId: {
            type: 'ReferenceToId',
            // $FlowExpectedError - yes this is SHA256Hash
            idHash: '32d5c413d8513a9dbd2ea8e0fb07f16a2c82ae13ae52c441bf5a396867e34fd2'
        },
        recipe: [],
        module: []
    });

    // Tests an id property that is an array
    const v3 = await WriteStorage.storeVersionedObject({
        type: 'OneTest$TestVersioned',
        id: ['id item 1', 'id item 2', 'id item 3'],
        data: ['item 1', 'item 2', 'item 3']
    });

    const p1 = await WriteStorage.storeVersionedObject(
        {type: 'Person', email: 'Asomeone@somewhere.org'}
    );
    const p2 = await WriteStorage.storeVersionedObject(
        {type: 'Person', email: 'Bsomeother@someother.com'}
    );
    const p3 = await WriteStorage.storeVersionedObject(
        {type: 'Person', email: 'Cyetanother@somewhereelse.com'}
    );

    const r1 = await WriteStorage.storeVersionedObject({
            type: 'OneTest$VersionedReferenceTest',
            name: 'Test',
            versionedRef: [
                {
                    type: 'Reference',
                    hash: p1.objHash
                },
                {
                    type: 'Reference',
                    hash: p2.objHash
                },
                {
                    type: 'Reference',
                    hash: p3.objHash
                }
            ]
        }
    );

    const u1 = await WriteStorage.storeUnversionedObject({
        type: 'OneTest$TestUnversioned',
        data: ['Lorem ipsum...']
    });

    return [v1, v2, v3, p1, p2, p3, r1, u1];
};

describe('Microdata to JSON conversion tests', () => {
    let testObjs;

    before(async () => {
        await StorageTestInit.init();

        const moduleCode/*: string*/ = `'use strict;'
            module.exports.createObjects = ${fn.toString()}`;

        const codeCreationResult = await StorageTestInit.createCodeModule(
            'TestObjsCreation', moduleCode
        );

        expect(codeCreationResult.obj.type).to.equal('Module');
        expect(codeCreationResult.obj.name).to.equal('@module/TestObjsCreation');
        expect(codeCreationResult.obj.requires.length).to.equal(0);
        expect(codeCreationResult.obj.code).to.equal(
            await CryptoHelpers.createCryptoHash(moduleCode)
        );

        testObjs = await Storage.createManyObjectsThroughPlan(
            {
                module: '@module/TestObjsCreation',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
            }
        );
    });

    it(
        'should convert object microdata to ID representation and calculate the ID hash',
        async () => {
            const idHashOrig = [];
            const idHashToTest = [];

            for (let i = 0; i < 7; i++) {
                // This does not use the microdata-to-id-hash module, but converts to ID-microdata
                // directly from the Javascript object
                idHashOrig[i] = await ObjectUtils.calculateIdHashOfObj(testObjs[i].obj);

                // These are the hashes from the tested module
                idHashToTest[i] = await MicrodataToIdHash.getIdHash(testObjs[i].objHash);
            }

            expect(idHashToTest).to.deep.equal(idHashOrig);
        }
    );

    it('should return undefined for unversioned objects', async () => {
        const idHash1 = await MicrodataToIdHash.getIdHash(testObjs[7].objHash);
        expect(idHash1).to.be.undefined;
    });

    after(() => StorageTestInit.deleteTestDB());
});
