/* eslint-disable no-await-in-loop, @typescript-eslint/no-var-requires */

import {expect} from 'chai';
import * as MicrodataToIdHash from '../lib/microdata-to-id-hash';
import {createManyObjectsThroughPurePlan, VERSION_UPDATES, WriteStorageApi} from '../lib/storage';

import * as CryptoHelpers from '../lib/system/crypto-helpers';
import * as ObjectUtils from '../lib/util/object';

import * as StorageTestInit from './_storage-helpers';

/**
 * @param {object} WriteStorage
 * @returns {Promise<Array<*>>}
 */
async function fn(WriteStorage: WriteStorageApi): Promise<any[]> {
    const p1 = await WriteStorage.storeVersionedObject({
        type: 'Person',
        email: 'Asomeone@somewhere.org'
    });
    const p2 = await WriteStorage.storeVersionedObject({
        type: 'Person',
        email: 'Bsomeother@someother.com'
    });
    const p3 = await WriteStorage.storeVersionedObject({
        type: 'Person',
        email: 'Cyetanother@somewhereelse.com'
    });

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
                hash: p1.hash
            },
            {
                type: 'Reference',
                hash: p2.hash
            },
            {
                type: 'Reference',
                hash: p3.hash
            }
        ]
    });

    const nestedIdPropName1 = await WriteStorage.storeVersionedObject({
        type: 'OneTest$IdPropNestedNames',
        propertyName: ['something', 'something two'],
        otherName: 'something else',
        nested: [
            {
                nestedItem: 'foo',
                propertyName: 'name1'
            }
        ],
        thirdIdProp: ['nothing', 'more nothing']
    });

    const nestedIdPropName2 = await WriteStorage.storeVersionedObject({
        type: 'OneTest$IdPropNestedNames',
        propertyName: ['something'], // Only one item!
        otherName: 'something else',
        nested: [
            {
                nestedItem: 'foo',
                propertyName: 'name1'
            }
        ],
        thirdIdProp: ['nothing']
    });

    // THE LAST OBJECT is an unversioned object (causes error, the test relies on this position)
    const u1 = await WriteStorage.storeUnversionedObject({
        type: 'OneTest$TestUnversioned',
        data: ['Lorem ipsum...']
    });

    return [p1, p2, p3, v1, v2, v3, r1, nestedIdPropName1, nestedIdPropName2, u1];
}

describe('Microdata to ID-hash tests', () => {
    let testObjs: any;

    before(async () => {
        await StorageTestInit.init();

        const moduleCode = `'use strict;'
            module.exports.createObjects = ${fn.toString()}`;

        const codeCreationResult = await StorageTestInit.createCodeModule(
            'TestObjsCreation',
            moduleCode
        );

        expect(codeCreationResult.obj.type).to.equal('Module');
        expect(codeCreationResult.obj.name).to.equal('@module/TestObjsCreation');
        // @ts-ignore "requires" is not undefined
        expect(codeCreationResult.obj.requires.length).to.equal(0);
        expect(codeCreationResult.obj.code).to.deep.equal({
            type: 'ReferenceToClob',
            hash: await CryptoHelpers.createCryptoHash(moduleCode)
        });

        testObjs = await createManyObjectsThroughPurePlan({
            module: '@module/TestObjsCreation',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE}
        });
    });

    it('should convert object microdata to ID representation and calculate the ID hash', async () => {
        const idHashOrig = [];
        const idHashToTest = [];

        for (let i = 0; i < testObjs.length - 1; i++) {
            // This does not use the microdata-to-id-hash module, but converts to ID-microdata
            // directly from the Javascript object
            idHashOrig[i] = await ObjectUtils.calculateIdHashOfObj(testObjs[i].obj);

            // These are the hashes from the tested module
            idHashToTest[i] = await MicrodataToIdHash.calculateIdHash(testObjs[i].hash);
        }

        expect(idHashToTest).to.deep.equal(idHashOrig);
    });

    it('should return undefined for unversioned objects', async () => {
        const idHash1 = await MicrodataToIdHash.calculateIdHash(testObjs[testObjs.length - 1].hash);
        expect(idHash1).to.be.undefined;
    });

    // TODO Enable in "development" build, remove from "production" build (same as in the code)
    it.skip('should throw an error when used on imploded objects', async () => {
        const imploded = [
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://refin.io/OneTest$IdPropIsReference">',
            // 1st ID property: must be ReferenceToId
            '<span itemprop="id1" itemscope itemtype="http://refin.io/Person">',
            '<span itemprop="email">Asomeone@somewhere.org</span>',
            '</span>',
            // 2nd ID property: okay
            '<span itemprop="id2">',
            '<span itemprop="inner" itemscope itemtype="http://refin.io/Reference">',
            '<a itemprop="hash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">',
            'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184',
            '</a>',
            '</span>',
            '</span>',
            '<span itemprop="data">Random data</span>',
            '<span itemprop="data">More random data</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join('');

        // The last test object is an unversioned one
        try {
            await MicrodataToIdHash.extractIdObject(imploded);
            expect(false, 'Function should have thrown an error').to.be.true;
        } catch (error) {
            expect(error, error).to.be.instanceof(TypeError);
            expect(error.message).to.equal('Boo!');
        }
    });

    // TODO Enable in "development" build, remove from "production" build (same as in the code)
    it.skip('should throw an error when used on imploded objects with nested ID property', async () => {
        const imploded = [
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://refin.io/OneTest$IdPropIsReference">',
            // 1st ID property: okay
            '<span itemprop="id1" itemscope itemtype="http://refin.io/Reference">',
            '<a itemprop="hash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">',
            'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184',
            '</a>',
            '</span>',
            // 2nd ID property: nested inner property must be ReferenceToId
            '<span itemprop="id2">',
            '<span itemprop="inner" itemscope itemtype="http://refin.io/Person">',
            '<span itemprop="email">Asomeone@somewhere.org</span>',
            '</span>',
            '</span>',
            '<span itemprop="data">Random data</span>',
            '<span itemprop="data">More random data</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join('');

        // The last test object is an unversioned one
        try {
            await MicrodataToIdHash.extractIdObject(imploded);
            expect(false, 'Function should have thrown an error').to.be.true;
        } catch (error) {
            expect(error, error).to.be.instanceof(TypeError);
            expect(error.message).to.equal('Boo!');
        }
    });

    after(() => StorageTestInit.deleteTestDB());
});
