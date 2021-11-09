#!/usr/bin/env node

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
 * @file Build project files for nodejs, React-Native or for browsers, and strip type annotations.
 */

const fs = require('fs');
const {basename, dirname, join, sep} = require('path');

const {rename, rm} = fs.promises;

const {
    addBabelPlugin,
    createDeclarationFiles,
    processAllFiles,
    transformAndWriteJsFile
} = require('./_build-common');
const {findHighestPkgJsonRefinioPlatform} = require('./_detect-platform.js');

/**
 * @returns {void}
 */
function usage() {
    console.log(`
Usage: node build.js or directly call ./build.js

Options: [h | help | -h | --help]
         [node|browser]
         [-m es2015|commonjs|systemjs|umd]
         [-t target directory]
         [-f script.ts]

Options:

  Platform target:

  nodejs     Build for node.js
  browser    Build for webbrowsers
  rn         Build for React Native

  The target can also be given in package.json's refinio.platform.
  All package.json starting from the current project root to the highest
  (root) directory are searched for refinio.platform. The highest pakage.json
  that contains this setting is used.
  Specifying a target platform as command line argument takes precedence.
  If no platform is provided "nodejs" will be the default.

  -m Choose the target module system. Default is CommonJS. Other options are ES2015,
     SystemJS and UMD (all names need to be without any capitalization).

  -t target directory Default is ./lib/

  The -f option is for processing source files individually, usually by a watcher process:

  -f relative/path/script.ts

  Example for how to use it to build for the "node.js" target in a WebStorm watcher process that
  watches source files for changes and calls build.js when it detects a change:

  Program:   build.js
  Arguments: -f $/FilePathRelativeToProjectRoot$ node
  File Type: "Javascript"
  Scope: "Current File" (with any scope that contains more than one file build.js will be
         called for every file in that scope, even if only one file changed)
    `);
}

/**
 * The target platform. This determines which src/system-* folder is used and becomes
 * targetDir/system/
 * @returns {Promise<'nodejs'|'browser'>}
 */
async function getSystem() {
    return process.argv.includes('nodejs')
        ? 'nodejs'
        : process.argv.includes('browser')
        ? 'browser'
        : (await findHighestPkgJsonRefinioPlatform()) || 'nodejs';
}

/**
 * If "-m" option is found a target system is set, otherwise the default of "commonjs" is used.
 * GLOBAL SIDE EFFECT: Possibly mutates BABEL_OPTS
 * @returns {string}
 */
function setModuleTarget() {
    const mIndex = process.argv.findIndex(arg => arg.startsWith('-m'));
    const moduleTarget = mIndex >= 0 ? process.argv[mIndex + 1].toLocaleLowerCase() : 'commonjs';
    addBabelPlugin(moduleTarget);
    return moduleTarget;
}

/**
 * If "-t" option is found a target directory is set, otherwise the default of "lib" is used.
 * @returns {string}
 */
function getTargetDir() {
    const tIndex = process.argv.findIndex(arg => arg.startsWith('-t'));

    if (tIndex >= 0) {
        const targetDir = process.argv[tIndex + 1];

        if (targetDir === undefined) {
            throw new Error('Option -t detected but no target directory');
        }

        return targetDir;
    }

    return 'lib';
}

/**
 * Called e.g. by a watcher process for a single file? If so option "-f filename" will be found.
 * @returns {string} Returns the filename or an empty string if no "-f" option was detected
 */
function calledForSingleFile() {
    const fIndex = process.argv.findIndex(arg => arg.startsWith('-f'));

    if (fIndex >= 0) {
        const file = process.argv[fIndex + 1];

        if (file === undefined) {
            throw new Error('Option -f detected but no filename');
        }

        return file;
    }

    return '';
}

/**
 * @returns {Promise<void>}
 */
async function run() {
    const system = await getSystem();
    const targetDir = getTargetDir();
    const moduleTarget = setModuleTarget(); // Call with side effect
    const singleFile = calledForSingleFile();

    if (singleFile !== '') {
        if (singleFile.startsWith('src/system') && !singleFile.startsWith(`src/system-${system}`)) {
            return;
        }

        let destination = join(targetDir, dirname(singleFile).replace(/^src[\\/]?/, ''));

        if (singleFile.startsWith('test' + sep)) {
            destination = destination.replace(targetDir + sep, '');
        }

        if (singleFile.startsWith(`src${sep}system-${system}${sep}`)) {
            destination = join(targetDir, 'system');
        }

        await transformAndWriteJsFile(
            destination,
            dirname(singleFile),
            basename(singleFile),
            system,
            moduleTarget
        );

        await rm(join(targetDir, `system-${system}`), {recursive: true, force: true});

        return;
    }

    console.log(`\n========== Begin building one.core (${moduleTarget}/${system}) ==========`);

    await rm(targetDir, {recursive: true, force: true});
    await processAllFiles('src', targetDir, system, moduleTarget);
    await createDeclarationFiles('src', targetDir);
    await rm(join(targetDir, 'system'), {recursive: true, force: true});
    await rename(join(targetDir, `system-${system}`), join(targetDir, 'system'));

    for (const p of ['nodejs', 'browser']) {
        await rm(join(targetDir, `system-${p}`), {recursive: true, force: true});
    }

    await processAllFiles('test', 'test', system, moduleTarget);
    await createDeclarationFiles('test', 'test');

    console.log(`========== Done building one.core (${moduleTarget}/${system}) ==========\n`);
}

if (
    process.argv.includes('h') ||
    process.argv.includes('-h') ||
    process.argv.includes('help') ||
    process.argv.includes('--help')
) {
    usage();
    process.exit(0);
}

process.chdir(join(__dirname, '..'));

run().catch(err => {
    console.log(err.message);
    process.exit(1);
});
