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
    // THE FIRST OBJECT  is an imploded object (the test relies on this position)
    const imploded = await WriteStorage.storeVersionedObject({
        type: 'OneTest$Email',
        messageID: 'dummy-123.123@dummy.com',
        from: [{type: 'Person', email: 'Asomeone@somewhere.org'}],
        to: [{type: 'Person', email: 'Bsomeother@someother.com'}],
        subject: 'Imploded dummy email',
        date: 1438424218122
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

    const v1 = await WriteStorage.storeVersionedObject({
        type: 'OneTest$Email',
        messageID: 'dummy-123.123@dummy.com',
        from: [
            {
                type: 'ReferenceToId',
                idHash: p1.idHash
            }
        ],
        to: [
            {
                type: 'ReferenceToId',
                idHash: p2.idHash
            },
            {
                type: 'ReferenceToId',
                idHash: p3.idHash
            }
        ],
        subject: 'Dummy email',
        date: 1438418318011
    });

    // This object has an ID property that is a reference
    const v2 = await WriteStorage.storeVersionedObject({
        type: 'Instance',
        name: 'Instance Name',
        ownerId: {
            type: 'ReferenceToId',
            idHash: p1.idHash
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

    // THE LAST OBJECT is an unversioned object (causes error, the test relies on this position)
    const u1 = await WriteStorage.storeUnversionedObject({
        type: 'OneTest$TestUnversioned',
        data: ['Lorem ipsum...']
    });

    return [imploded, p1, p2, p3, v1, v2, v3, r1, u1];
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

            for (let i = 0; i < testObjs.length - 1; i++) {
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
        const idHash1 = await MicrodataToIdHash.getIdHash(testObjs[testObjs.length - 1].objHash);
        expect(idHash1).to.be.undefined;
    });

    it('should throw an error when used on imploded objects', async () => {
        // The last test object is an unversioned one
        try {
            await MicrodataToIdHash.getIdHash(testObjs[testObjs.length - 1].objHash);
            expect(false, 'Function should have thrown an error').to.be.true;
        } catch (error) {
            expect(error, error).to.be.instanceof(TypeError);
            expect(error.message).to.equal('Boo!');
        }
    });

    after(() => StorageTestInit.deleteTestDB());
});
