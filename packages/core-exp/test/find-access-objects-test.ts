/* eslint-disable no-await-in-loop, no-console, @typescript-eslint/no-var-requires */

import {
    Access,
    BLOB,
    CLOB,
    Group,
    OneTest$Email,
    OneTest$ReferenceTest,
    Person,
    PersonId,
    Recipe,
    SHA256Hash,
    SHA256IdHash,
    OneTest$KeyValueMap,
    UnversionedObjectResult
} from '@OneCoreTypes';
import {expect} from 'chai';
import * as FindAccessObjects from '../lib/find-access-objects';
import {
    createManyObjectsThroughPurePlan,
    createSingleObjectThroughPurePlan,
    getObjectWithType,
    SET_ACCESS_MODE,
    VERSION_UPDATES,
    VersionedObjectResult
} from '../lib/storage';

import * as CryptoHelpers from '../lib/system/crypto-helpers';
import * as ObjectUtils from '../lib/util/object';
import * as TypeChecks from '../lib/util/type-checks';
import * as StorageTestInit from './_helpers';

// Load the logger module - it will listen on the MessageBus and log certain events
// import {start} from '../lib/logger';
// start();

const isHash = TypeChecks.isHash;

const person1: PersonId = {
    $type$: 'Person',
    email: 'winfried@mail.com'
};

const person2: PersonId = {
    $type$: 'Person',
    email: 'foo@test.com'
};

const person3: PersonId = {
    $type$: 'Person',
    email: 'demo@foox.com'
};

let email1: OneTest$Email;
let email1Hash: SHA256Hash<OneTest$Email>;

let email2: OneTest$Email;
let email2Hash: SHA256Hash<OneTest$Email>;

let email3: OneTest$Email;
let email3Hash: SHA256Hash<OneTest$Email>;

const unversionedObj: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$TestUnversioned',
    rule: [
        {
            itemprop: 'demo'
        }
    ]
};

let unversionedObjHash: SHA256Hash<Recipe>;

let refObjHash: SHA256Hash<OneTest$ReferenceTest>;
let person1Hash: SHA256Hash<Person>;
let person2Hash: SHA256Hash<Person>;
let person3Hash: SHA256Hash<Person>;
let person1IdHash: SHA256IdHash<Person>;
let person2IdHash: SHA256IdHash<Person>;
let person3IdHash: SHA256IdHash<Person>;
let clobHash1: SHA256Hash<CLOB>;
let clobHash2: SHA256Hash<CLOB>;
let blobHash1: SHA256Hash<BLOB>;
let blobHash2: SHA256Hash<BLOB>;

describe('Find accessible objects test', () => {
    before(async () => {
        try {
            clobHash1 = (await CryptoHelpers.createRandomSHA256Hash()) as SHA256Hash<CLOB>;
            clobHash2 = (await CryptoHelpers.createRandomSHA256Hash()) as SHA256Hash<CLOB>;
            blobHash1 = (await CryptoHelpers.createRandomSHA256Hash()) as SHA256Hash<BLOB>;
            blobHash2 = (await CryptoHelpers.createRandomSHA256Hash()) as SHA256Hash<BLOB>;

            await StorageTestInit.init();

            email1 = {
                $type$: 'OneTest$Email',
                messageID: 'dummy-1@dummy.com',
                from: [await ObjectUtils.calculateIdHashOfObj(person1)],
                to: [await ObjectUtils.calculateIdHashOfObj(person2)],
                subject: 'Holladiyo Didudeldei #1',
                date: 1438418318011,
                rawEmail: '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' as SHA256Hash<
                    any
                >,
                html: '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4' as SHA256Hash<
                    any
                >,
                text: '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' as SHA256Hash<
                    any
                >,
                attachment: [
                    '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71' as SHA256Hash<
                        any
                    >,
                    'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965' as SHA256Hash<
                        any
                    >
                ]
            };

            email2 = {
                $type$: 'OneTest$Email',
                messageID: 'dummy-2@dummy.com',
                from: [await ObjectUtils.calculateIdHashOfObj(person1)],
                subject: 'Holladiyo Didudeldei #2',
                date: 1438418318022,
                rawEmail: '123425d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' as SHA256Hash<
                    any
                >,
                html: '1234c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4' as SHA256Hash<
                    any
                >,
                text: '1234d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' as SHA256Hash<
                    any
                >,
                attachment: [
                    '12343c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71' as SHA256Hash<
                        any
                    >,
                    '1234eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965' as SHA256Hash<
                        any
                    >
                ]
            };

            email3 = {
                $type$: 'OneTest$Email',
                messageID: 'dummy-3@dummy.com',
                from: [await ObjectUtils.calculateIdHashOfObj(person2)],
                subject: 'Holladiyo Didudeldei #3',
                date: 1438418318033,
                rawEmail: '000025d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' as SHA256Hash<
                    any
                >,
                html: '0000c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4' as SHA256Hash<
                    CLOB
                >,
                text: '0000d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' as SHA256Hash<
                    BLOB
                >,
                attachment: [
                    '00003c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71' as SHA256Hash<
                        BLOB
                    >,
                    '0000eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965' as SHA256Hash<
                        BLOB
                    >
                ]
            };

            person1Hash = await ObjectUtils.calculateHashOfObj(person1);
            person2Hash = await ObjectUtils.calculateHashOfObj(person2);
            person3Hash = await ObjectUtils.calculateHashOfObj(person3);
            person1IdHash = await ObjectUtils.calculateIdHashOfObj(person1);
            person2IdHash = await ObjectUtils.calculateIdHashOfObj(person2);
            person3IdHash = await ObjectUtils.calculateIdHashOfObj(person3);

            email1Hash = await ObjectUtils.calculateHashOfObj(email1);
            email2Hash = await ObjectUtils.calculateHashOfObj(email2);
            email3Hash = await ObjectUtils.calculateHashOfObj(email3);
            unversionedObjHash = await ObjectUtils.calculateHashOfObj(unversionedObj);

            await createManyObjectsThroughPurePlan(
                {
                    module: '@one/identity',
                    versionMapPolicy: {'*': VERSION_UPDATES.NONE}
                },
                person1,
                person2,
                person3,
                email1,
                email2,
                email3,
                unversionedObj
            );

            const refObjResult = await createSingleObjectThroughPurePlan(
                {
                    module: '@one/identity',
                    versionMapPolicy: {'*': VERSION_UPDATES.NONE}
                },
                {
                    $type$: 'OneTest$ReferenceTest',
                    versionedRef: [
                        email1Hash,
                        email2Hash,
                        email3Hash,
                        person1Hash,
                        person2Hash,
                        person3Hash
                    ],
                    unversionedRef: [unversionedObjHash],
                    idRef: [await ObjectUtils.calculateIdHashOfObj(email3)],
                    clob: [clobHash1, clobHash2],
                    blob: [blobHash1, blobHash2]
                }
            );

            refObjHash = refObjResult.hash;
        } catch (err) {
            // eslint-disable-next-line no-console
            console.error(err);
            throw err;
        }
    });

    // it('should find nothing when no rights exist', async () => {
    //     const accessibleHashes1 = await FindAccessObjects.findForPerson(person1IdHash);
    //     const accessibleHashes2 = await FindAccessObjects.findForPerson(person2IdHash);
    //
    //     expect(accessibleHashes1).to.deep.equal([]);
    //     expect(accessibleHashes2).to.deep.equal([]);
    // });

    it('should create access rights', async () => {
        const accessResult = await createManyObjectsThroughPurePlan(
            {
                module: '@one/access',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
            },
            [
                {
                    // Email 1
                    object: email1Hash,
                    person: [
                        // Person 1: winfried@mail.com
                        person1IdHash,
                        // Person 2: foo@test.com
                        person2IdHash
                    ],
                    mode: SET_ACCESS_MODE.REPLACE
                },
                {
                    // Email 2
                    object: email2Hash,
                    person: [
                        // Person 1: winfried@mail.com
                        person1IdHash
                    ],
                    mode: SET_ACCESS_MODE.REPLACE
                },
                {
                    // Email 3
                    object: email3Hash,
                    person: [
                        // Person 2: foo@test.com
                        person2IdHash
                    ],
                    mode: SET_ACCESS_MODE.REPLACE
                },
                {
                    // OneTest$ReferenceTest object
                    object: refObjHash,
                    person: [
                        // Person 1: winfried@mail.com
                        person1IdHash
                    ],
                    mode: SET_ACCESS_MODE.REPLACE
                },
                {
                    // Unversioned object
                    object: unversionedObjHash,
                    person: [
                        // Person 2: foo@test.com
                        person2IdHash
                    ],
                    mode: SET_ACCESS_MODE.REPLACE
                }
            ]
        );

        expect(accessResult.length).to.equal(5);

        // Email 1 <= Person 1 and 2
        expect(accessResult[0].obj).to.deep.equal({
            $type$: 'AccessMutable',
            object: email1Hash,
            person: [person1IdHash, person2IdHash],
            group: []
        });

        // Email 2 <= Person 1
        expect(accessResult[1].obj).to.deep.equal({
            $type$: 'AccessMutable',
            object: email2Hash,
            person: [person1IdHash],
            group: []
        });

        // Email 3 <= Person 2
        expect(accessResult[2].obj).to.deep.equal({
            $type$: 'AccessMutable',
            object: email3Hash,
            person: [person2IdHash],
            group: []
        });

        // OneTest$ReferenceTest <= Person 1
        expect(accessResult[3].obj).to.deep.equal({
            $type$: 'AccessMutable',
            object: refObjHash,
            person: [person1IdHash],
            group: []
        });

        // OneTest$ReferenceTest <= Recipe
        expect(accessResult[4].obj).to.deep.equal({
            $type$: 'Access',
            object: unversionedObjHash,
            person: [person2IdHash],
            group: []
        });
    });

    it('should find all accessible Access object hashes (no group)', async () => {
        const accessibleHashes1 = await FindAccessObjects.findForPerson(person1IdHash);
        const accessibleHashes2 = await FindAccessObjects.findForPerson(person2IdHash);

        const email1Access: Access = {
            $type$: 'AccessMutable',
            object: email1Hash,
            person: [person1IdHash, person2IdHash],
            group: []
        };

        const email2Access: Access = {
            $type$: 'AccessMutable',
            object: email2Hash,
            person: [person1IdHash],
            group: []
        };

        const email3Access: Access = {
            $type$: 'AccessMutable',
            object: email3Hash,
            person: [person2IdHash],
            group: []
        };

        const refObjAccess: Access = {
            $type$: 'AccessMutable',
            object: refObjHash,
            person: [person1IdHash],
            group: []
        };

        const unversionedObjAccess: Access = {
            $type$: 'Access',
            object: unversionedObjHash,
            person: [person2IdHash],
            group: []
        };

        // TODO
        expect(accessibleHashes1.map(({hash, idHash}) => hash + ',' + idHash).sort()).to.deep.equal(
            [
                (await ObjectUtils.calculateHashOfObj(email1Access)) +
                    ',' +
                    (await ObjectUtils.calculateIdHashOfObj(email1Access)),
                (await ObjectUtils.calculateHashOfObj(email2Access)) +
                    ',' +
                    (await ObjectUtils.calculateIdHashOfObj(email2Access)),
                (await ObjectUtils.calculateHashOfObj(refObjAccess)) +
                    ',' +
                    (await ObjectUtils.calculateIdHashOfObj(refObjAccess))
            ].sort()
        );

        expect(
            accessibleHashes1.map(({hash, idHash, timestamp}) => [
                isHash(hash),
                isHash(idHash),
                typeof timestamp
            ])
        ).to.deep.equal([
            [true, true, 'number'],
            [true, true, 'number'],
            [true, true, 'number']
        ]);

        expect(accessibleHashes2.map(({hash, idHash}) => hash + ',' + idHash).sort()).to.deep.equal(
            [
                (await ObjectUtils.calculateHashOfObj(email3Access)) +
                    ',' +
                    (await ObjectUtils.calculateIdHashOfObj(email3Access)),
                (await ObjectUtils.calculateHashOfObj(email1Access)) +
                    ',' +
                    (await ObjectUtils.calculateIdHashOfObj(email1Access)),
                (await ObjectUtils.calculateHashOfObj(unversionedObjAccess)) +
                    ',' +
                    (await ObjectUtils.calculateIdHashOfObj(unversionedObjAccess))
            ].sort()
        );

        expect(
            accessibleHashes2.map(({hash, idHash, timestamp}) => [
                isHash(hash),
                isHash(idHash),
                typeof timestamp
            ])
        ).to.deep.equal([
            [true, true, 'number'],
            [true, true, 'number'],
            [true, true, 'number']
        ]);
    });

    it('should create Access object for a group', async () => {
        const group: Group = {
            $type$: 'Group',
            name: 'TestGroup1',
            person: [person2IdHash]
        };

        const groupResult = (await createSingleObjectThroughPurePlan(
            {
                module: '@one/identity',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
            },
            group
        )) as VersionedObjectResult<Group>;

        expect(typeof groupResult.timestamp).to.equal('number');
        expect(groupResult).to.deep.equal({
            hash: await ObjectUtils.calculateHashOfObj(group),
            idHash: await ObjectUtils.calculateIdHashOfObj(group),
            obj: group,
            status: 'new',
            timestamp: groupResult.timestamp
        });

        const accessResult = await createSingleObjectThroughPurePlan(
            {
                module: '@one/access',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
            },
            [
                {
                    // Email 1
                    object: email1Hash,
                    person: [person1IdHash],
                    group: [groupResult.idHash],
                    mode: SET_ACCESS_MODE.REPLACE
                }
            ]
        );

        const expectedAccessObj: Access = {
            $type$: 'AccessMutable',
            object: email1Hash,
            person: [person1IdHash],
            group: [groupResult.idHash]
        };

        expect(typeof accessResult.timestamp).to.equal('number');
        expect(accessResult).to.deep.equal({
            obj: expectedAccessObj,
            hash: await ObjectUtils.calculateHashOfObj(expectedAccessObj),
            idHash: await ObjectUtils.calculateIdHashOfObj(expectedAccessObj),
            status: 'new',
            timestamp: accessResult.timestamp
        });
    });

    it('should find all accessible Access object hashes (with group)', async () => {
        const accessibleHashes = await FindAccessObjects.findForPerson(person2IdHash);

        const email1Access: Access = {
            $type$: 'AccessMutable',
            object: email1Hash,
            person: [person1IdHash],
            group: [
                await ObjectUtils.calculateIdHashOfObj({
                    $type$: 'Group',
                    name: 'TestGroup1',
                    person: [person2IdHash]
                })
            ]
        };

        const email3Access: Access = {
            $type$: 'AccessMutable',
            object: email3Hash,
            person: [person2IdHash],
            group: []
        };

        const unversionedObjAccess: Access = {
            $type$: 'Access',
            object: unversionedObjHash,
            person: [person2IdHash],
            group: []
        };

        expect(accessibleHashes.map(({hash, idHash}) => hash + ',' + idHash).sort()).to.deep.equal(
            [
                (await ObjectUtils.calculateHashOfObj(email3Access)) +
                    ',' +
                    (await ObjectUtils.calculateIdHashOfObj(email3Access)),
                (await ObjectUtils.calculateHashOfObj(unversionedObjAccess)) +
                    ',' +
                    (await ObjectUtils.calculateIdHashOfObj(unversionedObjAccess)),
                (await ObjectUtils.calculateHashOfObj(email1Access)) +
                    ',' +
                    (await ObjectUtils.calculateIdHashOfObj(email1Access))
            ].sort()
        );

        expect(
            accessibleHashes.map(({hash, idHash, timestamp}) => [
                isHash(hash),
                isHash(idHash),
                typeof timestamp
            ])
        ).to.deep.equal([
            [true, true, 'number'],
            [true, true, 'number'],
            [true, true, 'number']
        ]);
    });

    it('should find all accessible Access object hashes with an initially empty group', async () => {
        const [groupResult, objResult, personResult] = (await createManyObjectsThroughPurePlan(
            {
                module: '@one/identity',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
            },
            {
                $type$: 'Group',
                name: 'InitiallyEmptyTestGroup',
                person: []
            },
            {
                $type$: 'OneTest$KeyValueMap',
                name: 'InitiallyEmptyTestGroupTestMap',
                item: [
                    {key: 'k1', value: ['val1', 'val2']},
                    {key: 'k1', value: ['val1']}
                ]
            },
            {
                $type$: 'Person',
                email: 'initiallyEmptyTestGroupTest@test.com'
            }
        )) as [
            VersionedObjectResult<Group>,
            UnversionedObjectResult<OneTest$KeyValueMap>,
            VersionedObjectResult<Person>
        ];

        await createSingleObjectThroughPurePlan(
            {
                module: '@one/access',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
            },
            [
                {
                    object: objResult.hash,
                    person: [],
                    group: [groupResult.idHash],
                    mode: SET_ACCESS_MODE.REPLACE
                }
            ]
        );

        const accessibleHashes = await FindAccessObjects.findForPerson(personResult.idHash);

        expect(accessibleHashes).to.be.empty;

        await createSingleObjectThroughPurePlan(
            {
                module: '@one/identity',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
            },
            {
                $type$: 'Group',
                name: 'InitiallyEmptyTestGroup',
                person: [personResult.idHash]
            }
        );

        const accessibleHashesAfter = await FindAccessObjects.findForPerson(personResult.idHash);

        expect(accessibleHashesAfter.length).to.equal(1);

        const accessObj = await getObjectWithType(accessibleHashesAfter[0].hash, 'Access');

        expect(accessObj.object).to.equal(objResult.hash);
    });

    it('should find if a given Access object is for a given Person ID', async () => {
        const accessibleHashes1 = await FindAccessObjects.findForPerson(person1IdHash);
        const accessibleHashes2 = await FindAccessObjects.findForPerson(person2IdHash);
        const accessibleHashes3 = await FindAccessObjects.findForPerson(person3IdHash);

        // INCOMPLETE TEST, only the most obvious cases

        for (const {hash} of accessibleHashes1) {
            const accessObj = await getObjectWithType(hash, ['Access', 'AccessMutable']);
            expect(await FindAccessObjects.isAccessObjectForPerson(person1IdHash, accessObj)).to.be
                .true;
        }

        for (const {hash} of accessibleHashes2) {
            const accessObj: Access = await getObjectWithType(hash, ['Access', 'AccessMutable']);
            expect(await FindAccessObjects.isAccessObjectForPerson(person2IdHash, accessObj)).to.be
                .true;
        }

        for (const {hash} of [...accessibleHashes1, ...accessibleHashes2, ...accessibleHashes3]) {
            const accessObj: Access = await getObjectWithType(hash, ['Access', 'AccessMutable']);
            expect(await FindAccessObjects.isAccessObjectForPerson(person3IdHash, accessObj)).to.be
                .false;
        }
    });

    after(() => StorageTestInit.deleteTestDB());
});
