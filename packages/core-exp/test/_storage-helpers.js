// @flow
'use strict';

/* eslint-disable no-console */

/*::
import type {AnyObject, InstanceObj} from '../lib/core-types.js.flow';
 */

const Instance = require('../lib/instance.js');
const StorageBase = require('../lib/system/storage-base.js');
const Storage = require('../lib/storage.js');
const PromiseUtils = require('../lib/util/promise.js');

const TestTypes = require('./_register-types.js');

const isBrowser = typeof window !== 'undefined' && {}.toString.call(window) === '[object Window]';
const defaultDbName = 'testDb';

// This is only used when the system is "browser". If the contents of lib/system/ is something
// different from browser files Flow will find that the "db" property is not defined. To prevent
// that we use the inline Flow type annotation and to make the intention completely clear we
// include the isBrowser switch to prevent loading any other storage-base module but the one for
// the browser.
const StorageBaseBrowser/*: AnyObject*/ = isBrowser ? require('../lib/system/storage-base.js') : {};

module.exports.deleteTestDB = isBrowser ?

    (dbKey/*: string*/ = defaultDbName)/*: Promise<mixed>*/ => {
        return new Promise((resolve, reject) => {
            Instance.closeInstance();

            let database = null;

            try {
                database = StorageBaseBrowser.getDbInstance();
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

    (folder/*: string*/ = defaultDbName) => {
        // The require is inside the function so that it is not executed unless the function is
        // executed. This way the file works in non-node.js environments too.
        // THIS IS WRITTEN IN THIS CONVOLUTED WAY to prevent SystemJS (browser) from trying to load
        // those modules when it looks for imported modules with static parsing.
        const nodeModules = ['fs', 'path'];
        const fs = require(nodeModules.shift());  // eslint-disable-line global-require
        const path = require(nodeModules.shift());  // eslint-disable-line global-require

        const deleteFile = (dir, file) => {
            return new Promise((resolve, reject) => {
                const filePath = path.join(dir, file);

                fs.lstat(filePath, (err, stats) => {
                    if (err) {
                        return reject(err);
                    }

                    if (stats.isDirectory()) {
                        resolve(deleteDirectory(filePath));
                    } else {
                        fs.unlink(filePath, err2 => {
                            if (err2) {
                                return reject(err2);
                            }
                            resolve();
                        });
                    }
                });
            });
        };

        const deleteDirectory = dir => {
            return new Promise((resolve, reject) => {
                fs.readdir(dir, (err, files) => {
                    if (err && err.code === 'ENOENT') {
                        return resolve();
                    } else if (err) {
                        return reject(err);
                    }

                    Promise.all(
                        files.map(file => deleteFile(dir, file))
                    )
                    .then(() => {
                        fs.rmdir(dir, err2 => {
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

        const dir = path.join('test', folder);

        Instance.closeInstance();

        return PromiseUtils.retry(
            () => deleteDirectory(dir).catch(err => {
                if (err.code !== 'ENOENT') {
                    return Promise.reject(err);
                }
            }),
            {
                delay: 250
            }
        );
    };

module.exports.createCodeModule = function (name/*: string */, code/*: string */) {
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
};

module.exports.init = async function (
    email/*: string*/ = 'test@test.com',
    instanceName/*: string*/ = 'test',
    dbKey/*: string*/ = defaultDbName,
    createIfMissing/*: boolean*/ = true,
    addTypes/*: boolean*/ = true,
    deleteDb/*: boolean*/ = true
)/*: Promise<InstanceObj>*/ {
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
};

module.exports.getAllFileHashesOfType = async function (
    type/*: string*/
)/*: Promise<Array<SHA256Hash>>*/ {
    const hashes/*: Array<SHA256Hash>*/ = await StorageBase.listAllObjectHashes();

    const types = await Promise.all(
        hashes.map(StorageBase.getFileType)
    );

    return hashes.filter((_hash, index) => types[index] === type);
};
