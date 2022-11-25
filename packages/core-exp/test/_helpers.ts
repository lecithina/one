/*
  eslint-disable no-console,
  global-require,
  @typescript-eslint/no-var-requires,
  @typescript-eslint/no-use-before-define,
  @typescript-eslint/no-unsafe-call
 */

import {closeInstance, deleteInstance, initInstance} from '../lib/instance';
import {PLATFORMS} from '../lib/platforms';
import type {
    Instance,
    Module,
    OneObjectTypeNames,
    OneVersionedObjectTypeNames,
    Recipe
} from '../lib/recipes';
import type {VersionedObjectResult} from '../lib/storage';
import {createSingleObjectThroughPurePlan, VERSION_UPDATES} from '../lib/storage';
import {platform} from '../lib/system/platform';
import * as StorageBase from '../lib/system/storage-base';
import type {AnyObject} from '../lib/util/object';
import type {SHA256Hash} from '../lib/util/type-checks';
import {isNumber} from '../lib/util/type-checks-basic';
import type {HexString} from '../lib/util/arraybuffer-to-and-from-hex-string';
import * as TestTypes from './_register-types';
import {SettingsStore} from '../lib/system/settings-store';

// eslint-disable-next-line no-var, @typescript-eslint/no-unused-vars
declare var WorkerGlobalScope: any;

// Just requiring the module starts the server at its default values so that it can run as a
// standalone script as well.
// const isBrowser =
//     (typeof window !== 'undefined' && getObjTypeName(window) === 'Window') ||
//     (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope);
// @ts-ignore - To TS this will always be either true or false when it checks the values
export const isBrowser = platform === PLATFORMS.BROWSER;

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
    secret?: string;
    secretEncryptionKey?: HexString;
    publicEncryptionKey?: HexString;
    secretSignKey?: HexString;
    publicSignKey?: HexString;
    secretInstanceEncryptionKey?: HexString;
    publicInstanceEncryptionKey?: HexString;
    name?: string;
    dbKey?: string;
    addTypes?: boolean;
    deleteDb?: boolean;
    encryptStorage?: boolean;
    initialRecipes?: readonly Recipe[];
    initiallyEnabledReverseMapTypes?: Array<[OneObjectTypeNames, Set<string>]>;
    initiallyEnabledReverseMapTypesForIdObjects?: Array<[OneVersionedObjectTypeNames, Set<string>]>;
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
 * @param {Array} [options.initiallyEnabledReverseMapTypesForIdObjects]
 * @param {string|undefined} [options.publicEncryptionKey]
 * @param {string|undefined} [options.publicSignKey]
 * @param {string|undefined} [options.secretInstanceEncryptionKey]
 * @param {string|undefined} [options.publicInstanceEncryptionKey]
 * @param {Recipe[]} [options.initialRecipes]
 * @returns {Promise<Instance>}
 */
export async function init({
    email = 'test@test.com',
    secret = 'SECRET PASSWORD',
    secretEncryptionKey,
    publicEncryptionKey,
    secretSignKey,
    publicSignKey,
    secretInstanceEncryptionKey,
    publicInstanceEncryptionKey,
    name = 'test',
    dbKey = 'testDb',
    addTypes = true,
    deleteDb = true,
    encryptStorage = isBrowser,
    initialRecipes = [],
    initiallyEnabledReverseMapTypes = [
        ['OneTest$Email', new Set(['*'])],
        ['OneTest$ReferenceTest', new Set(['*'])],
        ['OneTest$VersionedReferenceTest', new Set(['*'])],
        ['Plan', new Set(['*'])]
    ],
    initiallyEnabledReverseMapTypesForIdObjects = [
        ['OneTest$VersionedReferenceTestAllId', new Set(['*'])]
    ]
}: StorageHelpersInitOpts = {}): Promise<Instance> {
    const instanceObj = await initInstance({
        name,
        email,
        secret,
        secretEncryptionKey,
        publicEncryptionKey,
        secretSignKey,
        publicSignKey,
        secretInstanceEncryptionKey,
        publicInstanceEncryptionKey,
        wipeStorage: deleteDb,
        encryptStorage,
        directory: isBrowser ? dbKey : 'test/' + dbKey,
        initialRecipes,
        initiallyEnabledReverseMapTypes: new Map(initiallyEnabledReverseMapTypes),
        initiallyEnabledReverseMapTypesForIdObjects: new Map(
            initiallyEnabledReverseMapTypesForIdObjects
        )
    });

    if (addTypes) {
        TestTypes.addTestTypes();
    }

    return instanceObj;
}

/**
 * Frontend to deleteInstance that sets teh default values to the same ones used in init(). It
 * also ignores errors if the instance does not exist, since this is just for test cleanup.
 * @param {string} instanceName
 * @param {string} email
 * @returns {Promise<void>}
 */
export async function remove(instanceName = 'test', email = 'test@test.com'): Promise<void> {
    closeInstance();

    try {
        await deleteInstance(instanceName, email);
    } catch (_) {
        // Ignore
    }

    SettingsStore.clear();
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
 * Converts a raw byte count number to an easily human-readable string.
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
 * with human-readable numbers.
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
