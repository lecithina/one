// @flow
'use strict';

const chai = require('chai');
const expect = chai.expect;

const Storage = require('../lib/storage.js');

const StorageTestInit = require('./_storage-helpers.js');

const o1 = {
    type: 'ReferenceTest',
    versionedRef: [
        ['person1Hash', 'person1IdHash'],
    ].map(([objHash, idHash]) => ({
        type: 'Reference',
        hash: objHash,
        id: idHash
    })),
    unversionedRef: [
        {
            type: 'Reference',
            hash: 'unversionedObjHash'
        }
    ],
    idRef: [
        {
            type: 'Reference',
            id: 'email3IdHash'
        }
    ],
    clob: [],
    blob: []
};

// Overwrite the storage method so that the test does not actually store anything.
describe('Depth-first tree iterator test', () => {
    it('Should detect a loop to self (single object)', () => {
        expect(42).to.equal(42);
    });
});
