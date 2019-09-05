/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires, @typescript-eslint/no-var-requires */

import {AnyObject, OneObjectTypes, SHA256Hash} from '@OneCoreTypes';
import {
    AnyObjectCreation,
    createSingleObjectThroughPurePlan,
    exists,
    VERSION_UPDATES
} from '../lib/storage';
import * as CryptoHelpers from '../lib/system/crypto-helpers';
import {isString} from '../lib/util/type-checks';
import {VersionUpdatePolicyValues} from '../src/storage';

// string values because the debug output is much easier to read
export const FUNCTION = {
    init: 'init',
    deleteTestDB: 'delete TestDb',
    emptyChum: 'run empty Chum',
    grantAccess: 'grant access',
    checkExistence: 'check existence',
    createObj: 'create object',
    getAllVersionMapEntries: 'getAllVersionMapEntries',
    onGoingChum: 'forever Chum',
    moduleTest: 'modulTest'
} as const;

/**
 * To be used as replacer function for JSON.stringify: Create a new object from the Error object
 * with normal properties
 * @param {string} _key
 * @param {*} value
 * @returns {object}
 */
export function errObjConverter(_key: string, value: any): AnyObject {
    if (value instanceof Error) {
        return [
            ...new Set(['name', 'message', 'stack', ...Reflect.ownKeys(value).filter(isString)])
        ].reduce((obj, key) => {
            (obj as AnyObject)[key] = (value as AnyObject)[key];
            return obj;
        }, {});
    }

    return value;
}

/**
 * @param {SHA256Hash} hash
 * @returns {Promise<boolean>}
 */
export async function checkExistence(hash: SHA256Hash): Promise<boolean> {
    return await exists(hash);
}

/**
 * @param {OneObject} object
 * @param {VersionMapUpdatePolicy} [policy=VERSION_UPDATES.NONE_IF_LATEST]
 * @returns {Promise<AnyObjectCreation>}
 */
export async function createObj(
    object: OneObjectTypes,
    policy: VersionUpdatePolicyValues = VERSION_UPDATES.NONE_IF_LATEST
): Promise<AnyObjectCreation> {
    return await createSingleObjectThroughPurePlan(
        {
            module: '@one/identity',
            versionMapPolicy: {'*': policy}
        },
        object
    );
}

/**
 * @returns {Promise<object>}
 */
export async function getConfiguration(): Promise<AnyObject> {
    return {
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
    } as const;
}
