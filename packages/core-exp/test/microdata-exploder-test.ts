/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires,quotes */

import {expect} from 'chai';

import {start} from '../lib/logger';
import * as MicrodataExploder from '../lib/microdata-exploder';
import {convertMicrodataToObject} from '../lib/microdata-to-object';
import {escapeForHtml} from '../lib/object-to-microdata';
import {calculatePlanHash} from '../lib/plan-hash';
import type {BLOB, Module, Plan, Recipe, Person} from '../lib/recipes';
import type {
    AnyObjectCreation,
    UnversionedObjectResult,
    VersionedObjectResult,
    WriteStorageApi
} from '../lib/storage';
import {
    createManyObjectsThroughPurePlan,
    createSingleObjectThroughPurePlan,
    getTextFile,
    VERSION_UPDATES
} from '../lib/storage';
import * as CryptoHelpers from '../lib/system/crypto-helpers';
import * as StorageBase from '../lib/system/storage-base';
import {createFileReadStream} from '../lib/system/storage-streams';
import {stringify as sortedStringify} from '../lib/util/sorted-stringify';
import type {SHA256Hash, SHA256IdHash} from '../lib/util/type-checks';
import {
    closeAndDeleteCurrentInstance,
    getInstanceOwnerIdHash,
    registerRecipes
} from '../lib/instance';
import {implode} from '../lib/microdata-imploder';
import * as StorageTestInit from './_helpers';
import type {OneTest$Email, OneTest$Matryoschka} from './_register-types';

start({includeInstanceName: true, types: ['error']});

// Plan options to call the "identity" Plan module that stores the given objects
const identity = {
    module: '@one/identity',
    versionMapPolicy: {Access: VERSION_UPDATES.NONE}
} as const;

/**
 * Reads a binary file in its entirety and returns it as Base64 encoded string.
 * @private
 * @param {SHA256Hash} hash
 * @returns {Promise<string>}
 */
function readBlobAsBase64(hash: SHA256Hash<BLOB>): Promise<string> {
    return new Promise((resolve, reject) => {
        const stream = createFileReadStream(hash, 'base64');

        let data = '';

        stream.onData.addListener(chunk => {
            data += chunk;
        });

        stream.promise.then(() => resolve(data)).catch(err => reject(err));
    });
}

const moduleCodeForExploderTestFileCreation =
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

`.repeat(5)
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
            uint8Array[j] = (j * j) % 255;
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

        const [idx1, idx2] = blob1Result.hash < blob2Result.hash ? [0, 1] : [1, 0];

        const attachments = [blob1Result.hash, blob2Result.hash];

        objCreationResults.push(
            await WriteStorage.storeVersionedObject({
                $type$: 'OneTest$Email',
                messageID: 'dummy-123.123@dummy.com',
                subject:
                    'UNIQUE SUBJECT MAKES THIS FILE UNIQUE 455a95dae395c5ac4350c587197774fa77046f',
                from: [objCreationResults[0].idHash],
                to: [objCreationResults[1].idHash, objCreationResults[2].idHash],
                date: 1438418318011,
                html: clobResult.hash,
                attachment: [attachments[idx1], attachments[idx2]]
            })
        );

        return objCreationResults;
    }.toString();

/**
 * STUB FUNCTION - in real code the module is expected to contain the code that obtains the
 * microdata in the first place - otherwise we could have made the exploder into a Plan module
 * if we wanted to allow it to be called to do nothing but explode an object. The Plan should
 * encapsulate ALL code though, including the code that lead to the object.
 * @param {object} WriteStorage
 * @param {string} microdata
 * @returns {Promise<AnyObjectCreation>}
 */
function explode(WriteStorage: WriteStorageApi, microdata: string): Promise<AnyObjectCreation> {
    return MicrodataExploder.explode(WriteStorage, microdata);
}

function createNaschaImploded(
    tascha: UnversionedObjectResult<OneTest$Matryoschka>,
    sascha: UnversionedObjectResult<OneTest$Matryoschka>,
    wascha: UnversionedObjectResult<OneTest$Matryoschka>,
    mascha: UnversionedObjectResult<OneTest$Matryoschka>
): string {
    return (
        // prettier-ignore
        '<div itemscope itemtype="//refin.io/OneTest$Matryoschka">' +
            '<span itemprop="name">Nascha</span>' +
            '<ul itemprop="child">' +
                '<li>' +
                    `<span itemprop="child" data-hash="${tascha.hash}">` +
                        '<div itemscope itemtype="//refin.io/OneTest$Matryoschka">' +
                            '<span itemprop="name">Tascha</span>' +
                            '<ul itemprop="child">' +
                                '<li>' +
                                    `<span itemprop="child" data-hash="${sascha.hash}">` +
                                        '<div itemscope itemtype="//refin.io/OneTest$Matryoschka">' +
                                            '<span itemprop="name">Sascha</span>' +
                                            '<ul itemprop="child">' +
                                                '<li>' +
                                                    `<span itemprop="child" data-hash="${wascha.hash}">` +
                                                        '<div itemscope itemtype="//refin.io/OneTest$Matryoschka">' +
                                                            '<span itemprop="name">Wascha</span>' +
                                                            '<ul itemprop="child"></ul>' +
                                                        '</div>' +
                                                    '</span>' +
                                                '</li>' +
                                                '<li>' +
                                                    `<span itemprop="child" data-hash="${mascha.hash}">` +
                                                        '<div itemscope itemtype="//refin.io/OneTest$Matryoschka">' +
                                                            '<span itemprop="name">Mascha</span>' +
                                                            '<ul itemprop="child"></ul>' +
                                                        '</div>' +
                                                    '</span>' +
                                                '</li>' +
                                            '</ul>' +
                                        '</div>' +
                                    '</span>' +
                                '</li>' +
                            '</ul>' +
                        '</div>' +
                    '</span>' +
                '</li>' +
            '</ul>' +
        '</div>'
    );
}
declare module '@OneObjectInterfaces' {
    export interface OneIdObjectInterfaces {
        MiniProfile: Pick<MiniProfile, '$type$' /*| 'profileId'*/ | 'owner'>;
    }

    export interface OneVersionedObjectInterfaces {
        MiniProfile: MiniProfile;
    }
}

export interface MiniProfile {
    $type$: 'MiniProfile';
    /* profileId: SHA256IdHash<Person>; */
    owner: SHA256IdHash<Person>;
}

const MiniProfileRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'MiniProfile',
    rule: [
        /* {
            itemprop: 'profileId',
            itemtype: {type: 'string'},
            isId: true
        },*/

        {
            itemprop: 'owner',
            itemtype: {type: 'referenceToId', allowedTypes: new Set(['Person'])},
            isId: true
        }
    ]
};

describe('Microdata Exploder tests', () => {
    let person1,
        person2,
        person3,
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
            'ExploderTestFileCreation',
            moduleCodeForExploderTestFileCreation
        );

        [person1, person2, person3, email] = await createManyObjectsThroughPurePlan({
            module: '@module/ExploderTestFileCreation',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE}
        });

        if (email.obj.attachment === undefined) {
            throw new Error('no attachment');
        }

        if (email.obj.html === undefined) {
            throw new Error('no html');
        }

        const [idx1, idx2] = email.obj.attachment[0] < email.obj.attachment[1] ? [0, 1] : [1, 0];

        emailImploded =
            // prettier-ignore
            '<div itemscope itemtype="//refin.io/OneTest$Email">' +
                '<span itemprop="messageID">dummy-123.123@dummy.com</span>' +
                '<ul itemprop="from">' +
                    '<li>' +
                        '<span itemprop="from" data-hash="450e1441dbf5b609c18fb694d0e7e3c37baa1ce9b4c9ecdaabc03c281e462ef6" data-id-hash="d8f2defb84c5ed89463e9679e2a2bb6f1d28e946a6a92f9a9ea288ce7b22e00c">' +
                            '<div itemscope itemtype="//refin.io/Person">' +
                                '<span itemprop="email">Asomeone@somewhere.org</span>' +
                            '</div>' +
                        '</span>' +
                    '</li>' +
                '</ul>' +
                '<ul itemprop="to">' +
                    '<li>' +
                        '<span itemprop="to" data-hash="6f68602adb950472d8240bd3472d537a11a99aa038716f790dfabde66f75599a" data-id-hash="41239e75cac3c286c562f0bbbfd7b469d4c723d8f4de3d85eabcc1b97b64a0d2">' +
                            '<div itemscope itemtype="//refin.io/Person">' +
                                '<span itemprop="email">Bsomeother@someother.com</span>' +
                            '</div>' +
                        '</span>' +
                    '</li>' +
                    '<li>' +
                        '<span itemprop="to" data-hash="bc037bb3e677f950bad50ce2a09b40887b8cd0629b986468d6ca5973f23c75d4" data-id-hash="334eac40a8f45896420216136a53ccdbc31ec89fbde58d6a36376c2c4e7b2acd">' +
                            '<div itemscope itemtype="//refin.io/Person">' +
                                '<span itemprop="email">Cyetanother@somewhereelse.com</span>' +
                            '</div>' +
                        '</span>' +
                    '</li>' +
                '</ul>' +
                '<span itemprop="date">1438418318011</span>' +
                '<span itemprop="subject">' +
                    'UNIQUE SUBJECT MAKES THIS FILE UNIQUE 455a95dae395c5ac4350c587197774fa77046f' +
                '</span>' +
                `<span itemprop="html" data-hash="${email.obj.html}">` +
                    escapeForHtml(await getTextFile(email.obj.html)) +
                '</span>' +
                '<ul itemprop="attachment">' +
                    '<li>' +
                        `<span itemprop="attachment" data-hash="${email.obj.attachment[idx1]}">` +
                            (await readBlobAsBase64(email.obj.attachment[idx1])) +
                        '</span>' +
                    '</li>' +
                    '<li>' +
                        `<span itemprop="attachment" data-hash="${email.obj.attachment[idx2]}">` +
                            (await readBlobAsBase64(email.obj.attachment[idx2])) +
                        '</span>' +
                    '</li>' +
                '</ul>' +
            '</div>';

        [mascha, wascha] = await createManyObjectsThroughPurePlan(
            identity,
            {$type$: 'OneTest$Matryoschka', name: 'Mascha', child: []},
            {$type$: 'OneTest$Matryoschka', name: 'Wascha', child: []}
        );

        [sascha] = await createManyObjectsThroughPurePlan(identity, {
            $type$: 'OneTest$Matryoschka',
            name: 'Sascha',
            child: [mascha.hash, wascha.hash]
        });

        [tascha] = await createManyObjectsThroughPurePlan(identity, {
            $type$: 'OneTest$Matryoschka',
            name: 'Tascha',
            child: [sascha.hash]
        });

        [nascha] = await createManyObjectsThroughPurePlan(
            identity,
            {
                $type$: 'OneTest$Matryoschka',
                name: 'Nascha',
                child: [tascha.hash]
            }
            // {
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
            //                     child: [mascha.obj, wascha.obj]
            //                 }
            //             ]
            //         }
            //     ]
            // }
        );

        const moduleCode =
            '"use strict;"\n' +
            "const MicrodataExploder = require('@one/microdata-exploder.js');\n" +
            "const ObjectToMicrodata = require('@one/object-to-microdata.js');\n" +
            'module.exports.createObjects = ' +
            explode.toString();

        codeCreationResult = await StorageTestInit.createCodeModule(
            'ExploderExplodeObj',
            moduleCode
        );

        expect(codeCreationResult.obj.$type$).to.equal('Module');
        expect(codeCreationResult.obj.name).to.equal('@module/ExploderExplodeObj');
        expect(codeCreationResult.obj.requires).to.deep.equal([
            '@one/microdata-exploder.js',
            '@one/object-to-microdata.js'
        ]);
        expect(codeCreationResult.obj.code).to.equal(
            await CryptoHelpers.createCryptoHash(moduleCode)
        );
    });

    after(closeAndDeleteCurrentInstance);

    it('should explode a OneTest$Email microdata ONE object', async () => {
        const planResults = (await createSingleObjectThroughPurePlan(
            {
                module: '@module/ExploderExplodeObj',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE}
            },
            emailImploded
        )) as VersionedObjectResult<OneTest$Email>;
        expect(planResults.obj).to.deep.equal(email.obj);

        const expectedPlanObj: Plan = {
            $type$: 'Plan',
            parameters: sortedStringify([emailImploded]),
            moduleName: '@module/ExploderExplodeObj',
            moduleHash: codeCreationResult.hash,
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

    it('should explode an object AND recurse to to save included objects', async function testFn() {
        const planResults = await createSingleObjectThroughPurePlan(
            {
                module: '@module/ExploderExplodeObj',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE}
            },
            createNaschaImploded(tascha, sascha, wascha, mascha)
        );
        expect(planResults.obj).to.deep.equal(nascha.obj);

        const expectedPlanObj: Plan = {
            $type$: 'Plan',
            parameters: sortedStringify([createNaschaImploded(tascha, sascha, wascha, mascha)]),
            moduleName: '@module/ExploderExplodeObj',
            moduleHash: codeCreationResult.hash,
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
        expect(planObj.clob).to.be.empty;
        expect(planObj.blob).to.be.empty;

        // console.log(JSON.stringify(planEnd, null, 4));
    });

    const MiniProfileRecipe = {
        $type$: 'Recipe',
        name: 'MiniProfile',
        rule: [
            {
                itemprop: 'owner',
                itemtype: {type: 'referenceToId', allowedTypes: new Set(['Person'])},
                isId: true
            }
        ]
    };

    it('should explode the following object', async () => {
        await registerRecipes([MiniProfileRecipe as any]);

        const implodedMiniProfileMicrodata =
            // prettier-ignore
            '<div itemscope itemtype="//refin.io/MiniProfile">' +
                '<span itemprop="owner" ' +
                    'data-hash="24f58c5584b90bdfa234a3e4f9a509eb9e15b466ea086fbaa088002edadf4afc" ' +
                    'data-id-hash="69b02c4d915a5902f39fb5584168bfdc0b9b0f5d7a2cb3e0269556d1ed708fcd">' +
                    '<div itemscope itemtype="//refin.io/Person">' +
                        '<span itemprop="email">randomEmail</span>' +
                    '</div>' +
                '</span>' +
            '</div>';

        const explodedMiniProfile = await createSingleObjectThroughPurePlan(
            {
                module: '@module/ExploderExplodeObj',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
            },
            implodedMiniProfileMicrodata
        );
        console.log(explodedMiniProfile);

        expect(explodedMiniProfile).to.be.equal(null);
    });

    it('should explode the following object', async () => {
        const microdata =
            // prettier-ignore
            '<div itemscope itemtype="//refin.io/OneTest$UnversionedReferenceTest">' +
                '<span itemprop="ref" data-hash="450e1441dbf5b609c18fb694d0e7e3c37baa1ce9b4c9ecdaabc03c281e462ef6">' +
                    '<div itemscope itemtype="//refin.io/Person">' +
                        '<span itemprop="email">Asomeone@somewhere.org</span>' +
                    '</div>' +
                    '<span itemprop="str">Some String</span>' +
                '</span>' +
            '</div>';

        const exploded = await createSingleObjectThroughPurePlan(
            {
                module: '@module/ExploderExplodeObj',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
            },
            microdata
        );
        console.log(exploded);

        expect(exploded).to.be.equal(null);
    });

    it('should explode the following object', async () => {
        await registerRecipes([MiniProfileRecipe]);

        const testPersonResult = await createSingleObjectThroughPurePlan(
            {module: '@one/identity'},
            {$type$: 'Person', email: 'randomEmail'}
        );

        const miniProfile: MiniProfile = {
            $type$: 'MiniProfile',
            /* profileId: getInstanceOwnerIdHash(), */
            owner: testPersonResult.idHash
        };
        const miniProfileResult = await createSingleObjectThroughPurePlan(
            {module: '@one/identity'},
            miniProfile
        );
        console.log(miniProfileResult);

        const implodedMiniProfileMicrodata = await implode(miniProfileResult.hash);
        console.log(implodedMiniProfileMicrodata);

        const explodedMiniProfile = await createSingleObjectThroughPurePlan(
            {
                module: '@module/ExploderExplodeObj',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
            },
            implodedMiniProfileMicrodata
        );
        console.log(explodedMiniProfile);

        expect(explodedMiniProfile).to.be.equal(miniProfileResult);
    });
});
