"use strict";

var _fs = require("fs");

var _path = require("path");

var _cryptoHelpers = require("../../lib/system/crypto-helpers");

var _promise = require("../../lib/util/promise");

const {
  access,
  mkdir,
  rmdir,
  readFile,
  writeFile
} = _fs.promises;
const TEST_DIR = (0, _path.join)(__dirname, (0, _path.basename)(__filename, '.js') + '.FILES');
const NR_FILES = 5;
const NR_ENTRIES = [10, 100, 500, 1000, 10000];
const LINE_LENGTH = 16 + 1 + 64 + 1 + 16 + 1;

async function fileExists(file) {
  return await access(file).then(() => true).catch(err => {
    if (err.code === 'ENOENT') {
      return false;
    } else {
      throw new Error(err);
    }
  });
}

async function createTestFile(nrEntries, index) {
  const contents = await Promise.all(Array(nrEntries).fill(null).map(async () => Date.now().toString().padStart(16, '0') + ',' + (await (0, _cryptoHelpers.createRandomSHA256Hash)()) + ',' + (await (0, _cryptoHelpers.createRandomSHA256Hash)())));
  const filename = `${index}.${nrEntries}`;
  console.log(`Write test file ${filename} with ${nrEntries} entries`);
  await writeFile((0, _path.join)(TEST_DIR, filename), contents.join('\n'));
}

async function createTestFiles() {
  const testDirExists = await fileExists(TEST_DIR);

  if (testDirExists) {
    console.log(`Test file directory ${TEST_DIR} already exists.`);
    return false;
  }

  await mkdir(TEST_DIR, {
    recursive: true
  });

  for (const nrEntries of NR_ENTRIES) {
    console.log(`Create ${NR_FILES} test files with ${nrEntries} entries`);
    await Promise.all(Array(NR_FILES).fill(null).map((_item, index) => createTestFile(nrEntries, index)));
  }

  return true;
}

function getNthLineSerializedFullFileRead(filename, index = -1) {
  async function getNthLineSerializedCb() {
    let newIndex = index;
    const mapData = await readFile((0, _path.join)(TEST_DIR, filename), 'utf8');
    const total = mapData.length / LINE_LENGTH;

    if (newIndex > total - 1 || newIndex < -total) {
      throw Error(`VMQ-GNTH1: ${newIndex}/${total}`);
    }

    if (newIndex < 0) {
      newIndex = total + newIndex;
    }

    return mapData.substr(LINE_LENGTH * newIndex, LINE_LENGTH);
  }

  return (0, _promise.serializeWithType)('VersionMap ' + filename, getNthLineSerializedCb);
}

async function readAndMeasureFullReads() {
  const results = {};

  for (const nrEntries of NR_ENTRIES) {
    console.log(`Read test files with ${nrEntries} entries`);
    results[nrEntries.toString()] = new Array(NR_FILES).fill(undefined);

    for (let i = 0; i < NR_FILES; i++) {
      const start = process.hrtime.bigint();
      await getNthLineSerializedFullFileRead(`${i}.${nrEntries}`);
      results[nrEntries.toString()][i] = ((process.hrtime.bigint() - start) / BigInt(1000)).toLocaleString();
    }
  }

  return results;
}

async function run() {
  console.log('========== Begin Offset-File-Reading Performance Test ==============\n');
  const testDirExisted = await createTestFiles();
  console.log(await readAndMeasureFullReads());

  if (testDirExisted) {
    console.log(`Removing test files and directory ${TEST_DIR}`);
    await rmdir(TEST_DIR, {
      recursive: true
    });
  }

  console.log('\n========== Done Offset-File-Reading Performance Test ===============\n');
}

run().catch(err => {
  console.log(err.message);
  process.exit(1);
});