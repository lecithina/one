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

const flowRemoveTypes = require('flow-remove-types');

const usage = () => {
    console.log(`
Usage: node build.js or ./build.js [node|browser|rn] [-f script.js]

Options:

  help       This usage text.

  Target:
  
  node       Build for node.js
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

const unlink = promisify(fs.unlink);
const lstat = promisify(fs.lstat);
const mkDir = promisify(fs.mkdir);
const rmDir = promisify(fs.rmdir);
const readDir = promisify(fs.readdir);
const readFile = promisify(fs.readFile);
const writeFile = promisify(fs.writeFile);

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
    let dest = folder === '.' ? '' : 'system';

    const code = await readFile(path.join(__dirname, 'src', folder, file), 'utf8');

    let fileWithPath;
    let dstParentFolder = '';

    if (folder === 'tools/') {
        dest = folder;
        fileWithPath = path.join(__dirname, '', dest, file);
        dstParentFolder = 'one';
    } else {
        fileWithPath = path.join(__dirname, 'lib', dest, file);
        dstParentFolder = 'one\\lib';
    }


    if (code) {
        await writeFile(fileWithPath, flowRemoveTypes(code), {flag: 'w'});
        await writeFile(fileWithPath + '.flow', code, {flag: 'w'});
    } else {
        console.warn(`WARNING: empty file ${file}`);
    }

    console.log(`Wrote ${path.join(dstParentFolder, dest, file)}[.flow]`);
};

const processOneFile = async oneFile/*: string*/ => {
    console.log('processOneFile');
    try {
        await mkDir(path.join(__dirname, 'lib'));
        await mkDir(path.join(__dirname, 'lib', 'system'));
    } catch (err) {
        if (err.code !== 'EEXIST') {
            throw err;
        }
    }
    console.log('oneFile' + oneFile);
    if (oneFile.startsWith('src/')) {
        const path = oneFile.split('/');
        console.log(path);

        if (path.length === 2) {
            // [ 'src', 'storage-plan-rollback.js' ]
            await processOneJsFile('.', path[1]);
        } else if (path.length === 3) {
            // [ 'src', 'nodejs', 'storage-base.js' ]
            await processOneJsFile(system, path[2]);
        }
    }
};

const processAllFiles = async () => {
    const files = await readDir(path.join(__dirname, 'src'));
    const dir = path.join(__dirname, 'lib');
    await deleteDirectory(dir);

    const toolFiles = await readDir(path.join(__dirname, 'src/tools'));
    const toolDir = path.join(__dirname, 'tools');
    await deleteDirectory(toolDir);

    try {
        await mkDir(path.join(__dirname, 'lib'));
        await mkDir(path.join(__dirname, 'tools'));
    } catch (err) {
        if (err.code !== 'EEXIST') {
            throw err;
        }
    }

    await Promise.all(
        files
        .filter(file => file.endsWith('.js'))
        .map(file => processOneJsFile('.', file))
    );

    await Promise.all(
        toolFiles
        .filter(file => file.endsWith('.js'))
        .map(file => processOneJsFile('tools/', file))
    );
    // Only remove Flow types, nothing will be replaced because those files don't have any
    // './nodejs/...' includes - the node.js specific files themselves just use '.' for the
    // directory and the browser- or react-native files have no reason to include anything from
    // the (from their relative location) '../node.js/...' directory (heaven forbid if this
    // happens).
    const systemFiles = await readDir(path.join(__dirname, 'src', system));

    try {
        await mkDir(path.join(__dirname, 'lib', 'system'));
    } catch (err) {
        if (err.code !== 'EEXIST') {
            throw err;
        }
    }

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
