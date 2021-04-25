/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires */

import {expect} from 'chai';

import {start} from '../lib/logger';
import {Person} from '../lib/recipes';
import * as MicrodataImploder from '../lib/microdata-imploder';
import {convertObjToMicrodata, escapeForHtml} from '../lib/object-to-microdata';
import {
    createManyObjectsThroughPurePlan,
    getTextFile,
    UnversionedObjectResult,
    VERSION_UPDATES,
    VersionedObjectResult,
    WriteStorageApi
} from '../lib/storage';
import {readBlobAsBase64} from '../lib/storage-blob';
import {createCodeModule, deleteTestDB, init} from './_helpers';
import {
    OneTest$Email,
    OneTest$ImploderRecipe,
    OneTest$Matryoschka,
    OneTest$NestedReferenceTest
} from './_register-types';
import {SHA256Hash} from '../lib/util/type-checks';

start({includeInstanceName: true, types: ['error']});

// Shortcut to call the identity Plan module
const identity = {
    module: '@one/identity',
    versionMapPolicy: {Access: VERSION_UPDATES.NONE}
} as const;

const moduleCodeForImploderTestFileCreation =
    `
'use strict;'

module.exports.createObjects = ` +
    async function createTestObjects(WriteStorage: WriteStorageApi) {
        const clobResult = await WriteStorage.storeUTF8Clob(
            `
<h2>5.3 Somatosensory Neurons have Receptive Fields</h2>h2>

<p>Each subcortical somatosensory neuron responds to modality-specific stimuli applied to a specific
region of the body or face.</p>

<p>For example, an axon in the medial lemniscus (i.e., the fiber tract) that responds to tactile
stimulation of the right index finger pad will not respond to tactile stimulation of any other
area in the hand, body or face. The stimulated area producing the response is called the neuron’s
receptive field (Figure 5.3). The neuron’s receptive field can also be defined anatomically as
that area of the sense organ (i.e., skin, muscles or joints) innervated directly or indirectly by
the neuron. Consequently, a somatosensory neuron can be described to channel information about
stimulus location - as well as stimulus modality. Furthermore, the size of a neuron’s receptive
field is related to the body area innervated/represented. The receptive fields of neurons
innervating/representing the finger pads, lips, and tongue are the smallest, whereas those of
neurons innervating/representing the shoulders, back and legs are the largest. For greater
accuracy in locating the point of stimulus contact or movement, smaller cutaneous receptive fields
are required. For fine motor control, as in playing the piano or speaking, small proprioceptive
receptive fields are required.</p>

`.repeat(4)
        );

        const blob1Stream = WriteStorage.createFileWriteStream();
        blob1Stream.promise.catch(err => console.log(err));

        for (let i = 0; i < 10; i++) {
            const uint8Array = new Uint8Array(64 * 1002);

            for (let j = 0; j < uint8Array.byteLength; j++) {
                uint8Array[j] = (i * j) % 255;
            }

            blob1Stream.write(uint8Array.buffer);
        }

        const blob1Result = await blob1Stream.end();

        const blob2Stream = WriteStorage.createFileWriteStream();
        blob2Stream.promise.catch(err => console.log(err));

        const uint8Array = new Uint8Array(256);

        for (let j = 0; j < uint8Array.byteLength; j++) {
            uint8Array[j] = j % 255;
        }

        blob2Stream.write(uint8Array.buffer);

        const blob2Result = await blob2Stream.end();

        const objCreationResults = [];

        for (const p of [
            {$type$: 'Person', email: 'Asomeone@somewhere.org'},
            {$type$: 'Person', email: 'Bsomeother@someother.com'},
            {$type$: 'Person', email: 'Cyetanother@somewhereelse.com'}
        ] as const) {
            objCreationResults.push(
                // eslint-disable-next-line no-await-in-loop
                await WriteStorage.storeVersionedObject(p)
            );
        }

        objCreationResults.push(
            await WriteStorage.storeVersionedObject({
                $type$: 'OneTest$Email',
                messageID: 'dummy-123.123@dummy.com',
                from: [objCreationResults[0].idHash],
                to: [objCreationResults[1].idHash, objCreationResults[2].idHash],
                date: 1438418318011,
                subject:
                    'UNIQUE SUBJECT MAKES THIS FILE UNIQUE 455a95dae395c5ac4350c587197774fa77046f',
                html: clobResult.hash,
                attachment: [blob1Result.hash, blob2Result.hash]
            })
        );

        const imploderTestPersonResult = await WriteStorage.storeVersionedObject({
            $type$: 'Person',
            email: 'imploder@test.com'
        });

        objCreationResults.push(
            await WriteStorage.storeUnversionedObject({
                $type$: 'OneTest$ImploderRecipe',
                prop1: 'foobar',
                nestedObject: [
                    {
                        nestedProp1: 'barfoo',
                        nestedReference: imploderTestPersonResult.hash
                    }
                ]
            })
        );

        return objCreationResults;
    }.toString();

// Overwrite the storage method so that the test does not actually store anything.
describe('Microdata Imploder tests', () => {
    // const p1 = {$type$: 'Person', email: 'Asomeone@somewhere.org'};
    // const p2 = {$type$: 'Person', email: 'Bsomeother@someother.com'};
    // const p3 = {$type$: 'Person', email: 'Cyetanother@somewhereelse.com'};
    // const emailImplodedObj = {
    //     $type$: 'OneTest$Email',
    //     messageID: 'dummy-123.123@dummy.com',
    //     from: [p1],
    //     to: [p2, p3],
    //     date: 1438418318011,
    //     subject: 'UNIQUE SUBJECT MAKES THIS FILE UNIQUE 455a95dae395c5ac4350c587197774fa77046f',
    //     attachment: [
    //         '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71',
    //         'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
    //     ],
    // };
    const maschaObj = {$type$: 'OneTest$Matryoschka', name: 'Mascha'};
    const waschaObj = {$type$: 'OneTest$Matryoschka', name: 'Wascha'};
    // const naschaImplodedObj = {
    //     $type$: 'OneTest$Matryoschka',
    //     name: 'Nascha',
    //     child: [
    //         {
    //             $type$: 'OneTest$Matryoschka',
    //             name: 'Tascha',
    //             child: [
    //                 {
    //                     $type$: 'OneTest$Matryoschka',
    //                     name: 'Sascha',
    //                     child: [maschaObj,   waschaObj]
    //                 }
    //             ]
    //         }
    //     ]
    // };

    let person1: VersionedObjectResult<Person>,
        person2: VersionedObjectResult<Person>,
        person3: VersionedObjectResult<Person>,
        email: VersionedObjectResult<OneTest$Email>,
        imploder: UnversionedObjectResult<OneTest$ImploderRecipe>,
        nascha: UnversionedObjectResult<OneTest$Matryoschka>,
        mascha: UnversionedObjectResult<OneTest$Matryoschka>,
        wascha: UnversionedObjectResult<OneTest$Matryoschka>,
        sascha: UnversionedObjectResult<OneTest$Matryoschka>,
        tascha: UnversionedObjectResult<OneTest$Matryoschka>,
        nestedTestObj: UnversionedObjectResult<OneTest$NestedReferenceTest>;

    // For this test replace these storage functions so that we don't actually go
    // to storage. Replace the replacement with the original in after().
    // eslint-disable-next-line no-console
    before(async () => {
        await init();

        await createCodeModule('ImploderTestFileCreation', moduleCodeForImploderTestFileCreation);

        [person1, person2, person3, email, imploder] = await createManyObjectsThroughPurePlan({
            module: '@module/ImploderTestFileCreation',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE}
        });

        [mascha, wascha] = await createManyObjectsThroughPurePlan(identity, maschaObj, waschaObj);

        const saschaObj = {
            $type$: 'OneTest$Matryoschka',
            name: 'Sascha',
            child: [mascha.hash, wascha.hash]
        };
        [sascha] = await createManyObjectsThroughPurePlan(identity, saschaObj);

        const taschaObj = {
            $type$: 'OneTest$Matryoschka',
            name: 'Tascha',
            child: [sascha.hash]
        };
        [tascha] = await createManyObjectsThroughPurePlan(identity, taschaObj);

        [nascha] = await createManyObjectsThroughPurePlan(identity, {
            $type$: 'OneTest$Matryoschka',
            name: 'Nascha',
            child: [tascha.hash]
        });

        [nestedTestObj] = await createManyObjectsThroughPurePlan(identity, {
            $type$: 'OneTest$NestedReferenceTest',
            name: 'Top Level',
            reference: [person1.hash, person2.hash, person3.hash],
            preorderedReferenceItem: [
                {
                    // SUB-TEST: Same name as a property in the parent layer
                    name: 'Preordered nested Reference 1',
                    nestedReference1: [person1.hash, person2.hash, person3.hash]
                },
                {
                    name: 'Preordered nested Reference 2',
                    nestedReference1: [person3.hash, person2.hash, person1.hash]
                }
            ],
            unorderedReferenceItem: [
                {
                    name: 'Unordered nested Reference 1',
                    nestedReference2: [person1.hash, person2.hash, person3.hash]
                },
                {
                    name: 'Unordered nested Reference 2',
                    nestedReference2: [person3.hash, person2.hash, person1.hash]
                }
            ]
        });
    });

    it('should find all Reference objects in a nested ONE object', async () => {
        const microdata1 = await getTextFile(email.hash);
        const ref1 = MicrodataImploder.findAllReferenceHashes(microdata1);

        if (email.obj.attachment === undefined) {
            throw new Error('no attachment');
        }

        if (email.obj.html === undefined) {
            throw new Error('no html');
        }

        // expect(typeof o.start).to.equal('number');
        // expect(typeof o.end).to.equal('number');
        expect([...ref1.mapObj]).to.deep.equal([
            ['from', [{start: 115, end: 289, hash: person1.idHash, hashLinkType: 'id'}]],
            [
                'to',
                [
                    {start: 289, end: 461, hash: person2.idHash, hashLinkType: 'id'},
                    {start: 461, end: 633, hash: person3.idHash, hashLinkType: 'id'}
                ]
            ],
            ['html', [{start: 783, end: 959, hash: email.obj.html, hashLinkType: 'clob'}]],
            [
                'attachment',
                [
                    {
                        start: 959,
                        end: 1141,
                        hash:
                            email.obj.attachment[0] < email.obj.attachment[1]
                                ? email.obj.attachment[0]
                                : email.obj.attachment[1],
                        hashLinkType: 'blob'
                    },
                    {
                        start: 1141,
                        end: 1323,
                        hash:
                            email.obj.attachment[0] > email.obj.attachment[1]
                                ? email.obj.attachment[0]
                                : email.obj.attachment[1],
                        hashLinkType: 'blob'
                    }
                ]
            ]
        ]);

        const microdata2 = await getTextFile(nestedTestObj.hash);
        const ref2 = MicrodataImploder.findAllReferenceHashes(microdata2);

        expect([...ref2.mapObj]).to.deep.equal([
            [
                'reference',
                [
                    {start: 109, end: 289, hash: person2.hash, hashLinkType: 'obj'},
                    {start: 289, end: 469, hash: person1.hash, hashLinkType: 'obj'},
                    {start: 469, end: 649, hash: person3.hash, hashLinkType: 'obj'}
                ]
            ],
            [
                'nestedReference1',
                [
                    {start: 748, end: 935, hash: person2.hash, hashLinkType: 'obj'},
                    {start: 935, end: 1122, hash: person1.hash, hashLinkType: 'obj'},
                    {start: 1122, end: 1309, hash: person3.hash, hashLinkType: 'obj'},
                    {start: 1415, end: 1602, hash: person2.hash, hashLinkType: 'obj'},
                    {start: 1602, end: 1789, hash: person1.hash, hashLinkType: 'obj'},
                    {start: 1789, end: 1976, hash: person3.hash, hashLinkType: 'obj'}
                ]
            ],
            [
                'nestedReference2',
                [
                    {start: 2080, end: 2267, hash: person2.hash, hashLinkType: 'obj'},
                    {start: 2267, end: 2454, hash: person1.hash, hashLinkType: 'obj'},
                    {start: 2454, end: 2641, hash: person3.hash, hashLinkType: 'obj'},
                    {start: 2745, end: 2932, hash: person2.hash, hashLinkType: 'obj'},
                    {start: 2932, end: 3119, hash: person1.hash, hashLinkType: 'obj'},
                    {start: 3119, end: 3306, hash: person3.hash, hashLinkType: 'obj'}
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
        if (email.obj.attachment === undefined) {
            throw new Error('no attachment');
        }

        if (email.obj.html === undefined) {
            throw new Error('no html');
        }

        const [idx1, idx2] = email.obj.attachment[0] < email.obj.attachment[1] ? [0, 1] : [1, 0];

        const result = await MicrodataImploder.implode(email.hash);

        expect(result).to.equal(
            '<span itemscope itemtype="https://refin.io/OneTest$Email">' +
                '<span itemprop="messageID">dummy-123.123@dummy.com</span>' +
                `<span itemprop="from" data-hash="${person1.hash}" ` +
                `data-id-hash="${person1.idHash}" ` +
                'itemscope itemtype="https://refin.io/Person">' +
                '<span itemprop="email">Asomeone@somewhere.org</span>' +
                '</span>' +
                `<span itemprop="to" data-hash="${person2.hash}" ` +
                `data-id-hash="${person2.idHash}" ` +
                'itemscope itemtype="https://refin.io/Person">' +
                '<span itemprop="email">Bsomeother@someother.com</span>' +
                '</span>' +
                `<span itemprop="to" data-hash="${person3.hash}" ` +
                `data-id-hash="${person3.idHash}" ` +
                'itemscope itemtype="https://refin.io/Person">' +
                '<span itemprop="email">Cyetanother@somewhereelse.com</span>' +
                '</span>' +
                '<span itemprop="date">1438418318011</span>' +
                '<span itemprop="subject">' +
                'UNIQUE SUBJECT MAKES THIS FILE UNIQUE 455a95dae395c5ac4350c587197774fa77046f' +
                '</span>' +
                `<span itemprop="html" data-hash="${email.obj.html}">` +
                escapeForHtml(await getTextFile(email.obj.html)) +
                '</span>' +
                `<span itemprop="attachment" data-hash="${email.obj.attachment[idx1]}">` +
                (await readBlobAsBase64(email.obj.attachment[idx1])) +
                '</span>' +
                `<span itemprop="attachment" data-hash="${email.obj.attachment[idx2]}">` +
                (await readBlobAsBase64(email.obj.attachment[idx2])) +
                '</span>' +
                '</span>'
        );
    });

    it('should implode an object AND recurse to include an object referenced by an included object', async () => {
        expect(await MicrodataImploder.implode(nascha.hash)).to.equal(
            '<span itemscope itemtype="https://refin.io/OneTest$Matryoschka">' +
                '<span itemprop="name">Nascha</span>' +
                '<span itemprop="child" data-hash="' +
                tascha.hash +
                '" itemscope itemtype="https://refin.io/OneTest$Matryoschka">' +
                '<span itemprop="name">Tascha</span>' +
                '<span itemprop="child" data-hash="' +
                sascha.hash +
                '" itemscope itemtype="https://refin.io/OneTest$Matryoschka">' +
                '<span itemprop="name">Sascha</span>' +
                [
                    `<span itemprop="child" data-hash="${mascha.hash}` +
                        '" itemscope itemtype="https://refin.io/OneTest$Matryoschka">' +
                        '<span itemprop="name">Mascha</span>' +
                        '</span>',
                    `<span itemprop="child" data-hash="${wascha.hash}` +
                        '" itemscope itemtype="https://refin.io/OneTest$Matryoschka">' +
                        '<span itemprop="name">Wascha</span>' +
                        '</span>'
                ]
                    .sort()
                    .join('') +
                '</span>' +
                '</span>' +
                '</span>'
        );
    });

    it('should handle an object with nothing to implode', async () => {
        expect(await MicrodataImploder.implode(person1.hash)).to.equal(
            convertObjToMicrodata(person1.obj)
        );
    });

    it('should return FileNotFound error if the given hash does not exist', async () => {
        try {
            await MicrodataImploder.implode(
                '000000000000000000000000000000000fffffffffffffffffffffffffffffff' as SHA256Hash
            );
            expect(false).to.equal(true);
        } catch (err) {
            expect(err.name).to.equal('FileNotFoundError');
            expect(err.message).to.include(
                'File not found: 000000000000000000000000000000000fffffffffffffffffffffffffffffff [objects]'
            );
        }
    });

    it('Should test the imploder', async () => {
        const implodedObject = await MicrodataImploder.implode(imploder.hash);

        expect(implodedObject);
    });

    after(() => deleteTestDB());
});
