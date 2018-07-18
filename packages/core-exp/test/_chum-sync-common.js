// @flow
'use strict';

/*::
import type {
    ChumObj, PersonObj, AccessObj, IdReferenceObj, ReferenceObjUnion
} from '../lib/core-types.js.flow';
import type {
    ObjectCreation, SetAccessMode, SetAccessParam, VersionedObjectCreation
} from '../lib/storage.js.flow';
import type {ProcessComRequest, ProcessComResponse} from './chum-sync-alice-test.js';
 */

const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const Storage = require('../lib/storage.js');

// string values because the debug output is much easier to read
const FUNCTION = {
    init: 'init',
    deleteTestDB: 'delete TestDb',
    emptyChum: 'run empty Chum',
    grantAccess: 'grant access',
    checkExistence: 'check existence',
    createObj: 'create object',
    onGoingChum: 'forever Chum',
    performanceInfo: 'performanceInfo'
};

module.exports.FUNCTION = FUNCTION;

// To be used as replacer function for JSON.stringify: Create a new object from the Error object
// with normal properties
module.exports.errObjConverter = function (key/*: string*/, value/*: mixed*/) {
    if (value instanceof Error) {
        return [...new Set(['name', 'message', 'stack', ...Reflect.ownKeys(value)])]
        .reduce((obj, key) => {
            obj[key] = value[key];
            return obj;
        }, {});
    }

    return value;
};

module.exports.grantAccess = async ({
    object, person, group, mode
}/*: {
    object:ReferenceObjUnion,person:IdReferenceObj[],group:IdReferenceObj[],mode: SetAccessMode
}*/) => {
    try {
        // const result/*: Array<VersionedObjectCreation<AccessObj>>*/ =
        return await Storage.createManyObjectsThroughPlan(
            {module: 'lib/access'},
            [{object, person, group, mode}]
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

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

module.exports.additionalRecipes = [{
    type: 'Recipe',
    name: 'ClobAttachment',
    rule: [
        {
            type: 'RecipeRule',
            itemprop: 'dataType',
            valueType: 'string'
        },
        {
            type: 'RecipeRule',
            itemprop: 'data',
            clobLink: true
        }
    ]},
    {
        type: 'Recipe',
        name: 'BlobAttachment',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'dataType',
                valueType: 'string'
            },
            {
                type: 'RecipeRule',
                itemprop: 'data',
                blobLink: true
            }
        ]}
];
