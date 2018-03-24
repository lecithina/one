// @flow
'use strict';

const CryptoHelpers = require('../lib/system/crypto-helpers.js');

// string values because the debug output is much easier to read
const FUNCTION = {
    init: 'init',
    deleteTestDB: 'delete TestDb',
    emptyChum: 'run empty Chum',
    checkExistence: 'check existence',
    createObj: 'create object',
    onGoingChum: 'forever Chum'
};

module.exports.FUNCTION = FUNCTION;

module.exports.Configuration = {
    testConnection: {
        host: '127.0.0.1',
        port: 8000
    },
    alice: {
        person: {
            type: 'Person',
            email: 'alice@mail.com',
            name: 'Alice',
            secret: CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
        },
        instance: {
            type: 'Instance',
            name: 'MainAlice'
        },
        initialDataObj: {
            email: 'alice@mail.com',
            instanceName: 'MainAlice',
            directory: 'Alice',
            createIfMissing: true
        }
    },
    bob: {
        person: {
            type: 'Person',
            email: 'bob@mail.com',
            name: 'Bob',
            secret: CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
        },
        instance: {
            type: 'Instance',
            name: 'MainBob'
        },
        initialDataObj: {
            email: 'bob@mail.com',
            instanceName: 'MainBob',
            directory: 'Bob',
            createIfMissing: true
        }
    }
};
