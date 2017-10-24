// @flow
'use strict';

import type {SHA256Hash} from '../src/object-recipes';

/* eslint-disable no-unused-vars */

const expect = require('chai').expect;

// Load the logger module - it will listen on the MessageBus and log certain events
// require('../lib/logger.js').start();

const Storage = require('../lib/storage.js');
const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const ObjectHelpers = require('../lib/object-helpers.js');
const StorageAccess = require('../lib/storage-access.js');

const StorageTestInit = require('./_storage-helpers.js');

require('./_register-types.js').addTestTypes();

const person1 = {
    type: 'Person',
    email: 'winfried@mail.com'
};
const person1Hash = ObjectHelpers.calculateHashOfObj(person1);
const person1IdHash = ObjectHelpers.calculateIdHashOfObj(person1);

const person2 = {
    type: 'Person',
    email: 'foo@test.com'
};
const person2Hash = ObjectHelpers.calculateHashOfObj(person2);
const person2IdHash = ObjectHelpers.calculateIdHashOfObj(person2);

const email1 = {
    type: 'Email',
    messageID: 'dummy-1@dummy.com',
    from: [
        {
            type: 'Reference',
            hash: person1Hash,
            id: person1IdHash
        }
    ],
    to: [
        {
            type: 'Reference',
            hash: person2Hash,
            id: person2IdHash
        }
    ],
    subject: 'Holladiyo Didudeldei #1',
    date: 1438418318011,
    rawEmail: '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95',
    html: '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4',
    text: '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
    attachment: [
        '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71',
        'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
    ]
};
const email1Hash = ObjectHelpers.calculateHashOfObj(email1);
const email1IdHash = ObjectHelpers.calculateIdHashOfObj(email1);

const email2 = {
    type: 'Email',
    messageID: 'dummy-2@dummy.com',
    from: [
        {
            type: 'Reference',
            hash: person1Hash,
            id: person1IdHash
        }
    ],
    subject: 'Holladiyo Didudeldei #2',
    date: 1438418318022,
    rawEmail: '123425d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95',
    html: '1234c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4',
    text: '1234d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
    attachment: [
        '12343c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71',
        '1234eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
    ]
};
const email2Hash = ObjectHelpers.calculateHashOfObj(email2);
const email2IdHash = ObjectHelpers.calculateIdHashOfObj(email2);

const email3 = {
    type: 'Email',
    messageID: 'dummy-3@dummy.com',
    from: [
        {
            type: 'Reference',
            hash: person2Hash,
            id: person2IdHash
        }
    ],
    subject: 'Holladiyo Didudeldei #3',
    date: 1438418318033,
    rawEmail: '000025d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95',
    html: '0000c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4',
    text: '0000d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
    attachment: [
        '00003c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71',
        '0000eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
    ]
};
const email3Hash = ObjectHelpers.calculateHashOfObj(email3);
const email3IdHash = ObjectHelpers.calculateIdHashOfObj(email3);

const unversionedObj = {
    type: 'Recipe',
    name: 'Demo',
    rule: [
        {
            type: 'RecipeRule',
            itemprop: 'demo'
        }
    ]
};
const unversionedObjHash = ObjectHelpers.calculateHashOfObj(unversionedObj);

const clobHash1 = CryptoHelpers.createRandomHexString(64);
const clobHash2 = CryptoHelpers.createRandomHexString(64);
const blobHash1 = CryptoHelpers.createRandomHexString(64);
const blobHash2 = CryptoHelpers.createRandomHexString(64);

let refObjHash;

describe('Storage access test', () => {
    before(async () => {
        try {
            await StorageTestInit.init();

            await Storage.createManyObjectsThroughPlan(
                {
                    module: 'lib/identity',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
                },
                person1,
                person2,
                email1,
                email2,
                email3,
                unversionedObj
            );

            const refObjResult = await Storage.createSingleObjectThroughPlan(
                {
                    module: 'lib/identity',
                    versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
                },
                {
                    type: 'ReferenceTest',
                    versionedRef: [
                        [person1Hash, person1IdHash],
                        [person2Hash, person2IdHash],
                        [email1Hash, email1IdHash],
                        [email2Hash, email2IdHash],
                        [email3Hash, email3IdHash]
                    ].map(([objHash, idHash]) => ({
                        type: 'Reference',
                        hash: objHash,
                        id: idHash
                    })),
                    unversionedRef: [
                        {
                            type: 'Reference',
                            hash: unversionedObjHash
                        }
                    ],
                    idRef: [
                        {
                            type: 'Reference',
                            id: email3IdHash
                        }
                    ],
                    clob: [clobHash1, clobHash2],
                    blob: [blobHash1, blobHash2]
                }
            );

            refObjHash = refObjResult.objHash;
        } catch (err) {
            // eslint-disable-next-line no-console
            console.error(err);
            throw err;
        }
    });

    it('should create access rights', async () => {
        const accessResult = await Storage.createManyObjectsThroughPlan(
            {
                module: 'lib/access',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
            },
            [
                {
                    // Email 1
                    object: {
                        type: 'Reference',
                        hash: email1Hash,
                        id: email1IdHash
                    },
                    personOrGroup: [
                        {
                            // Person 1: winfried@mail.com
                            type: 'Reference',
                            id: person1IdHash
                        },
                        {
                            // Person 2: foo@test.com
                            type: 'Reference',
                            id: person2IdHash
                        }
                    ],
                    mode: Storage.SET_ACCESS_MODE.REPLACE
                },
                {
                    // Email 2
                    object: {
                        type: 'Reference',
                        hash: email2Hash,
                        id: email2IdHash
                    },
                    personOrGroup: [
                        {
                            // Person 1: winfried@mail.com
                            type: 'Reference',
                            id: person1IdHash
                        }
                    ],
                    mode: Storage.SET_ACCESS_MODE.REPLACE
                },
                {
                    // Email 3
                    object: {
                        type: 'Reference',
                        hash: email3Hash,
                        id: email3IdHash
                    },
                    personOrGroup: [
                        {
                            // Person 2: foo@test.com
                            type: 'Reference',
                            id: person2IdHash
                        }
                    ],
                    mode: Storage.SET_ACCESS_MODE.REPLACE
                },
                {
                    // ReferenceTest object (UNVERSIONED)
                    object: {
                        type: 'Reference',
                        hash: refObjHash
                    },
                    personOrGroup: [
                        {
                            // Person 1: winfried@mail.com
                            type: 'Reference',
                            id: person1IdHash
                        }
                    ],
                    mode: Storage.SET_ACCESS_MODE.REPLACE
                },
                {
                    // ReferenceTest object (UNVERSIONED)
                    object: {
                        type: 'Reference',
                        hash: unversionedObjHash
                    },
                    personOrGroup: [
                        {
                            // Person 2: foo@test.com
                            type: 'Reference',
                            id: person2IdHash
                        }
                    ],
                    mode: Storage.SET_ACCESS_MODE.REPLACE
                }
            ]
        );

        expect(accessResult.length).to.equal(5);

        const grantObjectHashes = await StorageTestInit.getAllFileHashesOfType('Grant');
        const grantObjects = await Promise.all(
            grantObjectHashes.sort().map((hash: SHA256Hash) => Storage.getObject(hash))
        );
        expect(grantObjects).to.deep.equal([
            {
                type: 'Grant',
                accessIsGrantedTo: {
                    type: 'Reference',
                    id: person1IdHash
                }
            },
            {
                type: 'Grant',
                accessIsGrantedTo: {
                    type: 'Reference',
                    id: person2IdHash
                }
            }
        ]);

        // A single "Access" object creation result looks like this:
        // {
        //     "obj": {
        //         "type": "Access",
        //         "object": {
        //             "type": "Reference",
        //             "hash": "...",
        //             "id": "..."
        //         },
        //         "grant": [
        //             {
        //                 "type": "Reference",
        //                 "hash": "..."
        //             }
        //         ]
        //     },
        //     "idHash": "...",
        //     "objHash": "...",
        //     "status": "new"
        // }

        // Email 1 <= Person 1 and 2
        expect(accessResult[0].obj).to.deep.equal({
            'type': 'Access',
            'object': {
                'type': 'Reference',
                'hash': email1Hash,
                'id': email1IdHash
            },
            'grant': [
                {
                    type: 'Reference',
                    hash: grantObjectHashes[0]
                },
                {
                    type: 'Reference',
                    hash: grantObjectHashes[1]
                }
            ]
        });

        // Email 2 <= Person 1
        expect(accessResult[1].obj).to.deep.equal({
            'type': 'Access',
            'object': {
                'type': 'Reference',
                'hash': email2Hash,
                'id': email2IdHash
            },
            'grant': [
                {
                    type: 'Reference',
                    hash: grantObjectHashes[0]
                }
            ]
        });

        // Email 3 <= Person 2
        expect(accessResult[2].obj).to.deep.equal({
            'type': 'Access',
            'object': {
                'type': 'Reference',
                'hash': email3Hash,
                'id': email3IdHash
            },
            'grant': [
                {
                    type: 'Reference',
                    hash: grantObjectHashes[1]
                }
            ]
        });

        // ReferenceTest <= Person 1
        expect(accessResult[3].obj).to.deep.equal({
            'type': 'Access',
            'object': {
                'type': 'Reference',
                'hash': refObjHash
            },
            'grant': [
                {
                    type: 'Reference',
                    hash: grantObjectHashes[0]
                }
            ]
        });

        // ReferenceTest <= Recipe
        expect(accessResult[4].obj).to.deep.equal({
            'type': 'Access',
            'object': {
                'type': 'Reference',
                'hash': unversionedObjHash
            },
            'grant': [
                {
                    type: 'Reference',
                    hash: grantObjectHashes[1]
                }
            ]
        });
    });

    it('should find accessible top-level ONE object hashes', async () => {
        const accessibleHashes1 = await StorageAccess.findAccessibleAccessObjHashes(person1IdHash);
        const accessibleHashes2 = await StorageAccess.findAccessibleAccessObjHashes(person2IdHash);

        const grantObjectHashes = await StorageTestInit.getAllFileHashesOfType('Grant');
        const grantObjects = await Promise.all(
            grantObjectHashes.sort().map((hash: SHA256Hash) => Storage.getObject(hash))
        );
        expect(grantObjects).to.deep.equal([
            {
                type: 'Grant',
                accessIsGrantedTo: {
                    type: 'Reference',
                    id: person1IdHash
                }
            },
            {
                type: 'Grant',
                accessIsGrantedTo: {
                    type: 'Reference',
                    id: person2IdHash
                }
            }
        ]);

        const email1Access = {
            'type': 'Access',
            'object': {
                'type': 'Reference',
                'hash': email1Hash,
                'id': email1IdHash
            },
            'grant': [
                {
                    type: 'Reference',
                    hash: grantObjectHashes[0]
                },
                {
                    type: 'Reference',
                    hash: grantObjectHashes[1]
                }
            ]
        };

        const email2Access = {
            'type': 'Access',
            'object': {
                'type': 'Reference',
                'hash': email2Hash,
                'id': email2IdHash
            },
            'grant': [
                {
                    type: 'Reference',
                    hash: grantObjectHashes[0]
                }
            ]
        };

        const email3Access = {
            'type': 'Access',
            'object': {
                'type': 'Reference',
                'hash': email3Hash,
                'id': email3IdHash
            },
            'grant': [
                {
                    type: 'Reference',
                    hash: grantObjectHashes[1]
                }
            ]
        };

        const refObjAccess = {
            'type': 'Access',
            'object': {
                'type': 'Reference',
                'hash': refObjHash
            },
            'grant': [
                {
                    type: 'Reference',
                    hash: grantObjectHashes[0]
                }
            ]
        };

        const unversionedObjAccess = {
            'type': 'Access',
            'object': {
                'type': 'Reference',
                'hash': unversionedObjHash
            },
            'grant': [
                {
                    type: 'Reference',
                    hash: grantObjectHashes[1]
                }
            ]
        };

        // Access object hashes
        expect(accessibleHashes1.sort()).to.deep.equal(
            [
                ObjectHelpers.calculateHashOfObj(email1Access),
                ObjectHelpers.calculateHashOfObj(email2Access),
                ObjectHelpers.calculateHashOfObj(refObjAccess)
            ].sort()
        );

        expect(accessibleHashes2.sort()).to.deep.equal(
            [
                ObjectHelpers.calculateHashOfObj(email1Access),
                ObjectHelpers.calculateHashOfObj(email3Access),
                ObjectHelpers.calculateHashOfObj(unversionedObjAccess)
            ].sort()
        );
    });

    it('should create a Access for a group', async () => {
        const group = {
            type: 'Group',
            name: 'TestGroup1',
            personId: [
                {type: 'Reference', id: person2IdHash}
            ]
        };

        const groupResult = await Storage.createSingleObjectThroughPlan(
            {
                module: 'lib/identity',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
            },
            group
        );

        expect(groupResult).to.deep.equal({
            objHash: ObjectHelpers.calculateHashOfObj(group),
            idHash: ObjectHelpers.calculateIdHashOfObj(group),
            obj: group,
            status: 'new'
        });

        const accessResult = await Storage.createSingleObjectThroughPlan(
            {
                module: 'lib/access',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
            },
            [
                {
                    // Email 1
                    object: {
                        type: 'Reference',
                        hash: email1Hash,
                        id: email1IdHash
                    },
                    personOrGroup: [
                        {
                            type: 'Reference',
                            id: person1IdHash
                        },
                        {
                            type: 'Reference',
                            id: groupResult.idHash
                        }
                    ],
                    mode: Storage.SET_ACCESS_MODE.REPLACE
                }
            ]
        );

        const expectedAccessObj = {
            type: 'Access',
            object: {
                type: 'Reference',
                hash: email1Hash,
                id: email1IdHash
            },
            grant: [
                {
                    type: 'Reference',
                    hash: ObjectHelpers.calculateHashOfObj({
                        type: 'Grant',
                        accessIsGrantedTo: {
                            type: 'Reference',
                            id: person1IdHash
                        }
                    })
                },
                {
                    type: 'Reference',
                    hash: ObjectHelpers.calculateHashOfObj({
                        type: 'Grant',
                        accessIsGrantedTo: {
                            type: 'Reference',
                            id: groupResult.idHash
                        }
                    })
                }
            ]
        };

        expect(accessResult).to.deep.equal({
            obj: expectedAccessObj,
            objHash: ObjectHelpers.calculateHashOfObj(expectedAccessObj),
            idHash: ObjectHelpers.calculateIdHashOfObj(expectedAccessObj),
            status: 'new'
        });
    });

    it('should correctly report hasAccess', async () => {
        const hasAccessPerson1Email1 = await StorageAccess.hasAccess(
            person1IdHash, {hash: email1Hash, idHash: email1IdHash}
        );

        expect(hasAccessPerson1Email1).to.be.true;

        const hasAccessPerson1Email2 = await StorageAccess.hasAccess(
            person1IdHash, {hash: email2Hash, idHash: email2IdHash}
        );

        expect(hasAccessPerson1Email2).to.be.true;

        const hasAccessPerson1Email3 = await StorageAccess.hasAccess(
            person1IdHash, {hash: email3Hash, idHash: email3IdHash}
        );

        expect(hasAccessPerson1Email3).to.be.false;

        const hasAccessPerson1RefObj = await StorageAccess.hasAccess(
            person1IdHash, {hash: refObjHash}
        );

        expect(hasAccessPerson1RefObj).to.be.true;

        const hasAccessPerson1RecipeObj = await StorageAccess.hasAccess(
            person1IdHash, {hash: unversionedObjHash}
        );

        expect(hasAccessPerson1RecipeObj).to.be.false;

        const hasAccessPerson2Email1 = await StorageAccess.hasAccess(
            person2IdHash, {hash: email1Hash, idHash: email1IdHash}
        );
        const hasAccessPerson2Email2 = await StorageAccess.hasAccess(
            person2IdHash, {hash: email2Hash, idHash: email2IdHash}
        );
        const hasAccessPerson2Email3 = await StorageAccess.hasAccess(
            person2IdHash, {hash: email3Hash, idHash: email3IdHash}
        );
        const hasAccessPerson2RefObj = await StorageAccess.hasAccess(
            person2IdHash, {hash: refObjHash}
        );
        const hasAccessPerson2RecipeObj = await StorageAccess.hasAccess(
            person2IdHash, {hash: unversionedObjHash}
        );

        expect(hasAccessPerson2Email1).to.be.true;
        expect(hasAccessPerson2Email2).to.be.false;
        expect(hasAccessPerson2Email3).to.be.true;
        expect(hasAccessPerson2RefObj).to.be.false;
        expect(hasAccessPerson2RecipeObj).to.be.true;
    });

    false && it('should correctly report hasPathAccess', async () => {
        // Person 1: Email 1, Email 2, ReferenceTest

        expect(
            await StorageAccess.hasPathAccess(person1IdHash, [email1Hash], email1IdHash)
        ).to.be.true;
        expect(
            await StorageAccess.hasPathAccess(person1IdHash, [email2Hash], email2IdHash)
        ).to.be.true;
        expect(
            await StorageAccess.hasPathAccess(person1IdHash, [email3Hash], email3IdHash)
        ).to.be.false;
        expect(
            await StorageAccess.hasPathAccess(person1IdHash, [refObjHash])
        ).to.be.true;
        expect(
            await StorageAccess.hasPathAccess(person1IdHash, [unversionedObjHash])
        ).to.be.false;

        expect(
            await StorageAccess.hasPathAccess(
                person1IdHash,
                [email1Hash, '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95'],
                email1IdHash
            )
        ).to.be.true;
        expect(
            await StorageAccess.hasPathAccess(
                person1IdHash,
                [email2Hash, '123425d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95'],
                email2IdHash
            )
        ).to.be.true;
        expect(
            await StorageAccess.hasPathAccess(
                person1IdHash,
                [email3Hash, '000025d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95'],
                email3IdHash
            )
        ).to.be.false;

        // Person 2: Email 1, Email 3

        expect(
            await StorageAccess.hasPathAccess(person2IdHash, [email1Hash], email1IdHash)
        ).to.be.true;
        expect(
            await StorageAccess.hasPathAccess(person2IdHash, [email2Hash], email2IdHash)
        ).to.be.false;
        expect(
            await StorageAccess.hasPathAccess(person2IdHash, [email3Hash], email3IdHash)
        ).to.be.true;
        expect(
            await StorageAccess.hasPathAccess(person2IdHash, [refObjHash])
        ).to.be.false;
        expect(
            await StorageAccess.hasPathAccess(person2IdHash, [unversionedObjHash])
        ).to.be.true;

        expect(
            await StorageAccess.hasPathAccess(
                person2IdHash,
                [email1Hash, '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95'],
                email1IdHash
            )
        ).to.be.true;
        expect(
            await StorageAccess.hasPathAccess(
                person2IdHash,
                [email2Hash, '123425d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95'],
                email2IdHash
            )
        ).to.be.false;
        expect(
            await StorageAccess.hasPathAccess(
                person2IdHash,
                [email3Hash, '000025d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95'],
                email3IdHash
            )
        ).to.be.true;

        // Person 1: ReferenceTest object

        expect(
            await StorageAccess.hasPathAccess(person1IdHash, [refObjHash, email3Hash])
        ).to.be.true;

        expect(
            await StorageAccess.hasPathAccess(
                person1IdHash,
                [
                    refObjHash,
                    email3Hash,
                    '000025d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95'
                ]
            )
        ).to.be.true;

        expect(
            await StorageAccess.hasPathAccess(person1IdHash, [refObjHash, email3Hash, person2Hash])
        ).to.be.true;
    });

    after(StorageTestInit.deleteTestDB);
});
