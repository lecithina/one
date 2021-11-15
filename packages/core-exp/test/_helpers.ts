/*
  eslint-disable no-console,
  global-require,
  @typescript-eslint/no-var-requires,
  @typescript-eslint/no-use-before-define,
  @typescript-eslint/no-unsafe-call
 */

import {initInstance, closeAndDeleteCurrentInstance} from '../lib/instance';
import {PLATFORMS} from '../lib/platforms';
import type {Instance, Module, OneObjectTypeNames, Recipe} from '../lib/recipes';
import type {VersionedObjectResult} from '../lib/storage';
import {createSingleObjectThroughPurePlan, VERSION_UPDATES} from '../lib/storage';
import {platform} from '../lib/system/platform';
import * as StorageBase from '../lib/system/storage-base';
import type {AnyObject} from '../lib/util/object';
import type {SHA256Hash} from '../lib/util/type-checks';
import {isNumber, isString} from '../lib/util/type-checks-basic';
import * as TestTypes from './_register-types';

// eslint-disable-next-line no-var, @typescript-eslint/no-unused-vars
declare var WorkerGlobalScope: any;

// Just requiring the module starts the server at it's default values so that it can run as a
// standalone script as well.
// const isBrowser =
//     (typeof window !== 'undefined' && getObjTypeName(window) === 'Window') ||
//     (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope);
// @ts-ignore - To TS this will always be either true or false when it checks the values
const isBrowser = platform === PLATFORMS.BROWSER;

const defaultDbName = 'testDb';

/**
 * @param {string} name
 * @param {string} code
 * @returns {Promise<VersionedObjectResult<Module>>}
 */
export function createCodeModule(
    name: string,
    code: string
): Promise<VersionedObjectResult<Module>> {
    return createSingleObjectThroughPurePlan(
        {
            module: '@one/module-importer',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE}
        },
        {
            moduleName: name,
            version: '1.0',
            code
        }
    );
}

export interface StorageHelpersInitOpts {
    email?: string;
    secret?: string | null;
    secretEncryptionKey?: string;
    publicEncryptionKey?: string;
    secretSignKey?: string;
    publicSignKey?: string;
    name?: string;
    dbKey?: string;
    addTypes?: boolean;
    deleteDb?: boolean;
    encryptStorage?: boolean;
    initialRecipes?: readonly Recipe[];
    initiallyEnabledReverseMapTypes?: Array<[OneObjectTypeNames, null | Set<string>]>;
}

/**
 * @returns {Promise<void>}
 */
export async function deleteTestDB(): Promise<void> {
    try {
        return await closeAndDeleteCurrentInstance();
    } catch (err) {
        if (!isString(err.message) || !err.message.startsWith('SB-NO-INIT1')) {
            throw err;
        }
    }
}

/**
 * @param {object} [options={}]
 * @param {string} [options.email]
 * @param {string|null} [options.secret]
 * @param {string} [options.name]
 * @param {string} [options.dbKey]
 * @param {boolean} [options.addTypes=true]
 * @param {boolean} [options.deleteDb=true]
 * @param {boolean} [options.encryptStorage=false]
 * @param {Array} [options.initiallyEnabledReverseMapTypes]
 * @param {string|undefined} options.publicEncryptionKey
 * @param {string|undefined} options.publicSignKey
 * @param {Recipe[]} options.initialRecipes
 * @returns {Promise<Instance>}
 */
export async function init({
    email = 'test@test.com',
    secret = 'SECRET PASSWORD',
    secretEncryptionKey,
    publicEncryptionKey,
    secretSignKey,
    publicSignKey,
    name = 'test',
    dbKey = defaultDbName,
    addTypes = true,
    deleteDb = true,
    encryptStorage = isBrowser,
    initialRecipes = [],
    initiallyEnabledReverseMapTypes = [
        ['OneTest$Email', null],
        ['OneTest$ReferenceTest', null],
        ['Plan', null]
    ]
}: StorageHelpersInitOpts = {}): Promise<Instance> {
    if (deleteDb) {
        await deleteTestDB();
    }

    const instanceObj = await initInstance({
        name,
        email,
        secret,
        secretEncryptionKey,
        publicEncryptionKey,
        secretSignKey,
        publicSignKey,
        wipeStorage: deleteDb,
        encryptStorage,
        directory: isBrowser ? dbKey : 'test/' + dbKey,
        initialRecipes,
        initiallyEnabledReverseMapTypes: new Map(initiallyEnabledReverseMapTypes)
    });

    if (addTypes) {
        TestTypes.addTestTypes();
    }

    return instanceObj;
}

/**
 * @param {string} type
 * @returns {Promise<SHA256Hash[]>}
 */
export async function getAllFileHashesOfType(type: string): Promise<SHA256Hash[]> {
    const hashes = await StorageBase.listAllObjectHashes();
    const types = await Promise.all(hashes.map(StorageBase.getFileType));
    return hashes.filter((_hash, index) => types[index] === type) as SHA256Hash[];
}

/**
 * Converts a raw byte count number to an easily human readable string.
 * Thanks to {@link https://stackoverflow.com/a/20732091/544779}
 * @param {number} size
 * @returns {string}
 */
export function humanReadablyByteCount(size: number): string {
    const i = size === 0 ? 0 : Math.floor(Math.log(size) / Math.log(1024));
    return Number(size / Math.pow(1024, i)).toFixed(2) + ' ' + ['B', 'kB', 'MB', 'GB', 'TB'][i];
}

/**
 * Convert an object one level deep and with numeric values to a string for debugging output
 * with human readable numbers.
 * @param {AnyObject} obj
 * @returns {string}
 */
export function objWithNumberValuesToReadableStr(obj: AnyObject): string {
    return Object.keys(obj)
        .map(key =>
            isNumber(obj[key])
                ? `${key}: ${humanReadablyByteCount(obj[key])}`
                : JSON.stringify(obj[key])
        )
        .join(', ');
}
