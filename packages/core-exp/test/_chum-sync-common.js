"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.errObjConverter = errObjConverter;
exports.checkExistence = checkExistence;
exports.createObj = createObj;
exports.CONFIGURATION = exports.FUNCTION = void 0;

var _storage = require("../lib/storage");

var _typeChecksBasic = require("../lib/util/type-checks-basic");

const FUNCTION = {
  init: 'init',
  deleteTestDB: 'delete TestDb',
  emptyChum: 'run empty Chum',
  grantAccess: 'grant access',
  checkExistence: 'check existence',
  createObj: 'create object',
  getAllVersionMapEntries: 'get all version-map entries',
  onGoingChum: 'forever Chum',
  moduleTest: 'module test',
  reportMemoryUsage: 'report memory usage'
};
exports.FUNCTION = FUNCTION;
const CONFIGURATION = {
  testConnection: {
    host: '127.0.0.1',
    port: 8000
  },
  alice: {
    person: {
      $type$: 'Person',
      email: 'alice@mail.com'
    },
    instance: {
      $type$: 'Instance',
      name: 'MainAlice'
    },
    initialDataObj: {
      email: 'alice@mail.com',
      instanceName: 'MainAlice',
      directory: 'Alice'
    }
  },
  bob: {
    person: {
      $type$: 'Person',
      email: 'bob@mail.com'
    },
    instance: {
      $type$: 'Instance',
      name: 'MainBob'
    },
    initialDataObj: {
      email: 'bob@mail.com',
      instanceName: 'MainBob',
      directory: 'Bob'
    }
  }
};
exports.CONFIGURATION = CONFIGURATION;

function errObjConverter(_key, value) {
  if (value instanceof Error) {
    return [...new Set(['name', 'message', 'stack', ...Reflect.ownKeys(value).filter(_typeChecksBasic.isString)])].reduce((obj, key) => {
      obj[key] = value[key];
      return obj;
    }, {});
  }

  return value;
}

async function checkExistence(hash) {
  return await (0, _storage.exists)(hash);
}

async function createObj(object, policy = _storage.VERSION_UPDATES.NONE_IF_LATEST) {
  return await (0, _storage.createSingleObjectThroughPurePlan)({
    module: '@one/identity',
    versionMapPolicy: {
      '*': policy
    }
  }, object);
}