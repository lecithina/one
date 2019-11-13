/* eslint-disable no-await-in-loop, @typescript-eslint/no-var-requires,@typescript-eslint/ban-ts-ignore */

import {
    OneTest$Email,
    OneTest$IdPropNestedNames,
    OneTest$TestUnversioned,
    OneTest$TestVersioned,
    OneTest$VersionedReferenceTest,
    Instance,
    Person,
    SHA256Hash
} from '@OneCoreTypes';
import {expect} from 'chai';
import * as MicrodataToIdHash from '../lib/microdata-to-id-hash';
import {
    createManyObjectsThroughPurePlan,
    VERSION_UPDATES,
    WriteStorageApi,
    UnversionedObjectResult,
    VersionedObjectResult
} from '../lib/storage';

import * as CryptoHelpers from '../lib/system/crypto-helpers';
import * as ObjectUtils from '../lib/util/object';

import * as StorageTestInit from './_storage-helpers';

/**
 * @param {object} WriteStorage
 * @returns {Promise<Array<*>>}
 */
async function fn(WriteStorage: WriteStorageApi): Promise<any[]> {
    const p1 = await WriteStorage.storeUnversionedObject({
        type: 'Person',
        email: 'Asomeone@somewhere.org'
    });
    const p2 = await WriteStorage.storeUnversionedObject({
        type: 'Person',
        email: 'Bsomeother@someother.com'
    });
    const p3 = await WriteStorage.storeUnversionedObject({
        type: 'Person',
        email: 'Cyetanother@somewhereelse.com'
    });

    const v1 = await WriteStorage.storeVersionedObject({
        type: 'OneTest$Email',
        messageID: 'dummy-123.123@dummy.com',
        from: [p1.hash],
        to: [p2.hash, p3.hash],
        subject: 'Dummy email',
        date: 1438418318011
    });

    // This object has an ID property that is a reference
    const v2 = await WriteStorage.storeVersionedObject({
        type: 'Instance',
        name: 'Instance Name',
        owner: p1.hash,
        publicKey: 'pzFRt1223RFxRiM52bISwqb6k542fqmc+4Ec+IMaBj8=',
        publicSignKey: 'pzFRt1223RFxRiM52bISwqb6k542fqmc+4Ec+IMaBj8=',
        recipe: [],
        module: [],
        enabledReverseMapTypes: new Map()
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
        unversionedRef: [p1.hash, p2.hash, p3.hash]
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
    let testObjs: [
        UnversionedObjectResult<Person>,
        UnversionedObjectResult<Person>,
        UnversionedObjectResult<Person>,
        VersionedObjectResult<OneTest$Email>,
        VersionedObjectResult<Instance>,
        VersionedObjectResult<OneTest$TestVersioned>,
        VersionedObjectResult<OneTest$VersionedReferenceTest>,
        VersionedObjectResult<OneTest$IdPropNestedNames>,
        VersionedObjectResult<OneTest$IdPropNestedNames>,
        UnversionedObjectResult<OneTest$TestUnversioned>
    ];

    before(async () => {
        await StorageTestInit.init();

        const moduleCode = `'use strict;'
            module.exports.createObjects = ${fn.toString()}`;

        const codeCreationResult = await StorageTestInit.createCodeModule(
            'MicrodataToIdHashTestObjsCreation',
            moduleCode
        );

        expect(codeCreationResult.obj.type).to.equal('Module');
        expect(codeCreationResult.obj.name).to.equal('@module/MicrodataToIdHashTestObjsCreation');
        // @ts-ignore "requires" is not undefined
        expect(codeCreationResult.obj.requires.length).to.equal(0);
        expect(codeCreationResult.obj.code).to.equal(
            await CryptoHelpers.createCryptoHash(moduleCode)
        );

        testObjs = await createManyObjectsThroughPurePlan({
            module: '@module/MicrodataToIdHashTestObjsCreation',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE}
        });
    });

    it('should convert object microdata to ID representation and calculate the ID hash', async () => {
        const idHashOrig = [];
        const idHashToTest = [];

        // EXCLUDE the unversioned objects at the beginning and at the end of the array by
        // choosing the indices appropriately
        for (let i = 3; i < testObjs.length - 1; i++) {
            // WE CANNOT USE testObjs[i].idHash - storeVersionedObject uses the function being
            // tested!
            idHashOrig[i] = await ObjectUtils.calculateIdHashOfObj(testObjs[i].obj as any);

            // These are the hashes from the tested module
            idHashToTest[i] = await MicrodataToIdHash.calculateIdHash(
                testObjs[i].hash as SHA256Hash<any>
            );

            expect(idHashOrig[i]).to.equal(idHashToTest[i]);
        }
    });

    it('should return undefined for unversioned objects', async () => {
        const idHash1 = await MicrodataToIdHash.calculateIdHash(
            testObjs[testObjs.length - 1].hash as SHA256Hash<any>
        );
        expect(idHash1).to.be.undefined;
    });

    it('should throw an error when used on imploded objects', () => {
        const imploded = [
            '<span itemscope itemtype="http://refin.io/OneTest$IdPropIsReference">',
            // 1st ID property: must be ReferenceToId
            '<span itemprop="id1" itemscope itemtype="http://refin.io/Person">',
            '<span itemprop="email">Asomeone@somewhere.org</span>',
            '</span>',
            // // 2nd ID property: okay TODO See recipe, property is disabled
            // '<span itemprop="id2">',
            // '<a itemprop="inner" data-type="id" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">',
            // 'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184',
            // '</a>',
            // '</span>',
            '<span itemprop="data">Random data</span>',
            '<span itemprop="data">More random data</span>',
            '</span>'
        ].join('');

        // The last test object is an unversioned one
        try {
            MicrodataToIdHash.extractIdObject(imploded);
            expect(false, 'Function should have thrown an error').to.be.true;
        } catch (error) {
            expect(error, error).to.be.instanceof(Error);
            expect(error.message).to.include('M2IH-XID1: Did not find ID property "id1"');
        }
    });

    after(() => StorageTestInit.deleteTestDB());
});
