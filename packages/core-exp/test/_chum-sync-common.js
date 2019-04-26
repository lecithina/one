'use strict';

/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires, @typescript-eslint/no-var-requires */

const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const Storage = require('../lib/storage.js');
const {isString} = require('../lib/util/type-checks.js');

// string values because the debug output is much easier to read
const FUNCTION = {
    init: 'init',
    deleteTestDB: 'delete TestDb',
    emptyChum: 'run empty Chum',
    grantAccess: 'grant access',
    checkExistence: 'check existence',
    createObj: 'create object',
    onGoingChum: 'forever Chum',
    performanceInfo: 'performanceInfo',
    moduleTest: 'modulTest'
};

module.exports.FUNCTION = FUNCTION;

/**
 * To be used as replacer function for JSON.stringify: Create a new object from the Error object
 * with normal properties
 * @param {string} _key
 * @param {*} value
 * @returns {Object}
 */
module.exports.errObjConverter = function (_key, value) {
    if (value instanceof Error) {
        return [
            ...new Set([
                'name',
                'message',
                'stack',
                ...Reflect.ownKeys(value).filter(isString)
            ])
        ]
        .reduce((obj, key) => {
            // @ts-ignore
            obj[key] = value[key];
            return obj;
        }, {});
    }

    return value;
};

/**
 * @param {SetAccessParam} o
 * @returns {Promise<Array<AnyObjectCreation>>}
 */
module.exports.grantAccess = async o => {
    try {
        // const result =
        return await Storage.createManyObjectsThroughPurePlan(
            {module: '@one/access'},
            [o]
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * @param {SHA256Hash} hash
 * @returns {Promise<boolean>}
 */
module.exports.checkExistence = async hash => {
    try {
        return await Storage.exists(hash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * @param {OneObjectTypes} object
 * @returns {Promise<AnyObjectCreation>}
 */
module.exports.createObj = async object => {
    try {
        return await Storage.createSingleObjectThroughPurePlan(
            {
                module: '@one/identity',
                versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE_IF_LATEST}
            },
            object
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * @returns {Promise<Object>}
 */
module.exports.getConfiguration = async () => ({
    testConnection: {
        host: '127.0.0.1',
        port: 8000
    },
    alice: {
        person: {
            type: 'Person',
            email: 'alice@mail.com',
            name: 'Alice',
            secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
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
            secret: await CryptoHelpers.createCryptoHash('hashedAndSaltedPassword')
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
});
