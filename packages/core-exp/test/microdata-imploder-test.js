// @flow
'use strict';

/* eslint-disable no-console, arrow-parens */

/*::
import type {AnyObjectCreation} from '../lib/storage.js.flow';
import type {PersonObj,ReferenceObjUnion} from '../lib/object-recipes.js.flow';
 */

const chai = require('chai');
const expect = chai.expect;

const MicrodataImploder = require('../lib/microdata-imploder.js');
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

// Overwrite the storage method so that the test does not actually store anything.
describe('Microdata Imploder tests', () => {
    let person1,
        person2,
        person3,
        email,
        emailImploded,
        nascha,
        naschaImploded,
        mascha,
        wascha,
        sascha,
        tascha,
        nestedTestObj;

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
                {type: 'Person', email: 'Asomeone@somewhere.org'},
                {type: 'Person', email: 'Bsomeother@someother.com'},
                {type: 'Person', email: 'Cyetanother@somewhereelse.com'}
            );

            [email, emailImploded] = await Storage.createManyObjectsThroughPlan(
                identity,
                {
                    type: 'Email',
                    messageID: 'dummy-123.123@dummy.com',
                    from: [createRefObj(person1)],
                    to: [createRefObj(person2), createRefObj(person3)],
                    date: 1438418318011,
                    subject: 'UNIQUE SUBJECT MAKES THIS FILE UNIQUE 455a95dae395c5ac4350c587197774fa77046f',
                    html: '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4',
                    text: '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    attachment: [
                        '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71',
                        'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
                    ],
                    rawEmail: '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95'
                },
                {
                    type: 'Email',
                    messageID: 'dummy-123.123@dummy.com',
                    from: [person1.obj],
                    to: [person2.obj, person3.obj],
                    date: 1438418318011,
                    subject: 'UNIQUE SUBJECT MAKES THIS FILE UNIQUE 455a95dae395c5ac4350c587197774fa77046f',
                    html: '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4',
                    text: '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    attachment: [
                        '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71',
                        'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
                    ],
                    rawEmail: '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95'
                }
            );

            const maschaObj = {type: 'Matryoschka', name: 'Mascha'};
            const waschaObj = {type: 'Matryoschka', name: 'Wascha'};
            [mascha, wascha] = await Storage.createManyObjectsThroughPlan(
                identity,
                maschaObj, waschaObj
            );

            const saschaObj = {
                type: 'Matryoschka',
                name: 'Sascha',
                child: [createRefObj(mascha), createRefObj(wascha)]
            };
            [sascha] = await Storage.createManyObjectsThroughPlan(identity, saschaObj);

            const taschaObj = {
                type: 'Matryoschka',
                name: 'Tascha',
                child: [createRefObj(sascha)]
            };
            [tascha] = await Storage.createManyObjectsThroughPlan(identity, taschaObj);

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
                                    child: [maschaObj, waschaObj]
                                }
                            ]
                        }
                    ]
                }
            );

            [nestedTestObj] = await Storage.createManyObjectsThroughPlan(
                identity,
                {
                    type: 'NestedReferenceTest',
                    name: 'Top Level',
                    reference: [
                        createRefObj(person1), createRefObj(person2), createRefObj(person3)
                    ],
                    preorderedReferenceItem: [
                        {
                            preorderedRefName: 'Preordered nested Reference 1',
                            nestedReference1: [
                                createRefObj(person1), createRefObj(person2), createRefObj(person3)
                            ]
                        },
                        {
                            preorderedRefName: 'Preordered nested Reference 2',
                            nestedReference1: [
                                createRefObj(person3), createRefObj(person2), createRefObj(person1)
                            ]
                        }
                    ],
                    unorderedReferenceItem: [
                        {
                            unorderedRefName: 'Unordered nested Reference 1',
                            nestedReference2: [
                                createRefObj(person1), createRefObj(person2), createRefObj(person3)
                            ]
                        },
                        {
                            unorderedRefName: 'Unordered nested Reference 2',
                            nestedReference2: [
                                createRefObj(person3), createRefObj(person2), createRefObj(person1)
                            ]
                        }
                    ]
                }
            );

        } catch (err) {
            console.log('Error during test initialization\n', err);
        }
    });

    it('should find all Reference objects in a nested ONE object', async () => {
        const ref1 = MicrodataImploder.findAllReferenceHashes(
            await Storage.getObjectAsMicrodata(email.objHash)
        );

        // expect(typeof o.start).to.equal('number');
        // expect(typeof o.end).to.equal('number');
        expect([...ref1.mapObj]).to.deep.equal([
            [
                'from',
                [
                    {start: 106, end: 432, reference: createRefObj(person1)}
                ]
            ],
            [
                'to',
                [
                    {start: 432, end: 756, reference: createRefObj(person2)},
                    {start: 756, end: 1080, reference: createRefObj(person3)}
                ]
            ]
        ]);

        const ref2 = MicrodataImploder.findAllReferenceHashes(
            await Storage.getObjectAsMicrodata(nestedTestObj.objHash)
        );
        expect([...ref2.mapObj]).to.deep.equal([
            [
                'reference',
                [
                    {end: 432, reference: createRefObj(person1), start: 101},
                    {end: 763, reference: createRefObj(person2), start: 432},
                    {end: 1094, reference: createRefObj(person3), start: 763}
                ]
            ],
            [
                'nestedReference1',
                [
                    {end: 1544, reference: createRefObj(person1), start: 1206},
                    {end: 1882, reference: createRefObj(person2), start: 1544},
                    {end: 2220, reference: createRefObj(person3), start: 1882},
                    {end: 2677, reference: createRefObj(person1), start: 2339},
                    {end: 3015, reference: createRefObj(person2), start: 2677},
                    {end: 3353, reference: createRefObj(person3), start: 3015}
                ]
            ],
            [
                'nestedReference2',
                [
                    {end: 3807, reference: createRefObj(person1), start: 3469},
                    {end: 4145, reference: createRefObj(person2), start: 3807},
                    {end: 4483, reference: createRefObj(person3), start: 4145},
                    {end: 4937, reference: createRefObj(person1), start: 4599},
                    {end: 5275, reference: createRefObj(person2), start: 4937},
                    {end: 5613, reference: createRefObj(person3), start: 5275}
                ]
            ]
        ]);
    });

    it('should return unchanged an object that has no references', async () => {
        expect(
            await MicrodataImploder.implode(emailImploded.objHash)
        )
        .to.equal(
            ObjectToMicrodata.convert(emailImploded.obj)
        );

        expect(
            await MicrodataImploder.implode(naschaImploded.objHash)
        )
        .to.equal(
            ObjectToMicrodata.convert(naschaImploded.obj)
        );
    });

    it('should implode an Email microdata ONE object', async () => {
        expect(await MicrodataImploder.implode(email.objHash))
        .to.equal(ObjectToMicrodata.convert(emailImploded.obj));
    });

    it(
        'should implode an object AND recurse to include an object referenced by an included object',
        async () => {
            expect(await MicrodataImploder.implode(nascha.objHash))
            .to.equal(ObjectToMicrodata.convert(naschaImploded.obj));
        }
    );

    it('should return FileNotFound error if the given hash does not exist', async () => {
        try {
            await MicrodataImploder.implode(
                ('000000000000000000000000000000000fffffffffffffffffffffffffffffff'/*: any*/)
            );
            expect(false).to.equal(true);
        } catch (err) {
            expect(err.name).to.equal('FileNotFoundError');
            expect(err.file).to.equal(
                '000000000000000000000000000000000fffffffffffffffffffffffffffffff'
            );
        }
    });

    after(() => StorageTestInit.deleteTestDB());
});
