'use strict';

/* eslint-disable no-console, @typescript-eslint/no-var-requires, @typescript-eslint/no-use-before-define */

import * as Instance from '../lib/instance';
import * as StorageBase from '../lib/system/storage-base';
import * as Storage from '../lib/storage';
import * as PromiseUtils from '../lib/util/promise';
import {InstanceObj, ModuleObj, SHA256Hash} from '../src/core-types';
import {VersionedObjectResult} from '../src/storage';
import * as TestTypes from './_register-types';

const isBrowser = typeof window !== 'undefined' && {}.toString.call(window) === '[object Window]';
const defaultDbName = 'testDb';

export const deleteTestDB = isBrowser ?

    (dbKey: string = defaultDbName): Promise<any> => {
        return new Promise((resolve, reject) => {
            Instance.closeInstance();

            let database = null;

            try {
                // @ts-ignore - getDbInstance only exists in the browser storage-base
                database = StorageBase.getDbInstance();
            } catch (ignore) {
                // ignore
            }

            // After tests the database still is open and must be closed. Before tests the value
            // is "null".
            if (database !== null) {
                database.close();
            }

            const request = window.indexedDB.deleteDatabase(dbKey);

            request.onerror = event => {
                reject(event);
            };

            request.onsuccess = _event => {
                resolve();
            };
        });
    } :

    (folder: string = defaultDbName) => {
        // The require is inside the function so that it is not executed unless the function is
        // executed. This way the file works in non-node.js environments too.
        // THIS IS WRITTEN IN THIS CONVOLUTED WAY to prevent SystemJS (browser) from trying to load
        // those modules when it looks for imported modules with static parsing.
        const nodeModules = ['fs', 'path'] as any[];
        const fs = require(nodeModules.shift());
        const path = require(nodeModules.shift());

        const deleteFile = (dir: string, file: string) => {
            return new Promise((resolve, reject) => {
                const filePath = path.join(dir, file);

                fs.lstat(filePath, (err: any, stats: any) => {
                    if (err) {
                        return reject(err);
                    }

                    if (stats.isDirectory()) {
                        resolve(deleteDirectory(filePath));
                    } else {
                        fs.unlink(filePath, (err2: any) => {
                            if (err2) {
                                return reject(err2);
                            }
                            resolve();
                        });
                    }
                });
            });
        };

        const deleteDirectory = (dir: string): Promise<void> => {
            return new Promise((resolve, reject) => {
                fs.readdir(dir, (err: any, files: string[]) => {
                    if (err && err.code === 'ENOENT') {
                        return resolve();
                    } else if (err) {
                        return reject(err);
                    }

                    Promise.all(
                        files.map(file => deleteFile(dir, file))
                    )
                    .then(() => {
                        fs.rmdir(dir, (err2: any) => {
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
        };

        const dir: string = path.join('test', folder);

        Instance.closeInstance();

        return PromiseUtils.retry(
            () => deleteDirectory(dir).catch((err: any): any => {
                if (err.code !== 'ENOENT') {
                    return Promise.reject(err);
                }
            }),
            {
                delay: 250
            }
        );
    };

export function createCodeModule (
    name: string,
    code: string
): Promise<VersionedObjectResult<ModuleObj>> {
    return Storage.createSingleObjectThroughPurePlan(
        {
            module: '@one/module-importer',
            versionMapPolicy: {'*': Storage.VERSION_UPDATES.NONE}
        },
        {
            moduleName: name,
            version: '1.0',
            code
        }
    );
}

export async function init (
    email: string = 'test@test.com',
    instanceName: string = 'test',
    dbKey: string = defaultDbName,
    createIfMissing: boolean = true,
    addTypes: boolean = true,
    deleteDb: boolean = true
): Promise<InstanceObj> {
    if (deleteDb) {
        await module.exports.deleteTestDB(dbKey);
    }

    const instanceObj/*: InstanceObj*/ = await Instance.initInstance({
        type: 'InstanceOptions',
        email,
        instanceName,
        directory: isBrowser ? dbKey : 'test/' + dbKey,
        createIfMissing
    });

    if (addTypes) {
        TestTypes.addTestTypes();
    }

    return instanceObj;
}

export async function getAllFileHashesOfType (
    type: string
): Promise<Array<SHA256Hash>> {
    const hashes = await StorageBase.listAllObjectHashes();

    const types = await Promise.all(
        hashes.map(StorageBase.getFileType)
    );

    return hashes.filter((_hash, index) => types[index] === type);
}
