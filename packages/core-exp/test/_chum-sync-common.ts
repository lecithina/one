'use strict';

/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires, @typescript-eslint/no-var-requires */

import * as CryptoHelpers from '../lib/system/crypto-helpers';
import * as Storage from '../lib/storage';
import {isString} from '../lib/util/type-checks';
import {AnyObject, OneObjectTypes, SHA256Hash} from '../lib/core-types';
import {AnyObjectCreation} from '../lib/storage';

// string values because the debug output is much easier to read
export const FUNCTION = {
    init: 'init',
    deleteTestDB: 'delete TestDb',
    emptyChum: 'run empty Chum',
    grantAccess: 'grant access',
    checkExistence: 'check existence',
    createObj: 'create object',
    onGoingChum: 'forever Chum',
    performanceInfo: 'performanceInfo',
    moduleTest: 'modulTest'
} as const;

/**
 * To be used as replacer function for JSON.stringify: Create a new object from the Error object
 * with normal properties
 * @param {string} _key
 * @param {*} value
 * @returns {Object}
 */
export function errObjConverter (_key: string, value: any) {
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
}

/**
 * @param {SetAccessParam} o
 * @returns {Promise<Array<AnyObjectCreation>>}
 */
export async function grantAccess (o: AnyObject): Promise<Array<AnyObjectCreation>> {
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
}

/**
 * @param {SHA256Hash} hash
 * @returns {Promise<boolean>}
 */
export async function checkExistence (hash: SHA256Hash): Promise<boolean> {
    try {
        return await Storage.exists(hash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
}

/**
 * @param {OneObject} object
 * @returns {Promise<AnyObjectCreation>}
 */
export async function createObj (object: OneObjectTypes): Promise<AnyObjectCreation> {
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
}

/**
 * @returns {Promise<Object>}
 */
export async function getConfiguration () {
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
