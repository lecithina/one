// @flow
'use strict';

/* eslint-disable no-console, arrow-parens */

/*::
import type {
    AnyObjectCreation,
    VersionedObjectResult
} from '../lib/storage.js.flow';
import type {
    ReferenceToIdObj,
    OneVersionedObjectTypes,
    PersonObj,
    ReferenceObj
} from '../lib/core-types.js.flow';
 */

const chai = require('chai');
const expect = chai.expect;

const MicrodataImploder = require('../lib/microdata-imploder.js');
const {convertObjToMicrodata} = require('../lib/object-to-microdata.js');
const Storage = require('../lib/storage.js');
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

// Shortcut to call the identity Plan module
const identity = {
    module: '@one/identity',
    versionMapPolicy: {'Person': Storage.VERSION_UPDATES.NONE}
};

// Overwrite the storage method so that the test does not actually store anything.
describe('Microdata Imploder tests', () => {
    // const p1 = {type: 'Person', email: 'Asomeone@somewhere.org'};
    // const p2 = {type: 'Person', email: 'Bsomeother@someother.com'};
    // const p3 = {type: 'Person', email: 'Cyetanother@somewhereelse.com'};
    // const emailImplodedObj = {
    //     type: 'OneTest$Email',
    //     messageID: 'dummy-123.123@dummy.com',
    //     from: [p1],
    //     to: [p2, p3],
    //     date: 1438418318011,
    //     subject: 'UNIQUE SUBJECT MAKES THIS FILE UNIQUE 455a95dae395c5ac4350c587197774fa77046f',
    //     html: '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4',
    //     text: '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
    //     attachment: [
    //         '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71',
    //         'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
    //     ],
    //     rawEmail: '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95'
    // };
    const maschaObj = {type: 'OneTest$Matryoschka', name: 'Mascha'};
    const waschaObj = {type: 'OneTest$Matryoschka', name: 'Wascha'};
    // const naschaImplodedObj = {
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
    //                     child: [maschaObj,   waschaObj]
    //                 }
    //             ]
    //         }
    //     ]
    // };

    let person1, person2, person3, email, nascha, mascha, wascha, sascha, tascha, nestedTestObj;

    // For this test replace these storage functions so that we don't actually go
    // to storage. Replace the replacement with the original in after().
    // eslint-disable-next-line no-console
    before(async () => {
        try {
            await StorageTestInit.init();

            [person1, person2, person3] = await Storage.createManyObjectsThroughPurePlan(
                identity,
                // "A", "B", "C" as first letter is to set the alphabetic order when used in list
                // properties ordered by ONE after conversion to microdata
                {type: 'Person', email: 'Asomeone@somewhere.org'},
                {type: 'Person', email: 'Bsomeother@someother.com'},
                {type: 'Person', email: 'Cyetanother@somewhereelse.com'}
            );

            [email] = await Storage.createManyObjectsThroughPurePlan(
                identity,
                {
                    type: 'OneTest$Email',
                    messageID: 'dummy-123.123@dummy.com',
                    from: [createIdRefObj(person1)],
                    to: [createIdRefObj(person2), createIdRefObj(person3)],
                    date: 1438418318011,
                    subject: 'UNIQUE SUBJECT MAKES THIS FILE UNIQUE 455a95dae395c5ac4350c587197774fa77046f',
                    html: {
                        type: 'ReferenceToClob',
                        hash: '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4'
                    },
                    text: {
                        type: 'ReferenceToBlob',
                        hash: '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
                    },
                    attachment: [
                        {
                            type: 'ReferenceToBlob',
                            hash: '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71'
                        },
                        {
                            type: 'ReferenceToBlob',
                            hash: 'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
                        }
                    ],
                    rawEmail: {
                        type: 'ReferenceToBlob',
                        hash: '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95'
                    }
                }
            );

            [mascha, wascha] = await Storage.createManyObjectsThroughPurePlan(
                identity,
                maschaObj, waschaObj
            );

            const saschaObj = {
                type: 'OneTest$Matryoschka',
                name: 'Sascha',
                child: [createRefObj(mascha), createRefObj(wascha)]
            };
            [sascha] = await Storage.createManyObjectsThroughPurePlan(identity, saschaObj);

            const taschaObj = {
                type: 'OneTest$Matryoschka',
                name: 'Tascha',
                child: [createRefObj(sascha)]
            };
            [tascha] = await Storage.createManyObjectsThroughPurePlan(identity, taschaObj);

            [nascha] = await Storage.createManyObjectsThroughPurePlan(
                identity,
                {type: 'OneTest$Matryoschka', name: 'Nascha', child: [createRefObj(tascha)]}
            );

            [nestedTestObj] = await Storage.createManyObjectsThroughPurePlan(
                identity,
                {
                    type: 'OneTest$NestedReferenceTest',
                    name: 'Top Level',
                    reference: [
                        createRefObj(person1), createRefObj(person2), createRefObj(person3)
                    ],
                    preorderedReferenceItem: [
                        {
                            // SUB-TEST: Same name as a property in the parent layer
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
        const microdata1/*: string */ = await Storage.getObjectAsMicrodata(email.hash);
        const ref1 = MicrodataImploder.findAllReferenceHashes(microdata1);

        // expect(typeof o.start).to.equal('number');
        // expect(typeof o.end).to.equal('number');
        expect([...ref1.mapObj]).to.deep.equal([
            [
                'from',
                [
                    {start: 114, end: 289, reference: createIdRefObj(person1)}
                ]
            ],
            [
                'to',
                [
                    {start: 289, end: 462, reference: createIdRefObj(person2)},
                    {start: 462, end: 635, reference: createIdRefObj(person3)}
                ]
            ]
        ]);

        const microdata2/*: string */ = await Storage.getObjectAsMicrodata(nestedTestObj.hash);
        const ref2 = MicrodataImploder.findAllReferenceHashes(microdata2);

        expect([...ref2.mapObj]).to.deep.equal([
            [
                'reference',
                [
                    {end: 349, reference: createRefObj(person2), start: 109},
                    {end: 589, reference: createRefObj(person1), start: 349},
                    {end: 829, reference: createRefObj(person3), start: 589}
                ]
            ],
            [
                'nestedReference1',
                [
                    {end: 1175, reference: createRefObj(person2), start: 928},
                    {end: 1422, reference: createRefObj(person1), start: 1175},
                    {end: 1669, reference: createRefObj(person3), start: 1422},
                    {end: 2022, reference: createRefObj(person2), start: 1775},
                    {end: 2269, reference: createRefObj(person1), start: 2022},
                    {end: 2516, reference: createRefObj(person3), start: 2269}
                ]
            ],
            [
                'nestedReference2',
                [
                    {end: 2867, reference: createRefObj(person2), start: 2620},
                    {end: 3114, reference: createRefObj(person1), start: 2867},
                    {end: 3361, reference: createRefObj(person3), start: 3114},
                    {end: 3712, reference: createRefObj(person2), start: 3465},
                    {end: 3959, reference: createRefObj(person1), start: 3712},
                    {end: 4206, reference: createRefObj(person3), start: 3959}
                ]
            ]
        ]);
    });

    // it('should return unchanged an object that has no references', async () => {
    //     expect(
    //         await MicrodataImploder.implode(emailImplodedObj.hash)
    //     )
    //     .to.equal(
    //         convertObjToMicrodata(emailImplodedObj)
    //     );
    //
    //     expect(
    //         await MicrodataImploder.implode(naschaImplodedObj.hash)
    //     )
    //     .to.equal(
    //         convertObjToMicrodata(naschaImplodedObj)
    //     );
    // });

    it('should implode an OneTest$Email microdata ONE object', async () => {
        expect(
            await MicrodataImploder.implode(email.hash)
        )
        .to.equal(
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://refin.io/OneTest$Email">' +
                '<span itemprop="messageID">dummy-123.123@dummy.com</span>' +
                '<span itemprop="from" data-hash="' + person1.hash + '" data-id-hash="' + person1.idHash + '" itemscope itemtype="http://refin.io/Person">' +
                    '<span itemprop="email">Asomeone@somewhere.org</span>' +
                '</span>' +
                '<span itemprop="to" data-hash="' + person2.hash + '" data-id-hash="' + person2.idHash + '" itemscope itemtype="http://refin.io/Person">' +
                    '<span itemprop="email">Bsomeother@someother.com</span>' +
                '</span>' +
                '<span itemprop="to" data-hash="' + person3.hash + '" data-id-hash="' + person3.idHash + '" itemscope itemtype="http://refin.io/Person">' +
                    '<span itemprop="email">Cyetanother@somewhereelse.com</span>' +
                '</span>' +
                '<span itemprop="date">1438418318011</span>' +
                '<span itemprop="subject">' +
                    'UNIQUE SUBJECT MAKES THIS FILE UNIQUE 455a95dae395c5ac4350c587197774fa77046f' +
                '</span>' +
                '<span itemprop="html">' +
                    '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4' +
                '</span>' +
                '<span itemprop="text">' +
                    '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' +
                '</span>' +
                '<span itemprop="attachment">' +
                    '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71' +
                '</span>' +
                '<span itemprop="attachment">' +
                    'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965' +
                '</span>' +
                '<span itemprop="rawEmail">' +
                    '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' +
                '</span>' +
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        );
    });

    it(
        'should implode an object AND recurse to include an object referenced by an included object',
        async () => {
            expect(await MicrodataImploder.implode(nascha.hash))
            .to.equal(
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://refin.io/OneTest$Matryoschka">' +
                    '<span itemprop="name">Nascha</span>' +
                    '<span itemprop="child" data-hash="' + tascha.hash + '" itemscope itemtype="http://refin.io/OneTest$Matryoschka">' +
                        '<span itemprop="name">Tascha</span>' +
                        '<span itemprop="child" data-hash="' + sascha.hash + '" itemscope itemtype="http://refin.io/OneTest$Matryoschka">' +
                            '<span itemprop="name">Sascha</span>' +
                            [
                            '<span itemprop="child" data-hash="' + mascha.hash + '" itemscope itemtype="http://refin.io/OneTest$Matryoschka">' +
                                '<span itemprop="name">Mascha</span>' +
                            '</span>',
                            '<span itemprop="child" data-hash="' + wascha.hash + '" itemscope itemtype="http://refin.io/OneTest$Matryoschka">' +
                                '<span itemprop="name">Wascha</span>' +
                            '</span>'
                            ].sort().join('') +
                        '</span>' +
                    '</span>' +
                '</span>'
                /*eslint-enabled indent*/ // @formatter:on
            );
        }
    );

    it('should handle an object with nothing to implode', async () => {
        expect(await MicrodataImploder.implode(person1.hash))
        .to.equal(convertObjToMicrodata(person1.obj));
    });

    it('should return FileNotFound error if the given hash does not exist', async () => {
        try {
            await MicrodataImploder.implode(
                ('000000000000000000000000000000000fffffffffffffffffffffffffffffff'/*: any*/)
            );
            expect(false).to.equal(true);
        } catch (err) {
            expect(err.name).to.equal('FileNotFoundError');
            expect(err.message).to.equal(
                'File not found: ' +
                '000000000000000000000000000000000fffffffffffffffffffffffffffffff [objects]'
            );
        }
    });

    after(() => StorageTestInit.deleteTestDB());
});
