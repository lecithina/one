// @flow
'use strict';

/* eslint-disable no-console, arrow-parens */

/*::
import type {AnyObjectCreation} from '../lib/storage.js.flow';
import type {
    PersonObj,ReferenceObjUnion,OneUnversionedObjectTypes,OneVersionedObjectTypes
} from '../lib/object-recipes.js.flow';
 */

const chai = require('chai');
const expect = chai.expect;

const MicrodataExploder = require('../lib/microdata-exploder.js');
const ObjectToMicrodata = require('../lib/object-to-microdata.js');
const Storage = require('../lib/storage.js');
const StorageTestInit = require('./_storage-helpers.js');

const createRefObj = (o/*: AnyObjectCreation*/)/*: ReferenceObjUnion*/ => ({
    type: 'Reference',
    hash: o.objHash,
    // $FlowExpectedError - idHash can be undefined
    id: o.idHash
});

// Shortcut to call the identity Plan module
const identity = {
    module: 'lib/identity',
    versionMapPolicy: {'Person': Storage.VERSION_UPDATES.NONE}
};

describe.skip('Microdata Exploder tests', () => {
    let person1, person2, person3,
        email, emailImploded,
        nascha, naschaImploded,
        mascha, wascha, sascha, tascha;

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
                    type: 'Email',
                    messageID: 'dummy-123.123@dummy.com',
                    from: [createRefObj(person1)],
                    to: [createRefObj(person1), createRefObj(person2), createRefObj(person3)],
                    date: 1438418318011,
                    subject: 'SUBJECT'
                },
                {
                    type: 'Email',
                    messageID: 'dummy-123.123@dummy.com',
                    from: [person1.obj],
                    to: [createRefObj(person1), person2.obj, person3.obj],
                    date: 1438418318011,
                    subject: 'SUBJECT'
                }
            );

            [mascha, wascha] = await Storage.createManyObjectsThroughPlan(
                identity,
                {type: 'Matryoschka', name: 'Mascha', child: []},
                {type: 'Matryoschka', name: 'Wascha', child: []}
            );

            [sascha] = await Storage.createManyObjectsThroughPlan(identity, {
                type: 'Matryoschka',
                name: 'Sascha',
                child: [createRefObj(mascha), createRefObj(wascha)]
            });

            [tascha] = await Storage.createManyObjectsThroughPlan(identity, {
                type: 'Matryoschka',
                name: 'Tascha',
                child: [createRefObj(sascha)]
            });

            [nascha, naschaImploded] = await Storage.createManyObjectsThroughPlan(
                identity,
                {type: 'Matryoschka', name: 'Nascha', child: [createRefObj(tascha)]},
                {
                    type: 'Matryoschka',
                    name: 'Nascha',
                    child: [
                        {
                            type: 'Matryoschka',
                            name: 'Tascha',
                            child: [
                                {
                                    type: 'Matryoschka',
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
    });

    it('should find all included objects in a ONE object', async () => {
        const exploded1 = await MicrodataExploder.findAllIncludedObjects(
            await Storage.getObjectAsMicrodata(emailImploded.objHash)
        );

        // expect(typeof o.start).to.equal('number');
        // expect(typeof o.end).to.equal('number');
        expect(exploded1).to.deep.equal([
            {
                itemprop: 'from',
                start: 106,
                end: 231,
                microdata: ObjectToMicrodata.convert(person1.obj),
                type: 'Person'
            },
            {
                itemprop: 'to',
                start: 231,
                end: 356,
                microdata: ObjectToMicrodata.convert(person2.obj),
                type: 'Person'
            },
            {
                itemprop: 'to',
                start: 356,
                end: 486,
                microdata: ObjectToMicrodata.convert(person3.obj),
                type: 'Person'
            }
        ]);

        const exploded2 = await MicrodataExploder.findAllIncludedObjects(
            await Storage.getObjectAsMicrodata(naschaImploded.objHash)
        );
        expect(exploded2).to.deep.equal([
            {
                itemprop: ['child'],
                start: 90,
                end: 546,
                microdata: ObjectToMicrodata.convert(tascha.obj),
                type: 'Matryoschka'
            },
            {
                itemprop: ['child', 'child'],
                start: 197,
                end: 539,
                microdata: ObjectToMicrodata.convert(sascha.obj),
                type: 'Matryoschka'
            },
            {
                itemprop: ['child', 'child', 'child'],
                start: 304,
                end: 418,
                microdata: ObjectToMicrodata.convert(mascha.obj),
                type: 'Matryoschka'
            },
            {
                itemprop: ['child', 'child', 'child'],
                start: 418,
                end: 532,
                microdata: ObjectToMicrodata.convert(wascha.obj),
                type: 'Matryoschka'
            }
        ]);
    });

    it('should explode an Email microdata ONE object', async () => {
        expect(
            await MicrodataExploder.explode(
                await Storage.getObjectAsMicrodata(emailImploded.objHash)
            )
        )
        .to.equal([]);
    });

    it('should explode an object AND recurse to to save included objects', async () => {
        expect(
            await MicrodataExploder.explode(
                await Storage.getObjectAsMicrodata(naschaImploded.objHash)
            )
        )
        .to.equal([]);
    });

    after(() => StorageTestInit.deleteTestDB());
});
