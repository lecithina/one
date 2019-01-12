#!/usr/bin/env node
// @flow
'use strict';

/* eslint-disable global-require, no-await-in-loop, no-console, require-jsdoc */

/**
 * @file Build project files for node.js, React-Native or for browsers, and strip Flow type
 * annotations.
 */

const fs = require('fs');
const {join} = require('path');
const {promisify} = require('util');

const babel = require('@babel/core');

// One of them will be added to the BABEL_OPTS.plugin array
const BABEL_MODULE_TARGETS = {
    // See https://babeljs.io/docs/en/next/babel-plugin-transform-modules-commonjs.html
    'commonjs': [
        '@babel/plugin-transform-modules-commonjs',
        {
            // We disallow default exports in ONE.core (eslint rule)
            noInterop: true
        }
    ],
    // See https://babeljs.io/docs/en/next/babel-plugin-transform-modules-systemjs.html
    'systemjs': '@babel/plugin-transform-modules-systemjs',
    // See https://babeljs.io/docs/en/next/babel-plugin-transform-modules-umd.html
    'umd': '@babel/plugin-transform-modules-umd'
};

const BABEL_OPTS = {
    presets: [
        '@babel/preset-flow'
        // 'minify'
    ],
    plugins: [
        '@babel/plugin-transform-runtime'
    ],
    comments: false
};

const chmod = promisify(fs.chmod);
const unlink = promisify(fs.unlink);
const lstat = promisify(fs.lstat);
const mkDir = promisify(fs.mkdir);
const rmDir = promisify(fs.rmdir);
const readDir = promisify(fs.readdir);
const readFile = promisify(fs.readFile);
const writeFile = promisify(fs.writeFile);

function transform (code, options) {
    return new Promise((resolve, reject) => {
        babel.transform(code, options, (err, result) => {
            if (err) {
                return reject(err);
            }

            resolve(result.code);
        });
    });
}

function usage () {
    console.log(`
Usage: node build.js or ./build.js [help] [node|browser|rn] [-m commonjs|systemjs|umd] [-f script.js]

Options:

  h | help | -h | --help   Show this usage text.

  Target:

  node       Build for node.js
  low        Build for low.js
  browser    Build for webbrowsers
  rn         Build for React Native

  -m Choose the target module system. Default is CommonJS, other options are SystemJS and UMD.

  The -f option is for processing source files individually, usually by a watcher process:

  -f relative/path/script.js

  Example for how to use it to build for the "node.js" target in a WebStorm watcher process that
  watches source files for changes and calls build.js when it detects a change: 

  Program:   build.js
  Arguments: -f $/FilePathRelativeToProjectRoot$ node
  File Type: "Javascript"
  Scope: "Current File" (with any scope that contains more than one file build.js will be 
         called for every file in that scope, even if only one file changed)
    `);
    process.exit(0);
}

function mkDirExistOkay (dir) {
    return mkDir(dir).catch(err => {
        if (err.code !== 'EEXIST') {
            throw err;
        }
    });
}

async function deleteFile (dir/*: string*/, file/*: string*/) {
    const filePath = join(dir, file);
    const stats = await lstat(filePath);

    if (stats.isDirectory()) {
        return deleteDirectory(filePath);
    } else {
        return unlink(filePath);
    }
}

async function deleteDirectory (dir/*: string*/) {
    let files;

    try {
        files = await readDir(dir);
    } catch (err) {
        if (err.code === 'ENOENT') {
            // Nothing to remove? That's okay!
            return;
        } else {
            throw err;
        }
    }

    await Promise.all(
        files.map(file => deleteFile(dir, file))
    );

    await rmDir(dir);
}

async function mkAllDestDirs (directories/*: Array<string>*/, clean/*: boolean*/ = false) {
    const LIBSUBDIRS = ['system', ...directories.filter(dir => !dir.includes('system-'))];

    if (clean) {
        await deleteDirectory(join(__dirname, 'lib'));
    }

    await mkDirExistOkay(join(__dirname, 'lib'));

    for (const dir of LIBSUBDIRS) {
        if (clean) {
            await deleteDirectory(join(__dirname, 'lib', dir));
        }

        await mkDirExistOkay(join(__dirname, 'lib', dir));
    }
}

async function transformAndWriteJsFile (folder/*: string*/, file/*: string*/) {
    const code = await readFile(join(__dirname, 'src', folder, file), 'utf8');

    if (!code) {
        return console.warn(`WARNING: empty file ${file}`);
    }

    const relDestination = folder.includes('system-') ?
        join('lib', 'system', file) :
        join('lib', folder, file);

    console.log(`Processing file ${join('src', folder, file)}  ⇒  ${relDestination}[.flow]`);

    const destination = join(__dirname, relDestination);

    try {
        const transformedCode = await transform(code, BABEL_OPTS);
        await writeFile(destination, transformedCode, {flag: 'w'});
    } catch (err) {
        return console.error(`Error processing ${file}:\n`, err);
    }

    if (destination.endsWith(join('tools', file))) {
        await chmod(destination, '755');
    } else {
        await writeFile(destination + '.flow', code, {flag: 'w'});
    }
}

// This is used when called with "-f" and a single file as argument e.g. by watcher process
// Expecting "file" to get relative paths starting with the folder directly (not with "./")
async function processOneFile (file/*: string*/, system/*: string*/) {
    const filePath = file.split('/');

    if (filePath.length === 2) {
        // e.g. [ 'src', 'plan.js' ]
        await transformAndWriteJsFile('', filePath[1]);
    } else if (filePath.length === 3) {
        // Ignore any system files unless they belong to the currently targeted platform
        if (filePath[1].startsWith('system') && filePath[1] !== `system-${system}`) {
            console.log(`Ignoring ${file}, since the target platform is ${system}`);
            return;
        }

        // For example, [ 'src', 'util', 'function.js' ], or
        // [ 'src', 'system-nodejs', 'storage-base.js' ] if system === 'nodejs'
        await transformAndWriteJsFile(filePath[1], filePath[2]);
    } else {
        throw new Error('Path has more parts than the expected 2 or 3: ' + file);
    }
}

async function processAllFiles (system/*: string*/) {
    console.log(`
----------------------------
 Building all for ${system}
----------------------------
`);

    const DIRS = [];

    for (const file of await readDir(join(__dirname, 'src'))) {
        const stats = await lstat(join(__dirname, 'src', file));

        if (
            stats.isDirectory() &&
            (!file.includes('system') || file.includes('system-' + system))
        ) {
            DIRS.push(file);
        }
    }

    await mkAllDestDirs(DIRS, true);

    for (const dir of ['', ...DIRS]) {
        console.log(`\n=> Processing directory ${join('src', dir)}...`);

        await Promise.all(
            (await readDir(join(__dirname, 'src', dir)))
            .filter(file => file.endsWith('.js'))
            .map(file => transformAndWriteJsFile(join('.', dir), file))
        );
    }

    console.log(`\nDone (target ${system}).`);
}

async function run () {
    if (
        process.argv.includes('h') || process.argv.includes('-h') ||
        process.argv.includes('help') || process.argv.includes('--help')
    ) {
        usage();
    }

    let system = 'nodejs';

    if (process.argv.includes('node') || process.argv.includes('nodejs')) {
        system = 'nodejs';
    } else if (process.argv.includes('low') || process.argv.includes('lowjs')) {
        system = 'lowjs';
    } else if (process.argv.includes('browser')) {
        system = 'browser';
    } else if (process.argv.includes('rn') || process.argv.includes('react-native')) {
        system = 'react-native';
    } else {
        usage();
    }

    let moduleTarget = 'commonjs';

    const mIndex = process.argv.findIndex(arg => arg.startsWith('-m'));

    if (mIndex >= 0) {
        moduleTarget = process.argv[mIndex + 1];

        if (!['commonjs', 'systemjs', 'umd'].includes(moduleTarget.toLocaleLowerCase())) {
            throw Error('Option -m detected but no valid module system string (see usage with -h)');
        }
    }

    BABEL_OPTS.plugins.push(BABEL_MODULE_TARGETS[moduleTarget]);

    // Called by a watcher process for a single file?
    const fIndex = process.argv.findIndex(arg => arg.startsWith('-f'));

    if (fIndex >= 0) {
        const file = process.argv[fIndex + 1];

        if (typeof file !== 'string') {
            throw Error('Option -f detected but no filename');
        }

        if (file.startsWith('src/')) {
            await processOneFile(file, system);
        }
    } else {
        await processAllFiles(system);
    }
}

run().catch(console.log);
