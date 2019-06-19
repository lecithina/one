"use strict";

var _chai = require("chai");

var CryptoHelpers = require("../lib/system/crypto-helpers");

var ObjectUtils = require("../lib/util/object");

var FindAccessObjects = require("../lib/find-access-objects");

var TypeChecks = require("../lib/util/type-checks");

var _storage = require("../lib/storage");

var StorageTestInit = require("./_storage-helpers");

const isHash = TypeChecks.isHash;
const person1 = {
  type: 'Person',
  email: 'winfried@mail.com'
};
const person2 = {
  type: 'Person',
  email: 'foo@test.com'
};
const person3 = {
  type: 'Person',
  email: 'demo@foox.com',
  name: 'Demo Foo'
};
let email1;
let email1Hash;
let email1IdHash;
let email2;
let email2Hash;
let email2IdHash;
let email3;
let email3Hash;
let email3IdHash;
const unversionedObj = {
  type: 'Recipe',
  name: 'OneTest$TestUnversioned',
  rule: [{
    itemprop: 'demo'
  }]
};
let unversionedObjHash;
let refObjHash;
let person1Hash;
let person1IdHash;
let person2Hash;
let person2IdHash;
let person3Hash;
let person3IdHash;
let clobHash1;
let clobHash2;
let blobHash1;
let blobHash2;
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
        from: [{
          type: 'ReferenceToId',
          idHash: await ObjectUtils.calculateIdHashOfObj(person1)
        }],
        to: [{
          type: 'ReferenceToId',
          idHash: await ObjectUtils.calculateIdHashOfObj(person2)
        }],
        subject: 'Holladiyo Didudeldei #1',
        date: 1438418318011,
        rawEmail: {
          type: 'ReferenceToBlob',
          hash: '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95'
        },
        html: {
          type: 'ReferenceToClob',
          hash: '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4'
        },
        text: {
          type: 'ReferenceToBlob',
          hash: '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
        },
        attachment: [{
          type: 'ReferenceToBlob',
          hash: '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71'
        }, {
          type: 'ReferenceToBlob',
          hash: 'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
        }]
      };
      email2 = {
        type: 'OneTest$Email',
        messageID: 'dummy-2@dummy.com',
        from: [{
          type: 'ReferenceToId',
          idHash: await ObjectUtils.calculateIdHashOfObj(person1)
        }],
        subject: 'Holladiyo Didudeldei #2',
        date: 1438418318022,
        rawEmail: {
          type: 'ReferenceToBlob',
          hash: '123425d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95'
        },
        html: {
          type: 'ReferenceToClob',
          hash: '1234c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4'
        },
        text: {
          type: 'ReferenceToBlob',
          hash: '1234d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
        },
        attachment: [{
          type: 'ReferenceToBlob',
          hash: '12343c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71'
        }, {
          type: 'ReferenceToBlob',
          hash: '1234eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
        }]
      };
      email3 = {
        type: 'OneTest$Email',
        messageID: 'dummy-3@dummy.com',
        from: [{
          type: 'ReferenceToId',
          idHash: await ObjectUtils.calculateIdHashOfObj(person2)
        }],
        subject: 'Holladiyo Didudeldei #3',
        date: 1438418318033,
        rawEmail: {
          type: 'ReferenceToBlob',
          hash: '000025d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95'
        },
        html: {
          type: 'ReferenceToClob',
          hash: '0000c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4'
        },
        text: {
          type: 'ReferenceToBlob',
          hash: '0000d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
        },
        attachment: [{
          type: 'ReferenceToBlob',
          hash: '00003c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71'
        }, {
          type: 'ReferenceToBlob',
          hash: '0000eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
        }]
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
      await (0, _storage.createManyObjectsThroughPurePlan)({
        module: '@one/identity',
        versionMapPolicy: {
          '*': _storage.VERSION_UPDATES.NONE
        }
      }, person1, person2, person3, email1, email2, email3, unversionedObj);
      const refObjResult = await (0, _storage.createSingleObjectThroughPurePlan)({
        module: '@one/identity',
        versionMapPolicy: {
          '*': _storage.VERSION_UPDATES.NONE
        }
      }, {
        type: 'OneTest$ReferenceTest',
        versionedRef: [[person1Hash, person1IdHash], [person2Hash, person2IdHash], [person3Hash, person3IdHash], [email1Hash, email1IdHash], [email2Hash, email2IdHash], [email3Hash, email3IdHash]].map(([hash, _idHash]) => ({
          type: 'Reference',
          hash
        })),
        unversionedRef: [{
          type: 'Reference',
          hash: unversionedObjHash
        }],
        idRef: [{
          type: 'ReferenceToId',
          idHash: email3IdHash
        }],
        clob: [{
          type: 'ReferenceToClob',
          hash: clobHash1
        }, {
          type: 'ReferenceToClob',
          hash: clobHash2
        }],
        blob: [{
          type: 'ReferenceToBlob',
          hash: blobHash1
        }, {
          type: 'ReferenceToBlob',
          hash: blobHash2
        }]
      });
      refObjHash = refObjResult.hash;
    } catch (err) {
      console.error(err);
      throw err;
    }
  });
  it('should find nothing when no rights exist', async () => {
    const accessibleHashes1 = await FindAccessObjects.findForPerson(person1IdHash);
    const accessibleHashes2 = await FindAccessObjects.findForPerson(person2IdHash);
    (0, _chai.expect)(accessibleHashes1).to.deep.equal([]);
    (0, _chai.expect)(accessibleHashes2).to.deep.equal([]);
  });
  it('should create access rights', async () => {
    const accessResult = await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@one/access',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE_IF_LATEST
      }
    }, [{
      object: {
        type: 'Reference',
        hash: email1Hash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person1IdHash
      }, {
        type: 'ReferenceToId',
        idHash: person2IdHash
      }],
      mode: _storage.SET_ACCESS_MODE.REPLACE
    }, {
      object: {
        type: 'Reference',
        hash: email2Hash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person1IdHash
      }],
      mode: _storage.SET_ACCESS_MODE.REPLACE
    }, {
      object: {
        type: 'Reference',
        hash: email3Hash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person2IdHash
      }],
      mode: _storage.SET_ACCESS_MODE.REPLACE
    }, {
      object: {
        type: 'Reference',
        hash: refObjHash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person1IdHash
      }],
      mode: _storage.SET_ACCESS_MODE.REPLACE
    }, {
      object: {
        type: 'Reference',
        hash: unversionedObjHash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person2IdHash
      }],
      mode: _storage.SET_ACCESS_MODE.REPLACE
    }]);
    (0, _chai.expect)(accessResult.length).to.equal(5);
    (0, _chai.expect)(accessResult[0].obj).to.deep.equal({
      type: 'AccessMutable',
      object: {
        type: 'Reference',
        hash: email1Hash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person1IdHash
      }, {
        type: 'ReferenceToId',
        idHash: person2IdHash
      }],
      group: []
    });
    (0, _chai.expect)(accessResult[1].obj).to.deep.equal({
      type: 'AccessMutable',
      object: {
        type: 'Reference',
        hash: email2Hash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person1IdHash
      }],
      group: []
    });
    (0, _chai.expect)(accessResult[2].obj).to.deep.equal({
      type: 'AccessMutable',
      object: {
        type: 'Reference',
        hash: email3Hash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person2IdHash
      }],
      group: []
    });
    (0, _chai.expect)(accessResult[3].obj).to.deep.equal({
      type: 'AccessMutable',
      object: {
        type: 'Reference',
        hash: refObjHash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person1IdHash
      }],
      group: []
    });
    (0, _chai.expect)(accessResult[4].obj).to.deep.equal({
      type: 'Access',
      object: {
        type: 'Reference',
        hash: unversionedObjHash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person2IdHash
      }],
      group: []
    });
  });
  it('should find all accessible Access object hashes (no group)', async () => {
    const accessibleHashes1 = await FindAccessObjects.findForPerson(person1IdHash);
    const accessibleHashes2 = await FindAccessObjects.findForPerson(person2IdHash);
    const email1Access = {
      type: 'AccessMutable',
      object: {
        type: 'Reference',
        hash: email1Hash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person1IdHash
      }, {
        type: 'ReferenceToId',
        idHash: person2IdHash
      }],
      group: []
    };
    const email2Access = {
      type: 'AccessMutable',
      object: {
        type: 'Reference',
        hash: email2Hash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person1IdHash
      }],
      group: []
    };
    const email3Access = {
      type: 'AccessMutable',
      object: {
        type: 'Reference',
        hash: email3Hash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person2IdHash
      }],
      group: []
    };
    const refObjAccess = {
      type: 'AccessMutable',
      object: {
        type: 'Reference',
        hash: refObjHash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person1IdHash
      }],
      group: []
    };
    const unversionedObjAccess = {
      type: 'Access',
      object: {
        type: 'Reference',
        hash: unversionedObjHash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person2IdHash
      }],
      group: []
    };
    (0, _chai.expect)(accessibleHashes1.map(({
      hash,
      idHash
    }) => hash + ',' + idHash).sort()).to.deep.equal([(await ObjectUtils.calculateHashOfObj(email1Access)) + ',' + (await ObjectUtils.calculateIdHashOfObj(email1Access)), (await ObjectUtils.calculateHashOfObj(email2Access)) + ',' + (await ObjectUtils.calculateIdHashOfObj(email2Access)), (await ObjectUtils.calculateHashOfObj(refObjAccess)) + ',' + (await ObjectUtils.calculateIdHashOfObj(refObjAccess))].sort());
    (0, _chai.expect)(accessibleHashes1.map(({
      hash,
      idHash,
      timestamp
    }) => [isHash(hash), isHash(idHash), typeof timestamp])).to.deep.equal([[true, true, 'number'], [true, true, 'number'], [true, true, 'number']]);
    (0, _chai.expect)(accessibleHashes2.map(({
      hash,
      idHash
    }) => hash + ',' + idHash).sort()).to.deep.equal([(await ObjectUtils.calculateHashOfObj(email3Access)) + ',' + (await ObjectUtils.calculateIdHashOfObj(email3Access)), (await ObjectUtils.calculateHashOfObj(email1Access)) + ',' + (await ObjectUtils.calculateIdHashOfObj(email1Access)), (await ObjectUtils.calculateHashOfObj(unversionedObjAccess)) + ',' + (await ObjectUtils.calculateIdHashOfObj(unversionedObjAccess))].sort());
    (0, _chai.expect)(accessibleHashes2.map(({
      hash,
      idHash,
      timestamp
    }) => [isHash(hash), isHash(idHash), typeof timestamp])).to.deep.equal([[true, true, 'number'], [true, true, 'number'], [true, true, 'number']]);
  });
  it('should create Access object for a group', async () => {
    const group = {
      type: 'Group',
      name: 'TestGroup1',
      personId: [{
        type: 'ReferenceToId',
        idHash: person2IdHash
      }]
    };
    const groupResult = await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE_IF_LATEST
      }
    }, group);
    (0, _chai.expect)(typeof groupResult.timestamp).to.equal('number');
    (0, _chai.expect)(groupResult).to.deep.equal({
      hash: await ObjectUtils.calculateHashOfObj(group),
      idHash: await ObjectUtils.calculateIdHashOfObj(group),
      obj: group,
      status: 'new',
      timestamp: groupResult.timestamp
    });
    const accessResult = await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/access',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE_IF_LATEST
      }
    }, [{
      object: {
        type: 'Reference',
        hash: email1Hash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person1IdHash
      }],
      group: [{
        type: 'ReferenceToId',
        idHash: groupResult.idHash
      }],
      mode: _storage.SET_ACCESS_MODE.REPLACE
    }]);
    const expectedAccessObj = {
      type: 'AccessMutable',
      object: {
        type: 'Reference',
        hash: email1Hash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person1IdHash
      }],
      group: [{
        type: 'ReferenceToId',
        idHash: groupResult.idHash
      }]
    };
    (0, _chai.expect)(typeof accessResult.timestamp).to.equal('number');
    (0, _chai.expect)(accessResult).to.deep.equal({
      obj: expectedAccessObj,
      hash: await ObjectUtils.calculateHashOfObj(expectedAccessObj),
      idHash: await ObjectUtils.calculateIdHashOfObj(expectedAccessObj),
      status: 'new',
      timestamp: accessResult.timestamp
    });
  });
  it('should find all accessible Access object hashes (with group)', async () => {
    const accessibleHashes = await FindAccessObjects.findForPerson(person2IdHash);
    const email1Access = {
      type: 'AccessMutable',
      object: {
        type: 'Reference',
        hash: email1Hash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person1IdHash
      }],
      group: [{
        type: 'ReferenceToId',
        idHash: await ObjectUtils.calculateIdHashOfObj({
          type: 'Group',
          name: 'TestGroup1',
          personId: [{
            type: 'ReferenceToId',
            idHash: person2IdHash
          }]
        })
      }]
    };
    const email3Access = {
      type: 'AccessMutable',
      object: {
        type: 'Reference',
        hash: email3Hash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person2IdHash
      }],
      group: []
    };
    const unversionedObjAccess = {
      type: 'Access',
      object: {
        type: 'Reference',
        hash: unversionedObjHash
      },
      person: [{
        type: 'ReferenceToId',
        idHash: person2IdHash
      }],
      group: []
    };
    (0, _chai.expect)(accessibleHashes.map(({
      hash,
      idHash
    }) => hash + ',' + idHash).sort()).to.deep.equal([(await ObjectUtils.calculateHashOfObj(email3Access)) + ',' + (await ObjectUtils.calculateIdHashOfObj(email3Access)), (await ObjectUtils.calculateHashOfObj(unversionedObjAccess)) + ',' + (await ObjectUtils.calculateIdHashOfObj(unversionedObjAccess)), (await ObjectUtils.calculateHashOfObj(email1Access)) + ',' + (await ObjectUtils.calculateIdHashOfObj(email1Access))].sort());
    (0, _chai.expect)(accessibleHashes.map(({
      hash,
      idHash,
      timestamp
    }) => [isHash(hash), isHash(idHash), typeof timestamp])).to.deep.equal([[true, true, 'number'], [true, true, 'number'], [true, true, 'number']]);
  });
  it('should find if a given Access object is for a given Person ID', async () => {
    const accessibleHashes1 = await FindAccessObjects.findForPerson(person1IdHash);
    const accessibleHashes2 = await FindAccessObjects.findForPerson(person2IdHash);
    const accessibleHashes3 = await FindAccessObjects.findForPerson(person3IdHash);

    for (const _ref of accessibleHashes1) {
      const {
        hash
      } = _ref;
      const accessObj = await (0, _storage.getObjectWithType)(hash, ['Access', 'AccessMutable']);
      (0, _chai.expect)((await FindAccessObjects.isAccessObjectForPerson(person1IdHash, accessObj))).to.be.true;
    }

    for (const _ref2 of accessibleHashes2) {
      const {
        hash
      } = _ref2;
      const accessObj = await (0, _storage.getObjectWithType)(hash, ['Access', 'AccessMutable']);
      (0, _chai.expect)((await FindAccessObjects.isAccessObjectForPerson(person2IdHash, accessObj))).to.be.true;
    }

    for (const _ref3 of [...accessibleHashes1, ...accessibleHashes2, ...accessibleHashes3]) {
      const {
        hash
      } = _ref3;
      const accessObj = await (0, _storage.getObjectWithType)(hash, ['Access', 'AccessMutable']);
      (0, _chai.expect)((await FindAccessObjects.isAccessObjectForPerson(person3IdHash, accessObj))).to.be.false;
    }
  });
  after(() => StorageTestInit.deleteTestDB());
});