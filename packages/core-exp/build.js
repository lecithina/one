#!/usr/bin/env node
'use strict';

/* eslint-disable no-console */

/**
 * @file Build project files for node.js, React-Native or for browsers, and strip Flow type
 * annotations.
 */

const path = require('path');
const fs = require('fs');
const promisify = require('util').promisify;

const babel = require('@babel/core');

const BABEL_OPTS_ES5 = {
    presets: [
        // ['@babel/preset-env', {useBuiltIns: 'usage'}],
        '@babel/preset-flow'
        // 'minify'
    ],
    plugins: [
        '@babel/plugin-transform-runtime'
    ],
    comments: false
};

const BABEL_OPTS_FLOW_ONLY = {
    presets: [
        '@babel/preset-flow'
        // 'minify'
    ],
    plugins: [
        '@babel/plugin-transform-runtime'
    ],
    comments: false
};

const transform = (code, options) => {
    return new Promise((resolve, reject) => {
        babel.transform(code, options, (err, result) => {
            if (err) {
                return reject(err);
            }

            resolve(result.code);
        });
    });
};

const usage = () => {
    console.log(`
Usage: node build.js or ./build.js [node|browser|rn] [-f script.js]

Options:

  help       This usage text.

  Target:
  
  node       Build for node.js
  low        Build for low.js
  browser    Build for webbrowsers
  rn         Build for React Native

  The -f option is for processing source files individually, usually by a watcher process:

  -f relative/path/script.js
  
  Example for how to use it to build for the "node.js" target in a WebStorm watcher process that
  watches source files for changes and calls build.js when it detects a change: 

  Program:   path/to/node (on Windows use flow-node.cmd and not flow.exe)
  Arguments: build.js -f $/FilePathRelativeToProjectRoot$ node`
    );
    process.exit(0);
};

const chmod = promisify(fs.chmod);
const unlink = promisify(fs.unlink);
const lstat = promisify(fs.lstat);
const mkDir = promisify(fs.mkdir);
const rmDir = promisify(fs.rmdir);
const readDir = promisify(fs.readdir);
const readFile = promisify(fs.readFile);
const writeFile = promisify(fs.writeFile);

const mkDirExistOkay = dir => mkDir(dir).catch(err => {
    if (err.code !== 'EEXIST') {
        throw err;
    }
});

const deleteFile = async (dir/*: string*/, file/*: string*/) => {
    const filePath = path.join(dir, file);
    const stats = await lstat(filePath);

    if (stats.isDirectory()) {
        return deleteDirectory(filePath);
    } else {
        return unlink(filePath);
    }
};

const deleteDirectory = async dir/*: string*/ => {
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
};

let system;

if (process.argv.includes('node') | process.argv.includes('nodejs')) {
    system = 'nodejs';
} else if (process.argv.includes('low')) {
    system = 'lowjs';
} else if (process.argv.includes('browser')) {
    system = 'browser';
} else if (process.argv.includes('rn') | process.argv.includes('react-native')) {
    system = 'react-native';
} else {
    usage();
}

console.log(`
----------------------------
 Building for: ${system}
----------------------------
`);

const processOneJsFile = async (folder/*: string*/, file/*: string*/) => {
    let code = await readFile(path.join(__dirname, 'src', folder, file), 'utf8');

    let destination;

    if (folder === 'tools') {
        destination = path.join(folder, file);
    } else if (folder === '.') {
        destination = path.join('lib', file);
    } else if (folder === path.join('.', 'util')) {
        destination = path.join('lib', 'util', file);
    } else {  // 'browser', 'nodejs', 'lowjs', 'react-native'
        destination = path.join('lib', 'system', file);
    }

    if (code) {
        if (folder === 'tools') {
            code = code.replace(/require\('\.\./g, 'require(\'../lib');
        }

        const dest = path.join(__dirname, destination);

        try {
            const transformedCode = await transform(
                code,
                system === 'lowjs' ? BABEL_OPTS_ES5 : BABEL_OPTS_FLOW_ONLY
            );

            // await writeFile(dest, flowRemoveTypes(code), {flag: 'w'});
            await writeFile(dest, transformedCode, {flag: 'w'});
        } catch (err) {
            console.error(`Error processing ${file}:\n`, err);
        }

        if (folder === 'tools') {
            await chmod(dest, '755');
        }

        if (folder !== 'tools') {
            await writeFile(path.join(__dirname, destination) + '.flow', code, {flag: 'w'});
        }
    } else {
        console.warn(`WARNING: empty file ${file}`);
    }

    console.log(`Wrote ${destination}[.flow]`);
};

// This is used when called with a single file as argument (e.g. by directory watcher process)
const processOneFile = async oneFile/*: string*/ => {
    await mkDirExistOkay(path.join(__dirname, 'lib'));
    await mkDirExistOkay(path.join(__dirname, 'lib', 'system'));
    await mkDirExistOkay(path.join(__dirname, 'lib', 'util'));

    if (oneFile.startsWith('src/')) {
        const filePath = oneFile.split('/');

        if (filePath.length === 2) {
            // [ 'src', 'plan-rollback.js' ]
            await processOneJsFile('.', filePath[1]);
        } else if (filePath.length === 3) {
            if (filePath[1] === 'util') {
                // [ 'src', 'util', 'function.js' ]
                console.log(1, path.join('.', filePath[1]), filePath[2]);
                await processOneJsFile(path.join('.', filePath[1]), filePath[2]);
            } else if (filePath[1] === 'tools') {
                // [ 'src', 'tools', 'storage-statistics.js' ]
                await processOneJsFile(filePath[1], filePath[2]);
            } else {
                // [ 'src', 'nodejs', 'storage-base.js' ]
                await processOneJsFile(system, filePath[2]);
            }
        }
    }
};

const processAllFiles = async () => {
    const filesSrc = await readDir(path.join(__dirname, 'src'));
    const utilFiles = await readDir(path.join(__dirname, 'src', 'util'));
    const toolFiles = await readDir(path.join(__dirname, 'src', 'tools'));

    await deleteDirectory(path.join(__dirname, 'lib'));
    await deleteDirectory(path.join(__dirname, 'tools'));

    await mkDirExistOkay(path.join(__dirname, 'lib'));
    await mkDirExistOkay(path.join(__dirname, 'lib', 'util'));
    await mkDirExistOkay(path.join(__dirname, 'tools'));

    await Promise.all(
        filesSrc
        .filter(file => file.endsWith('.js'))
        .map(file => processOneJsFile('.', file))
    );

    await Promise.all(
        utilFiles
        .filter(file => file.endsWith('.js'))
        .map(file => processOneJsFile(path.join('.', 'util'), file))
    );

    await Promise.all(
        toolFiles
        .filter(file => file.endsWith('.js'))
        .map(file => processOneJsFile('tools', file))
    );

    // Only remove Flow types, nothing will be replaced because those files don't have any
    // './nodejs/...' includes - the node.js specific files themselves just use '.' for the
    // directory and the browser- or react-native files have no reason to include anything from
    // the (from their relative location) '../node.js/...' directory (heaven forbid if this
    // happens).
    const systemFiles = await readDir(path.join(__dirname, 'src', system));

    await mkDirExistOkay(path.join(__dirname, 'lib', 'system'));

    await Promise.all(
        systemFiles
        .filter(file => file.endsWith('.js'))
        .map(file => processOneJsFile(system, file))
    );

    console.log(`\nDone (target ${system}).`);
};

const index = process.argv.findIndex(arg => arg.startsWith('-f'));

if (index >= 0) {
    const oneFile = process.argv[index + 1];

    if (typeof oneFile === 'string') {
        processOneFile(oneFile)
        .catch(console.log);
    }
} else {
    processAllFiles()
    .catch(console.log);
}
