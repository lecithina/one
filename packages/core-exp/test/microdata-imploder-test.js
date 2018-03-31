// @flow
'use strict';

/* eslint-disable no-console, arrow-parens */

/*::
import type {ObjectCreation} from '../lib/storage.js.flow';
import type {PersonObj,ReferenceObjUnion} from '../lib/object-recipes.js.flow';
 */

const chai = require('chai');
const expect = chai.expect;

const MicrodataImploder = require('../lib/microdata-imploder.js');
const ObjectToMicrodata = require('../lib/object-to-microdata.js');
const Storage = require('../lib/storage.js');
const StorageTestInit = require('./_storage-helpers.js');

const createRefObj = (o/*: ObjectCreation<*,*>*/)/*: ReferenceObjUnion*/ => ({
    type: 'Reference',
    hash: o.objHash,
    // $FlowExpectedError - idHash can be undefined
    id: o.idHash
});

const versionMapPolicy = {'Person': Storage.VERSION_UPDATES.NONE};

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
        tascha;

    // For this test replace these storage functions so that we don't actually go
    // to storage. Replace the replacement with the original in after().
    // eslint-disable-next-line no-console
    before(async () => {
        try {
            await StorageTestInit.init();

            [person1, person2, person3] = await Storage.createManyObjectsThroughPlan(
                {module: 'lib/identity', versionMapPolicy},
                {type: 'Person', email: 'someone@somewhere.org'},
                {type: 'Person', email: 'someother@someother.com'},
                {type: 'Person', email: 'yetanother@somewhereelse.com'}
            );

            [email, emailImploded] = await Storage.createManyObjectsThroughPlan(
                {module: 'lib/identity', versionMapPolicy},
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

            [mascha, wascha] = await Storage.createManyObjectsThroughPlan(
                {module: 'lib/identity', versionMapPolicy},
                {type: 'Matryoschka', name: 'Mascha'},
                {type: 'Matryoschka', name: 'Wascha'}
            );

            [sascha] = await Storage.createManyObjectsThroughPlan(
                {module: 'lib/identity', versionMapPolicy},
                {
                    type: 'Matryoschka',
                    name: 'Sascha',
                    child: [createRefObj(mascha), createRefObj(wascha)]
                }
            );

            [tascha] = await Storage.createManyObjectsThroughPlan(
                {module: 'lib/identity', versionMapPolicy},
                {
                    type: 'Matryoschka',
                    name: 'Tascha',
                    child: [createRefObj(sascha)]
                }
            );

            [nascha, naschaImploded] = await Storage.createManyObjectsThroughPlan(
                {module: 'lib/identity', versionMapPolicy},
                {
                    type: 'Matryoschka',
                    name: 'Nascha',
                    child: [createRefObj(tascha)]
                },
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
                                    child: [
                                        {type: 'Matryoschka', name: 'Mascha'},
                                        {type: 'Matryoschka', name: 'Wascha'}
                                    ]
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

    it('should find all Reference objects in a nested ONE object', async () => {
        const microdata1 = await Storage.getObjectAsMicrodata(email.objHash);

        const references1 = [];

        for (const o of MicrodataImploder.findAllReferenceHashes(microdata1)) {
            expect(typeof o.start).to.equal('number');
            expect(typeof o.end).to.equal('number');
            references1.push(o.reference);
        }

        expect(references1).to.deep.equal([
            createRefObj(person1),
            createRefObj(person2),
            createRefObj(person3)
        ]);
    });

    it('should return unchanged an object that has no references', async () => {
        expect(
            await MicrodataImploder.implode(emailImploded.objHash)
        )
        .to.deep.equal(
            ObjectToMicrodata.convert(emailImploded.obj)
        );

        expect(
            await MicrodataImploder.implode(naschaImploded.objHash)
        )
        .to.deep.equal(
            ObjectToMicrodata.convert(naschaImploded.obj)
        );
    });

    it('should implode an Email microdata ONE object', async () => {
        expect(
            await MicrodataImploder.implode(email.objHash)
        ).to.deep.equal(
            ObjectToMicrodata.convert(emailImploded.obj)
        );
    });

    it(
        'should implode an object AND recurse to include an object referenced by an included object',
        async () => {
            expect(
                await MicrodataImploder.implode(nascha.objHash)
            )
            .to.deep.equal(
                ObjectToMicrodata.convert(naschaImploded.obj)
            );
        }
    );

    it('should return FileNotFound error if the given hash does not exist', async () => {
        try {
            await MicrodataImploder.implode(
                ('000000000000000000000000000000000fffffffffffffffffffffffffffffff': any)
            );
            expect(false).to.equal(true);
        } catch (err) {
            expect(err.name).to.equal('FileNotFoundError');
            expect(err.file).to
            .equal('000000000000000000000000000000000fffffffffffffffffffffffffffffff');
        }
    });

    after(() => StorageTestInit.deleteTestDB());
});
