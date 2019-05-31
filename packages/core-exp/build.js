#!/usr/bin/env node
'use strict';

/*
  eslint-disable
  global-require,
  no-await-in-loop,
  no-console,
  require-jsdoc,
  @typescript-eslint/no-var-requires,
  @typescript-eslint/no-use-before-define
 */

/**
 * @file Build project files for node.js, React-Native or for browsers, and strip Flow type
 * annotations.
 */

const fs = require('fs');
const {join, sep} = require('path');
const {promisify} = require('util');
const {execSync} = require('child_process');

// @ts-ignore
const babel = require('@babel/core');

/** @type {Record<string, string[]>} */
const PLATFORMS = {
    nodejs: ['commonjs', 'es2015'],
    lowjs: ['es2015'],
    moddable: ['es2015'],
    browser: ['es2015'],
    rn: ['es2015']
};

/**
 * One of them will be added to the BABEL_OPTS.plugin array
 * @type {{systemjs: string, commonjs: *[], umd: string}}
 */
const BABEL_MODULE_TARGETS = {
    // See https://babeljs.io/docs/en/next/babel-plugin-transform-modules-commonjs.html
    commonjs: [
        '@babel/plugin-transform-modules-commonjs',
        {
            // We disallow default exports in ONE.core (eslint rule)
            noInterop: true
        }
    ],
    // See https://babeljs.io/docs/en/next/babel-plugin-transform-modules-systemjs.html
    systemjs: '@babel/plugin-transform-modules-systemjs',
    // See https://babeljs.io/docs/en/next/babel-plugin-transform-modules-umd.html
    umd: '@babel/plugin-transform-modules-umd'
};

/**
 * @type {{
 *   presets: string[],
 *   plugins: Array<any>,
 *   comments: boolean,
 *   filename: string
 * }}
 */
const BABEL_OPTS = {
    presets: [
        '@babel/preset-typescript'
        // 'minify'
    ],
    plugins: [
        [
            '@babel/plugin-transform-typescript',
            {
                strictMode: true
            }
        ],
        '@babel/proposal-class-properties',
        '@babel/proposal-object-rest-spread',
        '@babel/plugin-transform-runtime'
    ],
    comments: false,
    filename: ''
};

const chmod = promisify(fs.chmod);
const unlink = promisify(fs.unlink);
const lstat = promisify(fs.lstat);
const mkDir = promisify(fs.mkdir);
const rmDir = promisify(fs.rmdir);
const readDir = promisify(fs.readdir);
const copyFile = promisify(fs.copyFile);
const readFile = promisify(fs.readFile);
const writeFile = promisify(fs.writeFile);

/**
 * @param {string} code
 * @param {object} options - See https://babeljs.io/docs/en/options
 * @returns {Promise<string>} Returns the transformed code string
 */
function transform (code, options) {
    return new Promise((resolve, reject) => {
        // See https://babeljs.io/docs/en/babel-core
        // result: {code, map, ast}
        babel.transform(code, options, (/** @type Error*/err, /** @type Object*/result) => {
            if (err) {
                return reject(err);
            }

            return resolve(
                result.code.replace(/(\nimport [^"']+["'])([^"']+).[tj]s(["'];)/gm, '$1$2$3')
            );
        });
    });
}

/**
 * @returns {void}
 */
function usage () {
    console.log(`
Usage: node build.js or ./build.js [help] [node|browser|rn|low|moddable] [-m es2015|commonjs|systemjs|umd] [-t target directory] [-f script.js]

Options:

  h | help | -h | --help   Show this usage text.

  Target:

  nodejs     Build for node.js
  lowjs      Build for low.js
  moddable   Build for Moddable
  browser    Build for webbrowsers
  rn         Build for React Native

  NOTE: The target can also be given in environment variable ONE_TARGET_PLATFORM
        Specifying a target platform as command line argument overrides the environment variable.

  -m Choose the target module system. Default is CommonJS, other options are ES2015, 
     SystemJS and UMD (all names need to be without any capitalization).

  -t target directory Default is ./lib/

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

/**
 * @param {string} dir
 * @returns {Promise<void>}
 */
function mkDirExistOkay (dir) {
    return mkDir(dir, {recursive: true}).catch(err => {
        if (err.code !== 'EEXIST') {
            throw err;
        }
    });
}

/**
 * @param {string} dir
 * @param {string} file
 * @returns {Promise<void>}
 */
async function deleteFile (dir, file) {
    const filePath = join(dir, file);
    const stats = await lstat(filePath);

    if (stats.isDirectory()) {
        return deleteDirectory(filePath);
    } else {
        return unlink(filePath);
    }
}

/**
 * @param {string} dir
 * @returns {Promise<void>}
 */
async function deleteDirectory (dir) {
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

    await Promise.all(files.map(file => deleteFile(dir, file)));

    await rmDir(dir);
}

/**
 * @param {string[]} directories
 * @param {string} targetDir
 * @param {boolean} [clean=false]
 * @returns {Promise<void>}
 */
async function mkAllDestDirs (directories, targetDir, clean = false) {
    const LIBSUBDIRS = ['system', ...directories.filter(dir => !dir.includes('system-'))];

    if (clean) {
        await deleteDirectory(join(__dirname, targetDir));
    }

    await mkDirExistOkay(join(__dirname, targetDir));

    for (const dir of LIBSUBDIRS) {
        await mkDirExistOkay(join(__dirname, targetDir, dir));
    }
}

/**
 * @param {string} targetDir - Where to write the transpiled file to
 * @param {string} dir - Directory relative to PROJECT_ROOT
 * @param {string} file - The filename without path
 * @returns {Promise<void>}
 */
async function transformAndWriteJsFile (targetDir, dir, file) {
    if (file.endsWith('.d.ts')) {
        return;
    }

    const code = await readFile(join(__dirname, dir, file), 'utf8');

    if (!code) {
        return console.warn(`WARNING: empty file ${file}`);
    }

    const re = new RegExp(`(src|test)[\\${sep}]?`);

    const relDestination = dir.includes('system-') ?
        join(targetDir, 'system', file) :
        join(targetDir, dir.replace(re, ''), file);

    console.log(
        `Processing file ${join(dir, file)} ⇒ ${relDestination.replace(/\.ts$/, '')}[.js]`
    );

    const destination = join(__dirname, relDestination.replace(/\.ts$/, ''));

    BABEL_OPTS.filename = file;

    const transformedCode = await transform(code, BABEL_OPTS);
    await writeFile(destination + '.js', transformedCode, {flag: 'w'});

    if (destination.endsWith(join('tools', file.replace(/\.ts$/, '')))) {
        await chmod(destination + '.js', '755');
    }
}

/**
 * This is used when called with "-f" and a single file as argument e.g. by watcher process
 * Expecting "file" to get relative paths starting with the folder directly (not with "./")
 * @param {string} targetDir
 * @param {string} fileWithPath
 * @param {string} system - One of nodejs, lowjs, moddable, browser, rn (React Native)
 * @returns {Promise<void>}
 */
async function processOneFile (targetDir, fileWithPath, system) {
    if (fileWithPath.endsWith('.d.ts')) {
        return;
    }

    const filePath = fileWithPath.split(sep);

    if (filePath.length === 2) {
        // e.g. [ 'src', 'plan.ts' ]
        await transformAndWriteJsFile(targetDir, filePath[0], filePath[1]);
    } else if (filePath.length === 3) {
        // Ignore any system files unless they belong to the currently targeted platform
        if (filePath[1].startsWith('system') && filePath[1] !== `system-${system}`) {
            return;
        }

        // For example, [ 'src', 'util', 'function.js' ], or
        // [ 'src', 'system-nodejs', 'storage-base.js' ] if system === 'nodejs'
        await transformAndWriteJsFile(targetDir, join(filePath[0], filePath[1]), filePath[2]);
    } else {
        throw new Error('Path has more parts than the expected 2 or 3: ' + fileWithPath);
    }
}

/**
 * @param {string} srcDir
 * @param {string} targetDir
 * @param {string} system
 * @returns {Promise<void>}
 */
async function processAllFiles (srcDir, targetDir, system) {
    const SUBDIRS = [];

    for (const file of await readDir(join(__dirname, srcDir))) {
        const stats = await lstat(join(__dirname, srcDir, file));

        if (
            stats.isDirectory() &&
            (!file.includes('system') || file.includes('system-' + system))
        ) {
            SUBDIRS.push(file);
        }
    }

    if (srcDir === 'src') {
        await mkAllDestDirs(SUBDIRS, targetDir, false);
    }

    for (const subDir of ['', ...SUBDIRS]) {

        console.log(`=> Processing directory ${join(srcDir, subDir)}...`);

        const files = await readDir(join(__dirname, srcDir, subDir));

        await Promise.all(
            files
            .filter(file => file.endsWith('.ts'))
            .map(file => transformAndWriteJsFile(targetDir, join(srcDir, subDir), file))
        );

        // Only top level dir (subDir === '')
        await Promise.all(
            files
            .filter(file => file.endsWith('.d.ts') && !(join(srcDir, subDir, file) === join(
                targetDir,
                file
            )))
            .map(file => {
                console.log(`COPYING ${join(srcDir, subDir, file)} => ${join(targetDir, file)}`);
                return file;
            })
            .map(file => copyFile(join(srcDir, subDir, file), join(targetDir, file)))
        );
    }
}

/**
 * @param {string} targetDir
 * @returns {Promise<void>}
 */
async function createDeclarationFiles (targetDir) {
    console.log('Calling tsc to create declaration and map files...');

    try {
        execSync(
            'tsc -p tsconfig.declarations.json --outDir ' + targetDir,
            {stdio: 'inherit'}
        );
    } finally {
        // Remove extraneous system folders, the target platform's code has been written to system/
        for (const p of Object.keys(PLATFORMS)) {
            await deleteDirectory(join(targetDir, `system-${p}`));
        }
    }
}

/**
 * @returns {Promise<void>}
 */
async function run () {
    if (
        process.argv.includes('h') || process.argv.includes('-h') ||
        process.argv.includes('help') || process.argv.includes('--help')
    ) {
        return usage();
    }

    let system;

    if (process.argv.includes('node') || process.argv.includes('nodejs')) {
        system = 'nodejs';
    } else if (process.argv.includes('low') || process.argv.includes('lowjs')) {
        system = 'lowjs';
    } else if (process.argv.includes('mod') || process.argv.includes('moddable')) {
        system = 'moddable';
    } else if (process.argv.includes('browser')) {
        system = 'browser';
    } else if (process.argv.includes('rn') || process.argv.includes('react-native')) {
        system = 'rn';
    } else if (typeof process.env.ONE_TARGET_PLATFORM === 'string') {
        if (Object.keys(PLATFORMS).includes(process.env.ONE_TARGET_PLATFORM)) {
            system = process.env.ONE_TARGET_PLATFORM;
        } else {
            throw new Error(
                `ONE_TARGET_PLATFORM is set to ${process.env.ONE_TARGET_PLATFORM}, but it must be one of ${Object.keys(PLATFORMS).join(', ')}`
            );
        }
    } else {
        return usage();
    }

    let targetDir = 'lib';

    const tIndex = process.argv.findIndex(arg => arg.startsWith('-t'));

    if (tIndex >= 0) {
        targetDir = (process.argv[tIndex + 1]);
    }

    const mIndex = process.argv.findIndex(arg => arg.startsWith('-m'));

    const moduleTarget = mIndex >= 0 ? process.argv[mIndex + 1] || '' : PLATFORMS[system][0];

    console.log(`\n========== Begin building one.core (${system}, ${moduleTarget}) ==========`);

    switch (moduleTarget.toLocaleLowerCase()) {
        case 'es2015':
            break;

        case 'commonjs':
        case 'systemjs':
        case 'umd':
            // @ts-ignore
            BABEL_OPTS.plugins.push(BABEL_MODULE_TARGETS[moduleTarget]);
            break;

        default:
            throw new Error(
                'Option -m detected but no valid module system string (see usage with -h)'
            );
    }

    // Called by a watcher process for a single file?
    const fIndex = process.argv.findIndex(arg => arg.startsWith('-f'));

    if (fIndex >= 0) {
        const file = process.argv[fIndex + 1];

        if (typeof file !== 'string') {
            throw new Error('Option -f detected but no filename');
        }

        if (file.startsWith('src/')) {
            await processOneFile(targetDir, file, system);
        }

        if (file.startsWith('test/')) {
            await processOneFile('test', file, system);
        }
    } else {
        await Promise.all([
            processAllFiles('src', targetDir, system),
            processAllFiles('test', 'test', system)
        ]);

        await createDeclarationFiles(targetDir);
    }

    console.log('========== Done building one.core ==========\n');
}


/**
 * @returns {void}
 */
function runBuilForAllTargets () {
    for (const platform of Object.keys(PLATFORMS)) {
        for (const moduleSystem of PLATFORMS[platform]) {
            execSync(
                `node ./build.js ${platform} -t ${join(
                    'builds',
                    platform
                )}.${moduleSystem} -m ${moduleSystem}`,
                {stdio: 'inherit'}
            );
        }
    }
}

if (process.argv.includes('ALL')) {
    runBuilForAllTargets();
} else {
    run().catch(err => {
        console.log(err.message);
        process.exit(1);
    });
}
