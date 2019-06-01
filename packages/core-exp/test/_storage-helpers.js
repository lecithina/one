'use strict';

import { closeInstance, initInstance } from '../lib/instance';
import { getFileType, listAllObjectHashes } from '../lib/system/storage-base';
import { retry } from '../lib/util/promise';
import { createSingleObjectThroughPurePlan, VERSION_UPDATES } from '../lib/storage';
import * as TestTypes from './_register-types';
const isBrowser = typeof window !== 'undefined' && {}.toString.call(window) === '[object Window]';
const defaultDbName = 'testDb';
export const deleteTestDB = isBrowser ? (dbKey = defaultDbName) => {
  return new Promise((resolve, reject) => {
    closeInstance();
    let database = null;

    try {
      database = StorageBase.getDbInstance();
    } catch (ignore) {}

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
} : (folder = defaultDbName) => {
  const nodeModules = ['fs', 'path'];

  const fs = require(nodeModules.shift());

  const path = require(nodeModules.shift());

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

        Promise.all(files.map(file => deleteFile(dir, file))).then(() => {
          fs.rmdir(dir, err2 => {
            if (err2) {
              return reject(err2);
            }

            resolve();
          });
        }).catch(reject);
      });
    });
  };

  const dir = path.join('test', folder);
  closeInstance();
  return retry(() => deleteDirectory(dir).catch(err => {
    if (err.code !== 'ENOENT') {
      return Promise.reject(err);
    }
  }), {
    delay: 250
  });
};
export function createCodeModule(name, code) {
  return createSingleObjectThroughPurePlan({
    module: '@one/module-importer',
    versionMapPolicy: {
      '*': VERSION_UPDATES.NONE
    }
  }, {
    moduleName: name,
    version: '1.0',
    code
  });
}
export async function init(email = 'test@test.com', instanceName = 'test', dbKey = defaultDbName, createIfMissing = true, addTypes = true, deleteDb = true) {
  if (deleteDb) {
    await module.exports.deleteTestDB(dbKey);
  }

  const instanceObj = await initInstance({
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
export async function getAllFileHashesOfType(type) {
  const hashes = await listAllObjectHashes();
  const types = await Promise.all(hashes.map(getFileType));
  return hashes.filter((_hash, index) => types[index] === type);
}