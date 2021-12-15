/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires, @typescript-eslint/no-var-requires */

import type {Instance, OneObjectTypes, Person} from '../lib/recipes';
import type {AnyObjectCreation, VersionUpdatePolicyValues} from '../lib/storage';
import {createSingleObjectThroughPurePlan, exists, VERSION_UPDATES} from '../lib/storage';
import type {AnyObject} from '../lib/util/object';
import type {SHA256Hash, SHA256IdHash} from '../lib/util/type-checks';
import {isString} from '../lib/util/type-checks-basic';

// string values because the debug output is much easier to read
export const FUNCTION = {
    init: 'init',
    deleteTestDB: 'delete TestDb',
    emptyChum: 'run empty Chum',
    grantAccess: 'grant access',
    checkExistence: 'check existence',
    createObj: 'create object',
    getAllVersionMapEntries: 'get all version-map entries',
    onGoingChum: 'forever Chum',
    moduleTest: 'module test',
    reportMemoryUsage: 'report memory usage'
} as const;

export const CONFIGURATION = {
    testConnection: {
        host: '127.0.0.1',
        port: 8000
    },
    alice: {
        person: {
            $type$: 'Person',
            email: 'alice@mail.com'
        } as Person,
        instance: {
            $type$: 'Instance',
            name: 'MainAlice'
        } as Instance,
        initialDataObj: {
            email: 'alice@mail.com',
            instanceName: 'MainAlice',
            directory: 'Alice'
        }
    },
    bob: {
        person: {
            $type$: 'Person',
            email: 'bob@mail.com'
        } as Person,
        instance: {
            $type$: 'Instance',
            name: 'MainBob'
        } as Instance,
        initialDataObj: {
            email: 'bob@mail.com',
            instanceName: 'MainBob',
            directory: 'Bob'
        }
    }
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
 * @param {(SHA256Hash|SHA256IdHash)} hash
 * @returns {Promise<boolean>}
 */
export async function checkExistence(hash: SHA256Hash | SHA256IdHash): Promise<boolean> {
    return await exists(hash);
}

/**
 * @param {OneObject} object
 * @param {VersionMapUpdatePolicy} [policy=VERSION_UPDATES.NONE_IF_LATEST]
 * @returns {Promise<AnyObjectCreation>}
 */
export async function createObj<T extends OneObjectTypes>(
    object: T,
    policy: VersionUpdatePolicyValues = VERSION_UPDATES.NONE_IF_LATEST
): Promise<AnyObjectCreation<T>> {
    return await createSingleObjectThroughPurePlan(
        {
            module: '@one/identity',
            versionMapPolicy: {'*': policy}
        },
        object
    );
}
