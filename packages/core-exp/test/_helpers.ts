/*
  eslint-disable no-console,
  global-require,
  @typescript-eslint/no-var-requires,
  @typescript-eslint/no-use-before-define,
  @typescript-eslint/no-unsafe-call
 */

import {AnyObject, Instance, Module, OneObjectTypeNames, SHA256Hash} from '@OneCoreTypes';
import {closeInstance, initInstance} from '../lib/instance';
import {
    createSingleObjectThroughPurePlan,
    VERSION_UPDATES,
    VersionedObjectResult
} from '../lib/storage';
import * as StorageBase from '../lib/system/storage-base';
import {retry} from '../lib/util/promise';
import {getObjTypeName, isNumber} from '../lib/util/type-checks-basic';
import * as TestTypes from './_register-types';

// eslint-disable-next-line no-var
declare var WorkerGlobalScope: any;

// Just requiring the module starts the server at it's default values so that it can run as a
// standalone script as well.
const isBrowser =
    (typeof window !== 'undefined' && getObjTypeName(window) === 'Window') ||
    (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope);

const defaultDbName = 'testDb';

function deleteBrowserDb(dbKey: string = defaultDbName): Promise<void> {
    return new Promise((resolve, reject) => {
        closeInstance();

        let database = null;

        try {
            database = (StorageBase as AnyObject).getDbInstance();
        } catch (ignore) {
            // ignore
        }

        // After tests the database still is open and must be closed. Before tests the value
        // is "null".
        if (database !== null) {
            database.close();
        }

        const request = indexedDB.deleteDatabase(dbKey);

        request.onerror = event => {
            reject(event);
        };

        request.onsuccess = _event => {
            resolve();
        };
    });
}

function deleteNodeJsDb(folder: string = defaultDbName): Promise<void> {
    // The require is inside the function so that it is not executed unless the function is
    // executed. This way the file works in non-node.js environments too.
    // THIS IS WRITTEN IN THIS CONVOLUTED WAY to prevent SystemJS (browser) from trying to load
    // those modules when it looks for imported modules with static parsing.
    const nodeModules = ['fs', 'path'] as any[];
    const fs = require(nodeModules.shift());
    const path = require(nodeModules.shift());

    function deleteFile(dir: string, file: string): Promise<void> {
        return new Promise((resolve, reject) => {
            const filePath = path.join(dir, file);

            fs.lstat(filePath, (err: NodeJS.ErrnoException, stats: AnyObject) => {
                if (err) {
                    return reject(err);
                }

                if (stats.isDirectory()) {
                    resolve(deleteDirectory(filePath));
                } else {
                    fs.unlink(filePath, (err2: NodeJS.ErrnoException) => {
                        if (err2) {
                            return reject(err2);
                        }
                        resolve();
                    });
                }
            });
        });
    }

    function deleteDirectory(dir: string): Promise<void> {
        return new Promise((resolve, reject) => {
            fs.readdir(dir, (err: NodeJS.ErrnoException, files: string[]) => {
                if (err && err.code === 'ENOENT') {
                    return resolve();
                } else if (err) {
                    return reject(err);
                }

                Promise.all(files.map(file => deleteFile(dir, file)))
                    .then(() => {
                        fs.rmdir(dir, (err2: NodeJS.ErrnoException) => {
                            if (err2) {
                                return reject(err2);
                            }

                            resolve();
                        });
                    })
                    // Catches deleteFile() errors only, rmdir() rejects/resolves into the outer
                    // Promise of deleteDirectory()
                    .catch(reject);
            });
        });
    }

    const dir = folder.includes('test') ? folder : path.join('test', folder);

    closeInstance();

    return retry(
        () =>
            deleteDirectory(dir).catch((err: NodeJS.ErrnoException) => {
                if (err.code !== 'ENOENT') {
                    throw err;
                }
            }),
        {
            delay: 250
        }
    );
}

export const deleteTestDB = isBrowser ? deleteBrowserDb : deleteNodeJsDb;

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
    name?: string;
    dbKey?: string;
    addTypes?: boolean;
    deleteDb?: boolean;
    encryptStorage?: boolean;
    initiallyEnabledReverseMapTypes?: Array<[OneObjectTypeNames, null | Set<string>]>;
}

/**
 * @param {object} [options={}]
 * @param {string} [options.email]
 * @param {string} [options.secret]
 * @param {string} [options.name]
 * @param {string} [options.dbKey]
 * @param {boolean} [options.addTypes=true]
 * @param {boolean} [options.deleteDb=true]
 * @param {boolean} [options.encryptStorage=false]
 * @param {Array} [options.initiallyEnabledReverseMapTypes]
 * @returns {Promise<Instance>}
 */
export async function init({
    email = 'test@test.com',
    secret = 'SECRET PASSWORD',
    name = 'test',
    dbKey = defaultDbName,
    addTypes = true,
    deleteDb = true,
    encryptStorage = isBrowser,
    initiallyEnabledReverseMapTypes = [
        ['OneTest$Email', null],
        ['OneTest$ReferenceTest', null],
        ['Plan', null]
    ]
}: StorageHelpersInitOpts = {}): Promise<Instance> {
    if (deleteDb) {
        await module.exports.deleteTestDB(dbKey);
    }

    const instanceObj = await initInstance({
        name,
        email,
        secret,
        wipeStorage: deleteDb,
        encryptStorage,
        directory: isBrowser ? dbKey : 'test/' + dbKey,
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
