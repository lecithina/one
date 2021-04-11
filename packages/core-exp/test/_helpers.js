"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.createCodeModule = createCodeModule;
exports.deleteTestDB = deleteTestDB;
exports.init = init;
exports.getAllFileHashesOfType = getAllFileHashesOfType;
exports.humanReadablyByteCount = humanReadablyByteCount;
exports.objWithNumberValuesToReadableStr = objWithNumberValuesToReadableStr;

var _instance = require("../lib/instance");

var _storage = require("../lib/storage");

var StorageBase = require("../lib/system/storage-base");

var _storageBaseDeleteDb = require("../lib/system/storage-base-delete-db");

var _typeChecksBasic = require("../lib/util/type-checks-basic");

var TestTypes = require("./_register-types");

var _platform = require("../lib/system/platform");

var _platforms = require("../lib/platforms");

const isBrowser = _platform.platform === _platforms.PLATFORMS.BROWSER;
const defaultDbName = 'testDb';

function createCodeModule(name, code) {
  return (0, _storage.createSingleObjectThroughPurePlan)({
    module: '@one/module-importer',
    versionMapPolicy: {
      '*': _storage.VERSION_UPDATES.NONE
    }
  }, {
    moduleName: name,
    version: '1.0',
    code
  });
}

async function deleteTestDB() {
  try {
    return await (0, _storageBaseDeleteDb.deleteDatabase)();
  } catch (err) {
    if (!(0, _typeChecksBasic.isString)(err.message) || !err.message.startsWith('SB-NO-INIT1')) {
      throw err;
    }
  }
}

async function init({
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
  initiallyEnabledReverseMapTypes = [['OneTest$Email', null], ['OneTest$ReferenceTest', null], ['Plan', null]]
} = {}) {
  if (deleteDb) {
    await deleteTestDB();
  }

  const instanceObj = await (0, _instance.initInstance)({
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
    initiallyEnabledReverseMapTypes: new Map(initiallyEnabledReverseMapTypes)
  });

  if (addTypes) {
    TestTypes.addTestTypes();
  }

  return instanceObj;
}

async function getAllFileHashesOfType(type) {
  const hashes = await StorageBase.listAllObjectHashes();
  const types = await Promise.all(hashes.map(StorageBase.getFileType));
  return hashes.filter((_hash, index) => types[index] === type);
}

function humanReadablyByteCount(size) {
  const i = size === 0 ? 0 : Math.floor(Math.log(size) / Math.log(1024));
  return Number(size / Math.pow(1024, i)).toFixed(2) + ' ' + ['B', 'kB', 'MB', 'GB', 'TB'][i];
}

function objWithNumberValuesToReadableStr(obj) {
  return Object.keys(obj).map(key => (0, _typeChecksBasic.isNumber)(obj[key]) ? `${key}: ${humanReadablyByteCount(obj[key])}` : JSON.stringify(obj[key])).join(', ');
}