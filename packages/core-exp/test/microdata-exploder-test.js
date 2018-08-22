// @flow
'use strict';

/* eslint-disable no-console, arrow-parens */

/*::
import type {
    AnyObjectCreation,
    UnversionedObjectCreation,
    VersionedObjectCreation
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
const ObjectHelpers = require('../lib/object-helpers.js');
const ObjectToMicrodata = require('../lib/object-to-microdata.js');
const Storage = require('../lib/storage.js');
const StoragePlan = require('../lib/storage-plan.js');

const sortedStringify = require('../lib/sorted-stringify.js').stringify;

const StorageTestInit = require('./_storage-helpers.js');

const createRefObj = (o/*: AnyObjectCreation*/)/*: ReferenceObj*/ => ({
    type: 'Reference',
    hash: o.objHash,
    // $FlowExpectedError - idHash can be undefined
    id: o.idHash
});

const createIdRefObj = (
    o/*: VersionedObjectCreation<OneVersionedObjectTypes>*/
)/*: ReferenceToIdObj*/ => ({
    type: 'ReferenceToId',
    id: o.idHash
});

// Shortcut to call the identity Plan module
const identity = {
    module: 'lib/identity',
    versionMapPolicy: {'Person': Storage.VERSION_UPDATES.NONE}
};

// STUB FUNCTION - in real code the module is expected to contain the code that obtains the
// microdata in the first place - otherwise we could have made the exploder into a Plan module
// if we wanted to allow it to be called to do nothing but explode an object. The Plan should
// encapsulate ALL code though, including the code that lead to the object.
const explode = function (WriteStorage, microdataOrObj/*: string | OneObjectTypes*/) {
    const m/*: string*/ = typeof microdataOrObj === 'string' ?
        microdataOrObj :
        ObjectToMicrodata.convert(microdataOrObj);

    return MicrodataExploder.explode(WriteStorage, m);
};

describe('Microdata Exploder tests', () => {
    let person1, person2, person3,
        email, emailImploded,
        nascha, naschaImploded,
        mascha, wascha, sascha, tascha,
        codeCreationResult,
        expectedPlanObjHash,
        expectedPlanEndObjHash;

    // For this test replace these storage functions so that we don't actually go
    // to storage. Replace the replacement with the original in after().
    // eslint-disable-next-line no-console
    before(async () => {
        try {
            await StorageTestInit.init();

            [person1, person2, person3] = await Storage.createManyObjectsThroughPlan(
                identity,
                // "A", "B", "C" as first letter is to set the alphabetic order when used in list
                // properties ordered by ONE after conversion to microdata
                {type: 'Person', email: 'A_someone@somewhere.org'},
                {type: 'Person', email: 'B_someother@someother.com'},
                {type: 'Person', email: 'C_yetanother@somewhereelse.com'}
            );

            [email, emailImploded] = await Storage.createManyObjectsThroughPlan(
                identity,
                {
                    type: 'OneTest$Email',
                    messageID: 'dummy-123.123@dummy.com',
                    from: [createIdRefObj(person1)],
                    to: [createIdRefObj(person1), createIdRefObj(person2), createIdRefObj(person3)],
                    date: 1438418318011,
                    subject: 'SUBJECT'
                },
                {
                    type: 'OneTest$Email',
                    messageID: 'dummy-123.123@dummy.com',
                    from: [person1.obj],
                    to: [person1.obj, person2.obj, person3.obj],
                    date: 1438418318011,
                    subject: 'SUBJECT'
                }
            );

            [mascha, wascha] = await Storage.createManyObjectsThroughPlan(
                identity,
                {type: 'OneTest$Matryoschka', name: 'Mascha', child: []},
                {type: 'OneTest$Matryoschka', name: 'Wascha', child: []}
            );

            [sascha] = await Storage.createManyObjectsThroughPlan(identity, {
                type: 'OneTest$Matryoschka',
                name: 'Sascha',
                child: [createRefObj(mascha), createRefObj(wascha)]
            });

            [tascha] = await Storage.createManyObjectsThroughPlan(identity, {
                type: 'OneTest$Matryoschka',
                name: 'Tascha',
                child: [createRefObj(sascha)]
            });

            [nascha, naschaImploded] = await Storage.createManyObjectsThroughPlan(
                identity,
                {type: 'OneTest$Matryoschka', name: 'Nascha', child: [createRefObj(tascha)]},
                {
                    type: 'OneTest$Matryoschka',
                    name: 'Nascha',
                    child: [
                        {
                            type: 'OneTest$Matryoschka',
                            name: 'Tascha',
                            child: [
                                {
                                    type: 'OneTest$Matryoschka',
                                    name: 'Sascha',
                                    child: [mascha.obj, wascha.obj]
                                }
                            ]
                        }
                    ]
                }
            );
        } catch (err) {
            console.log('Error during test initialization\n', err);
        }

        const moduleCode = '"use strict;"\n' +
            'const MicrodataExploder = require(\'lib/microdata-exploder.js\');\n' +
            'const ObjectToMicrodata = require(\'lib/object-to-microdata.js\');;\n' +
            'module.exports.createObjects = ' +
            await explode.toString();

        codeCreationResult = await StorageTestInit.createCodeModule(
            'ExplodeObj', moduleCode
        );
        expect(codeCreationResult.obj.type).to.equal('Module');
        expect(codeCreationResult.obj.name).to.equal('@module/ExplodeObj');
        expect(codeCreationResult.obj.requires).to.deep
        .equal(['lib/microdata-exploder.js', 'lib/object-to-microdata.js']);
        expect(codeCreationResult.obj.code).to.equal(
            await CryptoHelpers.createCryptoHash(moduleCode)
        );
    });

    it('should explode a OneTest$Email microdata ONE object', async () => {
        const planResults/*: VersionedObjectCreation<OneTest$EmailObj>*/ =
            await Storage.createSingleObjectThroughPlan(
                {
                    module: '@module/ExplodeObj',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
                },
                ObjectToMicrodata.convert(emailImploded.obj)
            );

        expect(planResults.obj).to.deep.equal(email.obj);

        const expectedPlanObj = {
            type: 'Plan',
            parameters: sortedStringify([ObjectToMicrodata.convert(emailImploded.obj)]),
            moduleName: '@module/ExplodeObj',
            moduleHash: {
                type: 'Reference',
                hash: codeCreationResult.objHash,
                id: codeCreationResult.idHash
            },
            namedDependency: ['lib/microdata-exploder', 'lib/object-to-microdata']
        };

        expectedPlanObjHash = await ObjectHelpers.calculateHashOfObj(expectedPlanObj);
        expectedPlanEndObjHash = await StoragePlan.calculatePlanEndHash(expectedPlanObjHash);

        const planEnd = await Storage.getObjectWithType(expectedPlanEndObjHash, 'PlanEnd');

        expect(planEnd.objectVersioned.length).to.equal(5);
        expect(planEnd.objectUnversioned.length).to.equal(0);
        expect(planEnd.clob.length).to.equal(0);
        expect(planEnd.blob.length).to.equal(0);

        // console.log(JSON.stringify(planEnd, null, 4));
    });

    it('should explode an object AND recurse to to save included objects', async () => {
        const planResults/*: UnversionedObjectCreation<any>*/ = await Storage.createSingleObjectThroughPlan(
            {
                module: '@module/ExplodeObj',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
            },
            ObjectToMicrodata.convert(naschaImploded.obj)
        );

        expect(planResults.obj).to.deep.equal(nascha.obj);

        const expectedPlanObj = {
            type: 'Plan',
            parameters: sortedStringify([ObjectToMicrodata.convert(naschaImploded.obj)]),
            moduleName: '@module/ExplodeObj',
            moduleHash: {
                type: 'Reference',
                hash: codeCreationResult.objHash,
                id: codeCreationResult.idHash
            },
            namedDependency: ['lib/microdata-exploder', 'lib/object-to-microdata']
        };

        expectedPlanObjHash = await ObjectHelpers.calculateHashOfObj(expectedPlanObj);
        expectedPlanEndObjHash = await StoragePlan.calculatePlanEndHash(expectedPlanObjHash);

        const planEnd = await Storage.getObjectWithType(expectedPlanEndObjHash, 'PlanEnd');

        expect(planEnd.objectVersioned.length).to.equal(0);
        expect(planEnd.objectUnversioned.length).to.equal(5);
        expect(planEnd.clob.length).to.equal(0);
        expect(planEnd.blob.length).to.equal(0);

        // console.log(JSON.stringify(planEnd, null, 4));
    });

    after(() => StorageTestInit.deleteTestDB());
});
