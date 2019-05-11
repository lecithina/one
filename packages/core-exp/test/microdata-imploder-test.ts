'use strict';

/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires */

import {expect} from 'chai';

import * as MicrodataImploder from '../lib/microdata-imploder';
import {convertObjToMicrodata, escapeForHtml} from '../lib/object-to-microdata';
import * as Storage from '../lib/storage';
import {createFileReadStream} from '../lib/system/storage-streams';
import {
    OneVersionedObjectTypes, PersonObj,
    ReferenceObj,
    ReferenceToIdObj,
    SHA256Hash
} from '../src/core-types';
import {
    AnyObjectCreation,
    UnversionedObjectResult,
    VersionedObjectResult,
    WriteStorageApi
} from '../src/storage';
import {
    OneTest$EmailObj,
    OneTest$MatryoschkaObj,
    OneTest$NestedReferenceTestObj
} from './_register-types';
import * as StorageTestInit from './_storage-helpers';

require('../lib/logger.js').start({includeInstanceName: true, types: ['error']});

const createRefObj = (o: AnyObjectCreation): ReferenceObj => ({
    type: 'Reference',
    hash: o.hash
});

const createIdRefObj = (
    o: VersionedObjectResult<OneVersionedObjectTypes>
): ReferenceToIdObj => ({
    type: 'ReferenceToId',
    idHash: o.idHash
});

// Shortcut to call the identity Plan module
const identity = {
    module: '@one/identity',
    versionMapPolicy: {'Person': Storage.VERSION_UPDATES.NONE}
};

/**
 * Reads a binary file in its entirety and returns it as Base64 encoded string.
 * @private
 * @param {SHA256Hash} hash
 * @returns {Promise<string>}
 */
function readBlobAsBase64 (hash: SHA256Hash): Promise<string> {
    return new Promise((resolve, reject) => {
        const stream = createFileReadStream(hash, 'base64');

        let data = '';

        stream.onData.addListener(chunk => {
            data += chunk;  // We know it is a string
        });

        stream.promise.catch(err => reject(err));
        stream.promise.then(() => resolve(data));
    });
}

const moduleCodeForImploderTestFileCreation = `
'use strict;'

module.exports.createObjects = ` + (
    async function (WriteStorage: WriteStorageApi) {
        const clobResult = await WriteStorage.storeUTF8Clob(`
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

`.repeat(4));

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
            {type: 'Person', email: 'Asomeone@somewhere.org'},
            {type: 'Person', email: 'Bsomeother@someother.com'},
            {type: 'Person', email: 'Cyetanother@somewhereelse.com'}
        ]) {
            objCreationResults.push(
                // eslint-disable-next-line no-await-in-loop
                await WriteStorage.storeVersionedObject(p as PersonObj)
            );
        }

        objCreationResults.push(
            await WriteStorage.storeVersionedObject({
                type: 'OneTest$Email',
                messageID: 'dummy-123.123@dummy.com',
                from: [
                    {
                        type: 'ReferenceToId',
                        idHash: objCreationResults[0].idHash
                    }
                ],
                to: [
                    {
                        type: 'ReferenceToId',
                        idHash: objCreationResults[1].idHash
                    },
                    {
                        type: 'ReferenceToId',
                        idHash: objCreationResults[2].idHash
                    }
                ],
                date: 1438418318011,
                subject: 'UNIQUE SUBJECT MAKES THIS FILE UNIQUE 455a95dae395c5ac4350c587197774fa77046f',
                html: {
                    type: 'ReferenceToClob',
                    hash: clobResult.hash
                },
                attachment: [
                    {
                        type: 'ReferenceToBlob',
                        hash: blob1Result.hash
                    },
                    {
                        type: 'ReferenceToBlob',
                        hash: blob2Result.hash
                    }
                ]
            })
        );

        return objCreationResults;
    }
).toString();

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
    //     attachment: [
    //         '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71',
    //         'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
    //     ],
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

    let person1: VersionedObjectResult<PersonObj>,
        person2: VersionedObjectResult<PersonObj>,
        person3: VersionedObjectResult<PersonObj>,
        email: VersionedObjectResult<OneTest$EmailObj>,
        nascha: UnversionedObjectResult<OneTest$MatryoschkaObj>,
        mascha: UnversionedObjectResult<OneTest$MatryoschkaObj>,
        wascha: UnversionedObjectResult<OneTest$MatryoschkaObj>,
        sascha: UnversionedObjectResult<OneTest$MatryoschkaObj>,
        tascha: UnversionedObjectResult<OneTest$MatryoschkaObj>,
        nestedTestObj: UnversionedObjectResult<OneTest$NestedReferenceTestObj>;

    // For this test replace these storage functions so that we don't actually go
    // to storage. Replace the replacement with the original in after().
    // eslint-disable-next-line no-console
    before(async () => {
        try {
            await StorageTestInit.init();

            await StorageTestInit.createCodeModule(
                'ImploderTestFileCreation', moduleCodeForImploderTestFileCreation
            );

            [person1, person2, person3, email] = await Storage.createManyObjectsThroughPurePlan(
                {
                    module: '@module/ImploderTestFileCreation',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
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
        const microdata1 = await Storage.getObjectAsMicrodata(email.hash);
        const ref1 = MicrodataImploder.findAllReferenceHashes(microdata1);

        // expect(typeof o.start).to.equal('number');
        // expect(typeof o.end).to.equal('number');
        expect([...ref1.mapObj]).to.deep.equal([
            [
                'from',
                [
                    {start: 114, end: 355, reference: createIdRefObj(person1)}
                ]
            ],
            [
                'to',
                [
                    {start: 355, end: 594, reference: createIdRefObj(person2)},
                    {start: 594, end: 833, reference: createIdRefObj(person3)}
                ]
            ],
            [
                'html',
                [
                    {
                        start: 983,
                        end: 1224,
                        reference: {
                            type: 'ReferenceToClob',
                            // @ts-ignore - html is not undefined
                            hash: email.obj.html.hash
                        }
                    }
                ]
            ],
            [
                'attachment',
                [
                    {
                        start: 1224,
                        end: 1471,
                        reference: {
                            type: 'ReferenceToBlob',
                            // @ts-ignore - attachment is not undefined
                            hash: email.obj.attachment[0].hash < email.obj.attachment[1].hash ?
                                // @ts-ignore - attachment is not undefined
                                email.obj.attachment[0].hash : email.obj.attachment[1].hash
                        }
                    },
                    {
                        start: 1471,
                        end: 1718,
                        reference: {
                            type: 'ReferenceToBlob',
                            // @ts-ignore - attachment is not undefined
                            hash: email.obj.attachment[0].hash > email.obj.attachment[1].hash ?
                                // @ts-ignore - attachment is not undefined
                                email.obj.attachment[0].hash : email.obj.attachment[1].hash
                        }
                    }
                ]
            ]
        ]);

        const microdata2 = await Storage.getObjectAsMicrodata(nestedTestObj.hash);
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
        // @ts-ignore - attachment is not undefined
        const [idx1, idx2] = email.obj.attachment[0].hash < email.obj.attachment[1].hash ?
            [0, 1] : [1, 0];

        const result = await MicrodataImploder.implode(email.hash);

        expect(result).to.equal(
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
                // @ts-ignore - html is not undefined
                '<span itemprop="html" data-hash="' + email.obj.html.hash + '">' +
                    // @ts-ignore - html is not undefined
                    escapeForHtml(await Storage.readUTF8TextFile(email.obj.html.hash)) +
                '</span>' +
                // @ts-ignore - attachment is not undefined
                '<span itemprop="attachment" data-hash="' + email.obj.attachment[idx1].hash + '">' +
                    // @ts-ignore - attachment is not undefined
                    await readBlobAsBase64(email.obj.attachment[idx1].hash) +
                '</span>' +
                // @ts-ignore - attachment is not undefined
                '<span itemprop="attachment" data-hash="' + email.obj.attachment[idx2].hash + '">' +
                    // @ts-ignore - attachment is not undefined
                    await readBlobAsBase64(email.obj.attachment[idx2].hash) +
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
                '000000000000000000000000000000000fffffffffffffffffffffffffffffff' as SHA256Hash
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
