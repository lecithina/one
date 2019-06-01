'use strict';

import * as CryptoHelpers from '../lib/system/crypto-helpers';
import * as Storage from '../lib/storage';
import { isString } from '../lib/util/type-checks';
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
};
export function errObjConverter(_key, value) {
  if (value instanceof Error) {
    return [...new Set(['name', 'message', 'stack', ...Reflect.ownKeys(value).filter(isString)])].reduce((obj, key) => {
      obj[key] = value[key];
      return obj;
    }, {});
  }

  return value;
}
export async function grantAccess(o) {
  try {
    return await Storage.createManyObjectsThroughPurePlan({
      module: '@one/access'
    }, [o]);
  } catch (err) {
    err.stack += new Error().stack;
    throw err;
  }
}
export async function checkExistence(hash) {
  try {
    return await Storage.exists(hash);
  } catch (err) {
    err.stack += new Error().stack;
    throw err;
  }
}
export async function createObj(object) {
  try {
    return await Storage.createSingleObjectThroughPurePlan({
      module: '@one/identity',
      versionMapPolicy: {
        '*': Storage.VERSION_UPDATES.NONE_IF_LATEST
      }
    }, object);
  } catch (err) {
    err.stack += new Error().stack;
    throw err;
  }
}
export async function getConfiguration() {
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
  };
}