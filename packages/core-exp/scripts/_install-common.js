'use strict';

/*
  eslint-disable
  global-require,
  no-await-in-loop,
  no-console,
  require-jsdoc,
  no-sync,
  jsdoc/valid-types,
  @typescript-eslint/explicit-function-return-type,
  @typescript-eslint/no-use-before-define,
  @typescript-eslint/no-var-requires,
  @typescript-eslint/no-unsafe-call
 */

/**
 * @file These file provides helper functions for the install-step. Note that you are not
 * allowed to use dev-dependencies here, because they are not always available when installing.
 */
const fs = require('fs');
const {join, normalize, sep} = require('path');
const {execSync} = require('child_process');

const {cp, rm} = fs.promises;

const {fileExists} = require('./_helpers');

/**
 * Generate documentation in doc/ folder.
 *
 * @returns {Promise<void>}
 */
async function generateDocumentation() {
    console.log('=> Generating doc/API/ using "jsdoc3"...');

    await rm(join('doc', 'API'), {recursive: true, force: true});
    execSync('npx --no-install jsdoc --verbose -a undefined -a public -c jsdoc.json', {
        stdio: 'inherit'
    });
}

/**
 * Generate documentation in doc/ folder.
 *
 * @returns {Promise<void>}
 */
async function generateDocumentationIfNotExist() {
    if (!(await fileExists(join('doc', 'API')))) {
        await generateDocumentation();
    }
}

/**
 * Copy the system-${system}/ folder to system/ and overwrite system/ if it exists.
 *
 * @param {'browser' | 'nodejs'} system
 * @param {string} [targetDir='lib']
 * @returns {Promise<void>}
 */
async function copyPlatformSystemToSystemFolder(system, targetDir = 'lib') {
    const source = join(targetDir, `system-${system}`);
    const target = join(targetDir, 'system');

    console.log(`=> Copy folder ${source} to ${target}`);

    await rm(target, {recursive: true, force: true});
    await cp(source, target, {
        recursive: true,
        force: true
    });
}

/**
 * Copy the system-${system}/ folder to system/ and overwrite system/ if it exists.
 *
 * Does nothing if system-${system} folder does not exist.
 *
 * @param {'browser' | 'nodejs'} system
 * @param {string} [targetDir='lib']
 * @returns {Promise<void>}
 */
async function copyPlatformSystemToSystemFolderIfExists(system, targetDir = 'lib') {
    const source = join(targetDir, `system-${system}`);

    if (!(await fileExists(source))) {
        return;
    }

    await copyPlatformSystemToSystemFolder(system);
}

/**
 * Remove the system-nodejs and system-browser.
 *
 * @param {string} [targetDir='lib']
 * @returns {Promise<void>}
 */
async function removePlatformSystemFolders(targetDir = 'lib') {
    for (const system of ['nodejs', 'browser']) {
        const folder = `system-${system}`;
        console.log(`=> Remove folder ${folder}`);
        await rm(join(targetDir, folder), {recursive: true, force: true});
    }
}

/**
 *
 * @param {string} endsWithPath
 * @returns {Promise<boolean>}
 */
async function cwdEndsWith(endsWithPath) {
    const expected = normalize(endsWithPath).split(sep);
    const cwd = normalize(process.cwd()).split(sep);

    if (cwd.length < expected.length) {
        return false;
    }

    const cwdLast = cwd.slice(-expected.length);

    for (let i = 0; i < cwdLast.length; ++i) {
        if (cwdLast[i] !== expected[i]) {
            return false;
        }
    }

    return true;
}

/**
 * @param {string} moduleSystem
 * @returns {Promise<void>}
 */
async function buildIfNotBuilt(moduleSystem) {
    if (!(await fileExists('lib'))) {
        // Require it only on-demand, because this line requires dev-dependencies. If
        // dev-dependencies are missing this will fail badly.
        const {build} = require('./_build-common');
        await build(moduleSystem);
    }
}

exports.generateDocumentation = generateDocumentation;
exports.generateDocumentationIfNotExist = generateDocumentationIfNotExist;
exports.copyPlatformSystemToSystemFolder = copyPlatformSystemToSystemFolder;
exports.copyPlatformSystemToSystemFolderIfExists = copyPlatformSystemToSystemFolderIfExists;
exports.removePlatformSystemFolders = removePlatformSystemFolders;
exports.cwdEndsWith = cwdEndsWith;
exports.buildIfNotBuilt = buildIfNotBuilt;
