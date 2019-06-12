/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires */

import {expect} from 'chai';

import * as CryptoHelpers from '../lib/system/crypto-helpers';
import * as MicrodataExploder from '../lib/microdata-exploder';
import * as Storage from '../lib/storage';

import {convertMicrodataToObject} from '../lib/microdata-to-object';
import {escapeForHtml} from '../lib/object-to-microdata';
import {calculatePlanHash} from '../lib/plan-hash';
import * as StorageBase from '../lib/system/storage-base';
import {createFileReadStream} from '../lib/system/storage-streams';

import {stringify as sortedStringify} from '../lib/util/sorted-stringify';
import {
    Module,
    Person,
    Plan,
    Reference,
    ReferenceToBlob,
    SHA256Hash,
    OneTest$Email,
    OneTest$Matryoschka
} from '@OneCoreTypes';
import {
    AnyObjectCreation,
    FileCreation, UnversionedObjectResult,
    VersionedObjectResult,
    WriteStorageApi
} from '../lib/storage';
import {SimpleReadStream, SimpleWriteStream} from '../lib/storage-base-common';
import * as StorageTestInit from './_storage-helpers';

import {start} from '../lib/logger';

start({includeInstanceName: true, types: ['error']});

const createRefObj = (o: AnyObjectCreation): Reference => ({
    type: 'Reference',
    hash: o.hash
});

// Plan options to call the "identity" Plan module that stores the given objects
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
        const stream: SimpleReadStream<'base64'> = createFileReadStream(hash, 'base64');

        let data = '';

        stream.onData.addListener(chunk => {
            data += chunk;
        });

        stream.promise.catch(err => reject(err));
        stream.promise.then(() => resolve(data));
    });
}

const moduleCodeForExploderTestFileCreation = `
'use strict;'

module.exports.createObjects = ` + (
    async function (WriteStorage: WriteStorageApi) {
        const clobResult: FileCreation = await WriteStorage.storeUTF8Clob(`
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

`.repeat(5));

        const blob1Stream: SimpleWriteStream = WriteStorage.createFileWriteStream();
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
            uint8Array[j] = (j * j) % 255;
        }

        blob2Stream.write(uint8Array.buffer);

        const blob2Result = await blob2Stream.end();

        const objCreationResults = [];

        for (const p of [
            {type: 'Person', email: 'Asomeone@somewhere.org'},
            {type: 'Person', email: 'Bsomeother@someother.com'},
            {type: 'Person', email: 'Cyetanother@somewhereelse.com'}
        ] as const) {
            objCreationResults.push(
                // eslint-disable-next-line no-await-in-loop
                await WriteStorage.storeVersionedObject(p as Person)
            );
        }

        const [idx1, idx2] = blob1Result.hash < blob2Result.hash ? [0, 1] : [1, 0];

        const attachments: ReferenceToBlob[] = [
            {
                type: 'ReferenceToBlob',
                hash: blob1Result.hash
            },
            {
                type: 'ReferenceToBlob',
                hash: blob2Result.hash
            }
        ];

        objCreationResults.push(
            await WriteStorage.storeVersionedObject({
                type: 'OneTest$Email',
                messageID: 'dummy-123.123@dummy.com',
                subject: 'UNIQUE SUBJECT MAKES THIS FILE UNIQUE 455a95dae395c5ac4350c587197774fa77046f',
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
                html: {
                    type: 'ReferenceToClob',
                    hash: clobResult.hash
                },
                attachment: [attachments[idx1], attachments[idx2]]
            })
        );

        return objCreationResults;
    }
).toString();

/**
 * STUB FUNCTION - in real code the module is expected to contain the code that obtains the
 * microdata in the first place - otherwise we could have made the exploder into a Plan module
 * if we wanted to allow it to be called to do nothing but explode an object. The Plan should
 * encapsulate ALL code though, including the code that lead to the object.
 * @param {Object} WriteStorage
 * @param {string} microdata
 * @returns {Promise<AnyObjectCreation>}
 */
function explode (WriteStorage: WriteStorageApi, microdata: string): Promise<AnyObjectCreation> {
    return MicrodataExploder.explode(WriteStorage, microdata);
}

const createNaschaImploded = (
    tascha: UnversionedObjectResult<OneTest$Matryoschka>,
    sascha: UnversionedObjectResult<OneTest$Matryoschka>,
    wascha: UnversionedObjectResult<OneTest$Matryoschka>,
    mascha: UnversionedObjectResult<OneTest$Matryoschka>
): string =>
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
        email: VersionedObjectResult<OneTest$Email>,
        emailImploded: string,
        nascha: UnversionedObjectResult<OneTest$Matryoschka>,
        // naschaImploded: string,
        mascha: UnversionedObjectResult<OneTest$Matryoschka>,
        wascha: UnversionedObjectResult<OneTest$Matryoschka>,
        sascha: UnversionedObjectResult<OneTest$Matryoschka>,
        tascha: UnversionedObjectResult<OneTest$Matryoschka>,
        codeCreationResult: VersionedObjectResult<Module>,
        expectedPlanObjHash;

    // For this test replace these storage functions so that we don't actually go
    // to storage. Replace the replacement with the original in after().
    // eslint-disable-next-line no-console
    before(async () => {
        await StorageTestInit.init();

        await StorageTestInit.createCodeModule(
            'ExploderTestFileCreation', moduleCodeForExploderTestFileCreation
        );

        [person1, person2, person3, email] = await Storage.createManyObjectsThroughPurePlan(
            {
                module: '@module/ExploderTestFileCreation',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
            }
        );

        // @ts-ignore - attachment is not undefined
        const [idx1, idx2] = email.obj.attachment[0].hash < email.obj.attachment[1].hash ?
            [0, 1] : [1, 0];

        emailImploded =
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://refin.io/OneTest$Email">' +
                '<span itemprop="messageID">dummy-123.123@dummy.com</span>' +
                '<span itemprop="from" data-hash="' + person1.hash + '" data-id-hash="' +
                        person1.idHash + '" itemscope itemtype="http://refin.io/Person">' +
                    '<span itemprop="email">Asomeone@somewhere.org</span>' +
                '</span>' +
                '<span itemprop="to" data-hash="' + person2.hash + '" data-id-hash="' +
                        person2.idHash + '" itemscope itemtype="http://refin.io/Person">' +
                    '<span itemprop="email">Bsomeother@someother.com</span>' +
                '</span>' +
                '<span itemprop="to" data-hash="' + person3.hash + '" data-id-hash="' +
                        person3.idHash + '" itemscope itemtype="http://refin.io/Person">' +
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
            '</span>';
            /*eslint-enabled indent*/ // @formatter:on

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
        expect(codeCreationResult.obj.code).to.deep.equal({
            type: 'ReferenceToClob',
            hash: await CryptoHelpers.createCryptoHash(moduleCode)
        });
    });

    it('should explode a OneTest$Email microdata ONE object', async () => {
        const planResults: VersionedObjectResult<OneTest$Email> =
            await Storage.createSingleObjectThroughPurePlan(
                {
                    module: '@module/ExplodeObj',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
                },
                emailImploded
            );

        expect(planResults.obj).to.deep.equal(email.obj);

        const expectedPlanObj: Plan = {
            type: 'Plan',
            parameters: sortedStringify([emailImploded]),
            moduleName: '@module/ExplodeObj',
            moduleHash: {
                type: 'Reference',
                hash: codeCreationResult.hash
            },
            namedDependency: ['@one/microdata-exploder', '@one/object-to-microdata']
        };

        expectedPlanObjHash = await calculatePlanHash(expectedPlanObj);

        const planObj = convertMicrodataToObject(
            await StorageBase.readUTF8TextFile(expectedPlanObjHash),
            'Plan'
        );

        if (!planObj.object || !planObj.clob || !planObj.blob) {
            throw new Error('No object, clob or blob');
        }

        expect(planObj.object.length).to.equal(4);
        expect(planObj.clob.length).to.equal(1);
        expect(planObj.blob.length).to.equal(2);

        // console.log(JSON.stringify(planEnd, null, 4));
    });

    it('should explode an object AND recurse to to save included objects', async () => {
        const planResults: UnversionedObjectResult<OneTest$Matryoschka> =
            await Storage.createSingleObjectThroughPurePlan(
                {
                    module: '@module/ExplodeObj',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
                },
                createNaschaImploded(tascha, sascha, wascha, mascha)
            );

        expect(planResults.obj).to.deep.equal(nascha.obj);

        const expectedPlanObj: Plan = {
            type: 'Plan',
            parameters: sortedStringify([createNaschaImploded(tascha, sascha, wascha, mascha)]),
            moduleName: '@module/ExplodeObj',
            moduleHash: {
                type: 'Reference',
                hash: codeCreationResult.hash
            },
            namedDependency: ['@one/microdata-exploder', '@one/object-to-microdata']
        };

        expectedPlanObjHash = await calculatePlanHash(expectedPlanObj);

        const planObj = convertMicrodataToObject(
            await StorageBase.readUTF8TextFile(expectedPlanObjHash),
            'Plan'
        );

        if (!planObj.object) {
            throw new Error('No object, clob or blob');
        }

        expect(planObj.object.length).to.equal(5);
        expect(planObj.clob).to.be.undefined;
        expect(planObj.blob).to.be.undefined;

        // console.log(JSON.stringify(planEnd, null, 4));
    });

    after(() => StorageTestInit.deleteTestDB());
});
