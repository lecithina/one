// @flow
'use strict';

/* eslint-disable no-console, arrow-parens */

/*::
import type {
    AnyObjectCreation,
    VersionedObjectCreation
} from '../lib/storage.js.flow';
import type {
    IdReferenceObj,
    OneVersionedObjectTypes,
    PersonObj,
    ReferenceObjUnion
} from '../lib/core-types.js.flow';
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

const createIdRefObj = (
    o/*: VersionedObjectCreation<OneVersionedObjectTypes>*/
)/*: IdReferenceObj*/ => ({
    type: 'Reference',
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
                    from: [createIdRefObj(person1)],
                    to: [createIdRefObj(person2), createIdRefObj(person3)],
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
                            name: 'Preordered nested Reference 1',
                            nestedReference1: [
                                createRefObj(person1), createRefObj(person2), createRefObj(person3)
                            ]
                        },
                        {
                            name: 'Preordered nested Reference 2',
                            nestedReference1: [
                                createRefObj(person3), createRefObj(person2), createRefObj(person1)
                            ]
                        }
                    ],
                    unorderedReferenceItem: [
                        {
                            name: 'Unordered nested Reference 1',
                            nestedReference2: [
                                createRefObj(person1), createRefObj(person2), createRefObj(person3)
                            ]
                        },
                        {
                            name: 'Unordered nested Reference 2',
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
        const microdata1/*: string */ = await Storage.getObjectAsMicrodata(email.objHash);
        const ref1 = MicrodataImploder.findAllReferenceHashes(microdata1);

        // expect(typeof o.start).to.equal('number');
        // expect(typeof o.end).to.equal('number');
        expect([...ref1.mapObj]).to.deep.equal([
            [
                'from',
                [
                    {start: 106, end: 273, reference: createIdRefObj(person1)}
                ]
            ],
            [
                'to',
                [
                    {start: 273, end: 438, reference: createIdRefObj(person2)},
                    {start: 438, end: 603, reference: createIdRefObj(person3)}
                ]
            ]
        ]);

        const microdata2/*: string */ = await Storage.getObjectAsMicrodata(nestedTestObj.objHash);
        const ref2 = MicrodataImploder.findAllReferenceHashes(microdata2);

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
                    {end: 1531, reference: createRefObj(person1), start: 1193},
                    {end: 1869, reference: createRefObj(person2), start: 1531},
                    {end: 2207, reference: createRefObj(person3), start: 1869},
                    {end: 2651, reference: createRefObj(person1), start: 2313},
                    {end: 2989, reference: createRefObj(person2), start: 2651},
                    {end: 3327, reference: createRefObj(person3), start: 2989}
                ]
            ],
            [
                'nestedReference2',
                [
                    {end: 3769, reference: createRefObj(person1), start: 3431},
                    {end: 4107, reference: createRefObj(person2), start: 3769},
                    {end: 4445, reference: createRefObj(person3), start: 4107},
                    {end: 4887, reference: createRefObj(person1), start: 4549},
                    {end: 5225, reference: createRefObj(person2), start: 4887},
                    {end: 5563, reference: createRefObj(person3), start: 5225}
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
        expect(
            (
                await MicrodataImploder.implode(email.objHash)
            )
            .replace(/ isIdLink itemscope /g, ' itemscope ')
        )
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
