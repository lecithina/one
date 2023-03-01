/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires, @typescript-eslint/no-var-requires */

import {isVersionedObject} from '../lib/object-recipes';
import type {Instance, OneObjectTypes, Person} from '../lib/recipes';
import type {AnyObjectCreation} from '../lib/storage-base-common';
import {storeUnversionedObject} from '../lib/storage-unversioned-objects';
import {storeVersionedObject} from '../lib/storage-versioned-objects';
import type {AnyObject} from '../lib/util/object';
import {isString} from '../lib/util/type-checks-basic';
import type {VersionUpdatePolicyValues} from '../lib/version-map-updater';
import {VERSION_UPDATES} from '../lib/version-map-updater';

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
    reportMemoryUsage: 'report memory usage'
} as const;

export const CONFIGURATION = {
    testConnection: {
        host: 'localhost',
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
            instanceName: 'MainAlice'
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
            instanceName: 'MainBob'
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
 * @param {OneObject} object
 * @param {VersionMapUpdatePolicy} [policy=VERSION_UPDATES.NONE_IF_LATEST]
 * @returns {Promise<AnyObjectCreation>}
 */
export async function createObj<T extends OneObjectTypes>(
    object: T,
    policy: VersionUpdatePolicyValues = VERSION_UPDATES.NONE_IF_LATEST
): Promise<AnyObjectCreation<T>> {
    return (
        isVersionedObject(object)
            ? await storeVersionedObject(object, policy)
            : await storeUnversionedObject(object)
    ) as AnyObjectCreation<T>;
}
