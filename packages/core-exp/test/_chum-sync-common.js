"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.errObjConverter = errObjConverter;
exports.grantAccess = grantAccess;
exports.checkExistence = checkExistence;
exports.createObj = createObj;
exports.getConfiguration = getConfiguration;
exports.FUNCTION = void 0;

var _storage = require("../lib/storage");

var CryptoHelpers = require("../lib/system/crypto-helpers");

var _typeChecks = require("../lib/util/type-checks");

const FUNCTION = {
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
exports.FUNCTION = FUNCTION;

function errObjConverter(_key, value) {
  if (value instanceof Error) {
    return [...new Set(['name', 'message', 'stack', ...Reflect.ownKeys(value).filter(_typeChecks.isString)])].reduce((obj, key) => {
      obj[key] = value[key];
      return obj;
    }, {});
  }

  return value;
}

async function grantAccess(o) {
  try {
    return await (0, _storage.createManyObjectsThroughPurePlan)({
      module: '@one/access'
    }, [o]);
  } catch (err) {
    err.stack += new Error().stack;
    throw err;
  }
}

async function checkExistence(hash) {
  try {
    return await (0, _storage.exists)(hash);
  } catch (err) {
    err.stack += new Error().stack;
    throw err;
  }
}

async function createObj(object) {
  try {
    return await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@one/identity',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE_IF_LATEST
      }
    }, object);
  } catch (err) {
    err.stack += new Error().stack;
    throw err;
  }
}

async function getConfiguration() {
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