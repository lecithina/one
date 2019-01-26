// @flow
'use strict';

/* eslint-disable no-console, arrow-parens */

/*::
import type {
    AnyObjectCreation,
    UnversionedObjectResult,
    VersionedObjectResult
} from '../lib/storage.js.flow';
import type {
    ReferenceToIdObj,
    PersonObj,
    ReferenceObj,
    OneUnversionedObjectTypes,
    OneVersionedObjectTypes,
    OneObjectTypes
} from '../lib/core-types.js.flow';
*/

const chai = require('chai');
const expect = chai.expect;

const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const MicrodataExploder = require('../lib/microdata-exploder.js');
const ObjectUtils = require('../lib/util/object.js');
const Storage = require('../lib/storage.js');

const calculatePlanEndHash = require('../lib/plan-PlanEnd-hash.js').calculatePlanEndHash;
const sortedStringify = require('../lib/util/sorted-stringify.js').stringify;
const StorageTestInit = require('./_storage-helpers.js');

require('../lib/logger.js').start({includeInstanceName: true, types: ['error']});

const createRefObj = (o/*: AnyObjectCreation*/)/*: ReferenceObj*/ => ({
    type: 'Reference',
    hash: o.hash
});

const createIdRefObj = (
    o/*: VersionedObjectResult<OneVersionedObjectTypes>*/
)/*: ReferenceToIdObj*/ => ({
    type: 'ReferenceToId',
    idHash: o.idHash
});

// Plan options to call the "identity" Plan module that stores the given objects
const identity = {
    module: '@one/identity',
    versionMapPolicy: {'Person': Storage.VERSION_UPDATES.NONE}
};

/**
 * STUB FUNCTION - in real code the module is expected to contain the code that obtains the
 * microdata in the first place - otherwise we could have made the exploder into a Plan module
 * if we wanted to allow it to be called to do nothing but explode an object. The Plan should
 * encapsulate ALL code though, including the code that lead to the object.
 * @param {Object} WriteStorage
 * @param {string} microdata
 * @returns {string}
 */
function explode (WriteStorage, microdata/*: string*/) {
    return MicrodataExploder.explode(WriteStorage, microdata);
}

const createEmailImploded = (person1, person2, person3) =>
    /*eslint-disable indent*/ // @formatter:off
    '<span itemscope itemtype="http://refin.io/OneTest$Email">' +
        '<span itemprop="messageID">dummy-123.123@dummy.com</span>' +
        '<span itemprop="from" data-hash="' + person1.hash + '" data-id-hash="' + person1.idHash + '" itemscope itemtype="http://refin.io/Person">' +
            '<span itemprop="email">A_someone@somewhere.org</span>' +
        '</span>' +
        '<span itemprop="to" data-hash="' + person2.hash + '" data-id-hash="' + person2.idHash + '" itemscope itemtype="http://refin.io/Person">' +
            '<span itemprop="email">B_someother@someother.com</span>' +
        '</span>' +
        '<span itemprop="to" data-hash="' + person3.hash + '" data-id-hash="' + person3.idHash + '" itemscope itemtype="http://refin.io/Person">' +
            '<span itemprop="email">C_yetanother@somewhereelse.com</span>' +
        '</span>' +
        '<span itemprop="date">1438418318011</span>' +
        '<span itemprop="subject">' +
            'SUBJECT' +
        '</span>' +
    '</span>';
    /*eslint-enabled indent*/ // @formatter:on

const createNaschaImploded = (tascha, sascha, wascha, mascha) =>
    /*eslint-disable indent*/ // @formatter:off
    '<span itemscope itemtype="http://refin.io/OneTest$Matryoschka">' +
        '<span itemprop="name">Nascha</span>' +
        '<span itemprop="child" data-hash="' + tascha.hash + '" itemscope itemtype="http://refin.io/OneTest$Matryoschka">' +
            '<span itemprop="name">Tascha</span>' +
            '<span itemprop="child" data-hash="' + sascha.hash + '" itemscope itemtype="http://refin.io/OneTest$Matryoschka">' +
                '<span itemprop="name">Sascha</span>' +
                '<span itemprop="child" data-hash="' + wascha.hash + '" itemscope itemtype="http://refin.io/OneTest$Matryoschka">' +
                    '<span itemprop="name">Wascha</span>' +
                '</span>' +
                '<span itemprop="child" data-hash="' + mascha.hash + '" itemscope itemtype="http://refin.io/OneTest$Matryoschka">' +
                    '<span itemprop="name">Mascha</span>' +
                '</span>' +
            '</span>' +
        '</span>' +
    '</span>';
    /*eslint-enabled indent*/ // @formatter:on

describe('Microdata Exploder tests', () => {
    let person1, person2, person3,
        email, // emailImploded,
        nascha, // naschaImploded,
        mascha, wascha, sascha, tascha,
        codeCreationResult,
        expectedPlanObjHash,
        expectedPlanEndObjHash;

    // For this test replace these storage functions so that we don't actually go
    // to storage. Replace the replacement with the original in after().
    // eslint-disable-next-line no-console
    before(async () => {
        await StorageTestInit.init();

        [person1, person2, person3] = await Storage.createManyObjectsThroughPurePlan(
            identity,
            // "A", "B", "C" as first letter is to set the alphabetic order when used in list
            // properties ordered by ONE after conversion to microdata
            {type: 'Person', email: 'A_someone@somewhere.org'},
            {type: 'Person', email: 'B_someother@someother.com'},
            {type: 'Person', email: 'C_yetanother@somewhereelse.com'}
        );

        [email] = await Storage.createManyObjectsThroughPurePlan(
            identity,
            {
                type: 'OneTest$Email',
                messageID: 'dummy-123.123@dummy.com',
                from: [createIdRefObj(person1)],
                to: [createIdRefObj(person2), createIdRefObj(person3)],
                date: 1438418318011,
                subject: 'SUBJECT'
            }
            // {
            //     type: 'OneTest$Email',
            //     messageID: 'dummy-123.123@dummy.com',
            //     from: [person1.obj],
            //     to: [person1.obj, person2.obj, person3.obj],
            //     date: 1438418318011,
            //     subject: 'SUBJECT'
            // }
        );

        [mascha, wascha] = await Storage.createManyObjectsThroughPurePlan(
            identity,
            {type: 'OneTest$Matryoschka', name: 'Mascha', child: []},
            {type: 'OneTest$Matryoschka', name: 'Wascha', child: []}
        );

        [sascha] = await Storage.createManyObjectsThroughPurePlan(identity, {
            type: 'OneTest$Matryoschka',
            name: 'Sascha',
            child: [createRefObj(mascha), createRefObj(wascha)]
        });

        [tascha] = await Storage.createManyObjectsThroughPurePlan(identity, {
            type: 'OneTest$Matryoschka',
            name: 'Tascha',
            child: [createRefObj(sascha)]
        });

        [nascha] = await Storage.createManyObjectsThroughPurePlan(
            identity,
            {
                type: 'OneTest$Matryoschka',
                name: 'Nascha',
                child: [createRefObj(tascha)]
            }
            // {
            //     type: 'OneTest$Matryoschka',
            //     name: 'Nascha',
            //     child: [
            //         {
            //             type: 'OneTest$Matryoschka',
            //             name: 'Tascha',
            //             child: [
            //                 {
            //                     type: 'OneTest$Matryoschka',
            //                     name: 'Sascha',
            //                     child: [mascha.obj, wascha.obj]
            //                 }
            //             ]
            //         }
            //     ]
            // }
        );

        const moduleCode = '"use strict;"\n' +
            'const MicrodataExploder = require(\'@one/microdata-exploder.js\');\n' +
            'const ObjectToMicrodata = require(\'@one/object-to-microdata.js\');;\n' +
            'module.exports.createObjects = ' +
            await explode.toString();

        codeCreationResult = await StorageTestInit.createCodeModule(
            'ExplodeObj', moduleCode
        );
        expect(codeCreationResult.obj.type).to.equal('Module');
        expect(codeCreationResult.obj.name).to.equal('@module/ExplodeObj');
        expect(codeCreationResult.obj.requires).to.deep
        .equal(['@one/microdata-exploder.js', '@one/object-to-microdata.js']);
        expect(codeCreationResult.obj.code).to.equal(
            await CryptoHelpers.createCryptoHash(moduleCode)
        );
    });

    it('should explode a OneTest$Email microdata ONE object', async () => {
        const planResults/*: VersionedObjectResult<OneTest$EmailObj>*/ =
            await Storage.createSingleObjectThroughPurePlan(
                {
                    module: '@module/ExplodeObj',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
                },
                createEmailImploded(person1, person2, person3)
            );

        expect(planResults.obj).to.deep.equal(email.obj);

        const expectedPlanObj = {
            type: 'Plan',
            parameters: sortedStringify([createEmailImploded(person1, person2, person3)]),
            moduleName: '@module/ExplodeObj',
            moduleHash: {
                type: 'Reference',
                hash: codeCreationResult.hash
            },
            namedDependency: ['@one/microdata-exploder', '@one/object-to-microdata']
        };

        expectedPlanObjHash = await ObjectUtils.calculateHashOfObj(expectedPlanObj);
        expectedPlanEndObjHash = await calculatePlanEndHash(expectedPlanObjHash);

        const planEnd = await Storage.getObjectWithType(expectedPlanEndObjHash, 'PlanEnd');

        expect(planEnd.object.length).to.equal(4);
        expect(planEnd.clob.length).to.equal(0);
        expect(planEnd.blob.length).to.equal(0);

        // console.log(JSON.stringify(planEnd, null, 4));
    });

    it('should explode an object AND recurse to to save included objects', async () => {
        const planResults/*: UnversionedObjectResult<any>*/ = await Storage.createSingleObjectThroughPurePlan(
            {
                module: '@module/ExplodeObj',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
            },
            createNaschaImploded(tascha, sascha, wascha, mascha)
        );

        expect(planResults.obj).to.deep.equal(nascha.obj);

        const expectedPlanObj = {
            type: 'Plan',
            parameters: sortedStringify([createNaschaImploded(tascha, sascha, wascha, mascha)]),
            moduleName: '@module/ExplodeObj',
            moduleHash: {
                type: 'Reference',
                hash: codeCreationResult.hash
            },
            namedDependency: ['@one/microdata-exploder', '@one/object-to-microdata']
        };

        expectedPlanObjHash = await ObjectUtils.calculateHashOfObj(expectedPlanObj);
        expectedPlanEndObjHash = await calculatePlanEndHash(expectedPlanObjHash);

        const planEnd = await Storage.getObjectWithType(expectedPlanEndObjHash, 'PlanEnd');

        expect(planEnd.object.length).to.equal(5);
        expect(planEnd.clob.length).to.equal(0);
        expect(planEnd.blob.length).to.equal(0);

        // console.log(JSON.stringify(planEnd, null, 4));
    });

    after(() => StorageTestInit.deleteTestDB());
});
