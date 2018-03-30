// @flow
'use strict';

/*::
import type {
    ChumObj, PersonObj, AccessObj, IdReferenceObj, ReferenceObjUnion
} from '../lib/object-recipes.js.flow';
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
    onGoingChum: 'forever Chum'
};

module.exports.FUNCTION = FUNCTION;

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
