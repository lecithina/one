/* eslint-disable no-await-in-loop, no-console, @typescript-eslint/no-var-requires */

import {expect} from 'chai';

// Load the logger module - it will listen on the MessageBus and log certain events
// import {start} from '../lib/logger';
// start();

import {Access, Group, Person, Recipe, SHA256Hash, OneTest$Email} from '@OneCoreTypes';

import * as CryptoHelpers from '../lib/system/crypto-helpers';
import * as ObjectUtils from '../lib/util/object';
import * as FindAccessObjects from '../lib/find-access-objects';
import * as TypeChecks from '../lib/util/type-checks';
import {
    createManyObjectsThroughPurePlan,
    createSingleObjectThroughPurePlan,
    getObjectWithType,
    SET_ACCESS_MODE,
    VERSION_UPDATES,
    VersionedObjectResult
} from '../lib/storage';
import * as StorageTestInit from './_storage-helpers';

const isHash = TypeChecks.isHash;

const person1: Person = {
    type: 'Person',
    email: 'winfried@mail.com'
};

const person2: Person = {
    type: 'Person',
    email: 'foo@test.com'
};

const person3: Person = {
    type: 'Person',
    email: 'demo@foox.com',
    name: 'Demo Foo'
};

let email1: OneTest$Email;
let email1Hash: SHA256Hash;
let email1IdHash: SHA256Hash;

let email2: OneTest$Email;
let email2Hash: SHA256Hash;
let email2IdHash: SHA256Hash;

let email3: OneTest$Email;
let email3Hash: SHA256Hash;
let email3IdHash: SHA256Hash;

const unversionedObj: Recipe = {
    type: 'Recipe',
    name: 'OneTest$TestUnversioned',
    rule: [
        {
            itemprop: 'demo'
        }
    ]
};

let unversionedObjHash: SHA256Hash;

let refObjHash: SHA256Hash;
let person1Hash: SHA256Hash;
let person1IdHash: SHA256Hash;
let person2Hash: SHA256Hash;
let person2IdHash: SHA256Hash;
let person3Hash: SHA256Hash;
let person3IdHash: SHA256Hash;
let clobHash1: SHA256Hash;
let clobHash2: SHA256Hash;
let blobHash1: SHA256Hash;
let blobHash2: SHA256Hash;

describe('Find accessible objects test', () => {
    before(async () => {
        try {
            clobHash1 = await CryptoHelpers.createRandomSHA256Hash();
            clobHash2 = await CryptoHelpers.createRandomSHA256Hash();
            blobHash1 = await CryptoHelpers.createRandomSHA256Hash();
            blobHash2 = await CryptoHelpers.createRandomSHA256Hash();

            await StorageTestInit.init();

            email1 = {
                type: 'OneTest$Email',
                messageID: 'dummy-1@dummy.com',
                from: [
                    {
                        type: 'ReferenceToId',
                        idHash: await ObjectUtils.calculateIdHashOfObj(person1)
                    }
                ],
                to: [
                    {
                        type: 'ReferenceToId',
                        idHash: await ObjectUtils.calculateIdHashOfObj(person2)
                    }
                ],
                subject: 'Holladiyo Didudeldei #1',
                date: 1438418318011,
                rawEmail: {
                    type: 'ReferenceToBlob',
                    hash: '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' as SHA256Hash
                },
                html: {
                    type: 'ReferenceToClob',
                    hash: '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4' as SHA256Hash
                },
                text: {
                    type: 'ReferenceToBlob',
                    hash: '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' as SHA256Hash
                },
                attachment: [
                    {
                        type: 'ReferenceToBlob',
                        hash: '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71' as SHA256Hash
                    },
                    {
                        type: 'ReferenceToBlob',
                        hash: 'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965' as SHA256Hash
                    }
                ]
            };

            email2 = {
                type: 'OneTest$Email',
                messageID: 'dummy-2@dummy.com',
                from: [
                    {
                        type: 'ReferenceToId',
                        idHash: await ObjectUtils.calculateIdHashOfObj(person1)
                    }
                ],
                subject: 'Holladiyo Didudeldei #2',
                date: 1438418318022,
                rawEmail: {
                    type: 'ReferenceToBlob',
                    hash: '123425d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' as SHA256Hash
                },
                html: {
                    type: 'ReferenceToClob',
                    hash: '1234c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4' as SHA256Hash
                },
                text: {
                    type: 'ReferenceToBlob',
                    hash: '1234d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' as SHA256Hash
                },
                attachment: [
                    {
                        type: 'ReferenceToBlob',
                        hash: '12343c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71' as SHA256Hash
                    },
                    {
                        type: 'ReferenceToBlob',
                        hash: '1234eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965' as SHA256Hash
                    }
                ]
            };

            email3 = {
                type: 'OneTest$Email',
                messageID: 'dummy-3@dummy.com',
                from: [
                    {
                        type: 'ReferenceToId',
                        idHash: await ObjectUtils.calculateIdHashOfObj(person2)
                    }
                ],
                subject: 'Holladiyo Didudeldei #3',
                date: 1438418318033,
                rawEmail: {
                    type: 'ReferenceToBlob',
                    hash: '000025d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' as SHA256Hash
                },
                html: {
                    type: 'ReferenceToClob',
                    hash: '0000c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4' as SHA256Hash
                },
                text: {
                    type: 'ReferenceToBlob',
                    hash: '0000d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' as SHA256Hash
                },
                attachment: [
                    {
                        type: 'ReferenceToBlob',
                        hash: '00003c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71' as SHA256Hash
                    },
                    {
                        type: 'ReferenceToBlob',
                        hash: '0000eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965' as SHA256Hash
                    }
                ]
            };

            person1Hash = await ObjectUtils.calculateHashOfObj(person1);
            person1IdHash = await ObjectUtils.calculateIdHashOfObj(person1);
            person2Hash = await ObjectUtils.calculateHashOfObj(person2);
            person2IdHash = await ObjectUtils.calculateIdHashOfObj(person2);
            person3Hash = await ObjectUtils.calculateHashOfObj(person3);
            person3IdHash = await ObjectUtils.calculateIdHashOfObj(person3);

            email1Hash = await ObjectUtils.calculateHashOfObj(email1);
            email1IdHash = await ObjectUtils.calculateIdHashOfObj(email1);
            email2Hash = await ObjectUtils.calculateHashOfObj(email2);
            email2IdHash = await ObjectUtils.calculateIdHashOfObj(email2);
            email3Hash = await ObjectUtils.calculateHashOfObj(email3);
            email3IdHash = await ObjectUtils.calculateIdHashOfObj(email3);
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
                    type: 'OneTest$ReferenceTest',
                    versionedRef: [
                        [person1Hash, person1IdHash],
                        [person2Hash, person2IdHash],
                        [person3Hash, person3IdHash],
                        [email1Hash, email1IdHash],
                        [email2Hash, email2IdHash],
                        [email3Hash, email3IdHash]
                    ].map(([hash, _idHash]) => ({
                        type: 'Reference',
                        hash
                    })),
                    unversionedRef: [
                        {
                            type: 'Reference',
                            hash: unversionedObjHash
                        }
                    ],
                    idRef: [
                        {
                            type: 'ReferenceToId',
                            idHash: email3IdHash
                        }
                    ],
                    clob: [
                        {
                            type: 'ReferenceToClob',
                            hash: clobHash1
                        },
                        {
                            type: 'ReferenceToClob',
                            hash: clobHash2
                        }
                    ],
                    blob: [
                        {
                            type: 'ReferenceToBlob',
                            hash: blobHash1
                        },
                        {
                            type: 'ReferenceToBlob',
                            hash: blobHash2
                        }
                    ]
                }
            );

            refObjHash = refObjResult.hash;
        } catch (err) {
            // eslint-disable-next-line no-console
            console.error(err);
            throw err;
        }
    });

    it('should find nothing when no rights exist', async () => {
        const accessibleHashes1 = await FindAccessObjects.findForPerson(person1IdHash);
        const accessibleHashes2 = await FindAccessObjects.findForPerson(person2IdHash);

        expect(accessibleHashes1).to.deep.equal([]);
        expect(accessibleHashes2).to.deep.equal([]);
    });

    it('should create access rights', async () => {
        const accessResult = await createManyObjectsThroughPurePlan(
            {
                module: '@one/access',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
            },
            [
                {
                    // Email 1
                    object: {
                        type: 'Reference',
                        hash: email1Hash
                    },
                    person: [
                        {
                            // Person 1: winfried@mail.com
                            type: 'ReferenceToId',
                            idHash: person1IdHash
                        },
                        {
                            // Person 2: foo@test.com
                            type: 'ReferenceToId',
                            idHash: person2IdHash
                        }
                    ],
                    mode: SET_ACCESS_MODE.REPLACE
                },
                {
                    // Email 2
                    object: {
                        type: 'Reference',
                        hash: email2Hash
                    },
                    person: [
                        {
                            // Person 1: winfried@mail.com
                            type: 'ReferenceToId',
                            idHash: person1IdHash
                        }
                    ],
                    mode: SET_ACCESS_MODE.REPLACE
                },
                {
                    // Email 3
                    object: {
                        type: 'Reference',
                        hash: email3Hash
                    },
                    person: [
                        {
                            // Person 2: foo@test.com
                            type: 'ReferenceToId',
                            idHash: person2IdHash
                        }
                    ],
                    mode: SET_ACCESS_MODE.REPLACE
                },
                {
                    // OneTest$ReferenceTest object
                    object: {
                        type: 'Reference',
                        hash: refObjHash
                    },
                    person: [
                        {
                            // Person 1: winfried@mail.com
                            type: 'ReferenceToId',
                            idHash: person1IdHash
                        }
                    ],
                    mode: SET_ACCESS_MODE.REPLACE
                },
                {
                    // Unversioned object
                    object: {
                        type: 'Reference',
                        hash: unversionedObjHash
                    },
                    person: [
                        {
                            // Person 2: foo@test.com
                            type: 'ReferenceToId',
                            idHash: person2IdHash
                        }
                    ],
                    mode: SET_ACCESS_MODE.REPLACE
                }
            ]
        );

        expect(accessResult.length).to.equal(5);

        // Email 1 <= Person 1 and 2
        expect(accessResult[0].obj).to.deep.equal({
            type: 'AccessMutable',
            object: {
                type: 'Reference',
                hash: email1Hash
            },
            person: [
                {
                    type: 'ReferenceToId',
                    idHash: person1IdHash
                },
                {
                    type: 'ReferenceToId',
                    idHash: person2IdHash
                }
            ],
            group: []
        });

        // Email 2 <= Person 1
        expect(accessResult[1].obj).to.deep.equal({
            type: 'AccessMutable',
            object: {
                type: 'Reference',
                hash: email2Hash
            },
            person: [
                {
                    type: 'ReferenceToId',
                    idHash: person1IdHash
                }
            ],
            group: []
        });

        // Email 3 <= Person 2
        expect(accessResult[2].obj).to.deep.equal({
            type: 'AccessMutable',
            object: {
                type: 'Reference',
                hash: email3Hash
            },
            person: [
                {
                    type: 'ReferenceToId',
                    idHash: person2IdHash
                }
            ],
            group: []
        });

        // OneTest$ReferenceTest <= Person 1
        expect(accessResult[3].obj).to.deep.equal({
            type: 'AccessMutable',
            object: {
                type: 'Reference',
                hash: refObjHash
            },
            person: [
                {
                    type: 'ReferenceToId',
                    idHash: person1IdHash
                }
            ],
            group: []
        });

        // OneTest$ReferenceTest <= Recipe
        expect(accessResult[4].obj).to.deep.equal({
            type: 'Access',
            object: {
                type: 'Reference',
                hash: unversionedObjHash
            },
            person: [
                {
                    type: 'ReferenceToId',
                    idHash: person2IdHash
                }
            ],
            group: []
        });
    });

    it('should find all accessible Access object hashes (no group)', async () => {
        const accessibleHashes1 = await FindAccessObjects.findForPerson(person1IdHash);
        const accessibleHashes2 = await FindAccessObjects.findForPerson(person2IdHash);

        const email1Access: Access = {
            type: 'AccessMutable',
            object: {
                type: 'Reference',
                hash: email1Hash
            },
            person: [
                {
                    type: 'ReferenceToId',
                    idHash: person1IdHash
                },
                {
                    type: 'ReferenceToId',
                    idHash: person2IdHash
                }
            ],
            group: []
        };

        const email2Access: Access = {
            type: 'AccessMutable',
            object: {
                type: 'Reference',
                hash: email2Hash
            },
            person: [
                {
                    type: 'ReferenceToId',
                    idHash: person1IdHash
                }
            ],
            group: []
        };

        const email3Access: Access = {
            type: 'AccessMutable',
            object: {
                type: 'Reference',
                hash: email3Hash
            },
            person: [
                {
                    type: 'ReferenceToId',
                    idHash: person2IdHash
                }
            ],
            group: []
        };

        const refObjAccess: Access = {
            type: 'AccessMutable',
            object: {
                type: 'Reference',
                hash: refObjHash
            },
            person: [
                {
                    type: 'ReferenceToId',
                    idHash: person1IdHash
                }
            ],
            group: []
        };

        const unversionedObjAccess: Access = {
            type: 'Access',
            object: {
                type: 'Reference',
                hash: unversionedObjHash
            },
            person: [
                {
                    type: 'ReferenceToId',
                    idHash: person2IdHash
                }
            ],
            group: []
        };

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
        ).to.deep.equal([[true, true, 'number'], [true, true, 'number'], [true, true, 'number']]);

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
        ).to.deep.equal([[true, true, 'number'], [true, true, 'number'], [true, true, 'number']]);
    });

    it('should create Access object for a group', async () => {
        const group: Group = {
            type: 'Group',
            name: 'TestGroup1',
            personId: [
                {
                    type: 'ReferenceToId',
                    idHash: person2IdHash
                }
            ]
        };

        const groupResult: VersionedObjectResult<Group> = await createSingleObjectThroughPurePlan(
            {
                module: '@one/identity',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
            },
            group
        );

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
                    object: {
                        type: 'Reference',
                        hash: email1Hash
                    },
                    person: [
                        {
                            type: 'ReferenceToId',
                            idHash: person1IdHash
                        }
                    ],
                    group: [
                        {
                            type: 'ReferenceToId',
                            idHash: groupResult.idHash
                        }
                    ],
                    mode: SET_ACCESS_MODE.REPLACE
                }
            ]
        );

        const expectedAccessObj: Access = {
            type: 'AccessMutable',
            object: {
                type: 'Reference',
                hash: email1Hash
            },
            person: [
                {
                    type: 'ReferenceToId',
                    idHash: person1IdHash
                }
            ],
            group: [
                {
                    type: 'ReferenceToId',
                    idHash: groupResult.idHash
                }
            ]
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
            type: 'AccessMutable',
            object: {
                type: 'Reference',
                hash: email1Hash
            },
            person: [
                {
                    type: 'ReferenceToId',
                    idHash: person1IdHash
                }
            ],
            group: [
                {
                    type: 'ReferenceToId',
                    idHash: await ObjectUtils.calculateIdHashOfObj({
                        type: 'Group',
                        name: 'TestGroup1',
                        personId: [
                            {
                                type: 'ReferenceToId',
                                idHash: person2IdHash
                            }
                        ]
                    })
                }
            ]
        };

        const email3Access: Access = {
            type: 'AccessMutable',
            object: {
                type: 'Reference',
                hash: email3Hash
            },
            person: [
                {
                    type: 'ReferenceToId',
                    idHash: person2IdHash
                }
            ],
            group: []
        };

        const unversionedObjAccess: Access = {
            type: 'Access',
            object: {
                type: 'Reference',
                hash: unversionedObjHash
            },
            person: [
                {
                    type: 'ReferenceToId',
                    idHash: person2IdHash
                }
            ],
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
        ).to.deep.equal([[true, true, 'number'], [true, true, 'number'], [true, true, 'number']]);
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
