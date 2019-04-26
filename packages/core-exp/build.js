#!/usr/bin/env node
// @ts-ignore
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
const {join} = require('path');
const {promisify} = require('util');
const {exec} = require('child_process');

// @ts-ignore
const babel = require('@babel/core');

/**
 * One of them will be added to the BABEL_OPTS.plugin array
 * @type {{systemjs: string, commonjs: *[], umd: string}}
 */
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
const readFile = promisify(fs.readFile);
const writeFile = promisify(fs.writeFile);

/**
 * @param {string} code
 * @param {Object} options - See https://babeljs.io/docs/en/options
 * @param {boolean} [removeEndings=false]
 * @returns {Promise<string>} Returns the transformed code string
 */
function transform (code, options, removeEndings = false) {
    return new Promise((resolve, reject) => {
        // See https://babeljs.io/docs/en/babel-core
        // result: {code, map, ast}
        babel.transform(code, options, (/** @type Error*/err, /** @type Object*/result) => {
            if (err) {
                return reject(err);
            }

            if (removeEndings) {
                return resolve(
                    result.code.replace(
                        /(\nimport [^"']+["'])([^"']+).js(["'];)/gm,
                        '$1$2$3'
                    )
                );
            }

            resolve(result.code);
        });
    });
}

/**
 * @returns {void}
 */
function usage () {
    console.log(`
Usage: node build.js or ./build.js [help] [node|browser|rn|low|moddable] [-m es2015|commonjs|systemjs|umd] [-f script.js]

Options:

  h | help | -h | --help   Show this usage text.

  Target:

  node       Build for node.js
  low        Build for low.js
  moddable   Build for Moddable
  browser    Build for webbrowsers
  rn         Build for React Native

  -m Choose the target module system. Default is CommonJS, other options are ES2015, 
     SystemJS and UMD (all names need to be without any capitalization).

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
    return mkDir(dir).catch(err => {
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

    await Promise.all(
        files.map(file => deleteFile(dir, file))
    );

    await rmDir(dir);
}

/**
 * @param {Array<string>} directories
 * @param {boolean} [clean=false]
 * @returns {Promise<void>}
 */
async function mkAllDestDirs (directories, clean = false) {
    const LIBSUBDIRS = ['system', ...directories.filter(dir => !dir.includes('system-'))];

    if (clean) {
        await deleteDirectory(join(__dirname, 'lib'));
    }

    await mkDirExistOkay(join(__dirname, 'lib'));

    for (const dir of LIBSUBDIRS) {
        await mkDirExistOkay(join(__dirname, 'lib', dir));
    }
}

/**
 * @param {string} dir
 * @param {string} file
 * @param {boolean} removeEndings - If true, the code is processed to remove ".js" endings from
 * filenames in import statements
 * @returns {Promise<void>}
 */
async function transformAndWriteJsFile (dir, file, removeEndings) {
    const code = await readFile(join(__dirname, 'src', dir, file), 'utf8');

    if (!code) {
        return console.warn(`WARNING: empty file ${file}`);
    }

    const relDestination = dir.includes('system-') ?
        join('lib', 'system', file) :
        join('lib', dir, file);

    console.log(
        `Processing file ${join('src', dir, file)} ⇒ ${relDestination.replace(/\.ts$/, '')}[.ts]`
    );

    const destination = join(__dirname, relDestination.replace(/\.ts$/, ''));

    BABEL_OPTS.filename = file;

    try {
        const transformedCode = await transform(code, BABEL_OPTS, removeEndings);
        await writeFile(destination + '.js', transformedCode, {flag: 'w'});
    } catch (err) {
        return console.error(`Error processing ${file}:\n`, err);
    }

    if (destination.endsWith(join('tools', file.replace(/\.ts$/, '')))) {
        await chmod(destination + '.js', '755');
    } else {
        // await writeFile(destination + '.ts', code, {flag: 'w'});
    }
}

/**
 * This is used when called with "-f" and a single file as argument e.g. by watcher process
 * Expecting "file" to get relative paths starting with the folder directly (not with "./")
 * @param {string} file
 * @param {string} system
 * @returns {Promise<void>}
 */
async function processOneFile (file, system) {
    const filePath = file.split('/');

    if (filePath.length === 2) {
        // e.g. [ 'src', 'plan.ts' ]
        await transformAndWriteJsFile('', filePath[1], system === 'moddable');
    } else if (filePath.length === 3) {
        // Ignore any system files unless they belong to the currently targeted platform
        if (filePath[1].startsWith('system') && filePath[1] !== `system-${system}`) {
            console.log(`Ignoring ${file}, since the target platform is ${system}`);
            return;
        }

        // For example, [ 'src', 'util', 'function.js' ], or
        // [ 'src', 'system-nodejs', 'storage-base.js' ] if system === 'nodejs'
        await transformAndWriteJsFile(filePath[1], filePath[2], system === 'moddable');
    } else {
        throw new Error('Path has more parts than the expected 2 or 3: ' + file);
    }
}

/**
 * @param {string} system
 * @returns {Promise<void>}
 */
async function processAllFiles (system) {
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
            .filter(file => file.endsWith('.ts'))
            .map(file => transformAndWriteJsFile(join('.', dir), file, system === 'moddable'))
        );
    }

    console.log('\nCalling tsc to create declaration and map files...');

    exec(
        'tsc ' +
        '--declaration --outDir lib/ --emitDeclarationOnly --declarationMap --allowJs false' +
        ' --checkJs false --noEmit false &&' +
        'rm -r lib/system-*',
        (error, stdout, stderr) => {
            if (error) {
                console.error(`exec error: ${error}`);
                return;
            }

            if (stdout) {
                console.log(`stdout: ${stdout}`);
            }

            if (stderr) {
                console.log(`stderr: ${stderr}`);
            }

            console.log(`\nDone (target ${system}).`);
        }
    );
}

/**
 * @returns {Promise<void>}
 */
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
    } else if (process.argv.includes('mod') || process.argv.includes('moddable')) {
        system = 'moddable';
    } else if (process.argv.includes('browser')) {
        system = 'browser';
    } else if (process.argv.includes('rn') || process.argv.includes('react-native')) {
        system = 'react-native';
    } else {
        usage();
    }

    const mIndex = process.argv.findIndex(arg => arg.startsWith('-m'));

    if (mIndex >= 0) {
        const moduleTarget = (process.argv[mIndex + 1] || '').toLowerCase();

        switch (moduleTarget.toLocaleLowerCase()) {
            case 'es2015':
                console.log('MODULE SYSTEM: ES 2015 import/export module syntax');
                break;

            case 'commonjs':
            case 'systemjs':
            case 'umd':
                console.log(`MODULE SYSTEM: ${moduleTarget} import/export module syntax`);
                // @ts-ignore
                BABEL_OPTS.plugins.push(BABEL_MODULE_TARGETS[moduleTarget]);
                break;

            default:
                throw new Error(
                    'Option -m detected but no valid module system string (see usage with -h)'
                );
        }
    } else if (system !== 'moddable') {
        console.log('MODULE SYSTEM: CommonJS import/export module syntax');
        BABEL_OPTS.plugins.push(BABEL_MODULE_TARGETS.commonjs);
    }

    // Called by a watcher process for a single file?
    const fIndex = process.argv.findIndex(arg => arg.startsWith('-f'));

    if (fIndex >= 0) {
        const file = process.argv[fIndex + 1];

        if (typeof file !== 'string') {
            throw new Error('Option -f detected but no filename');
        }

        if (file.startsWith('src/')) {
            await processOneFile(file, system);
        }
    } else {
        await processAllFiles(system);
    }
}

run().catch(err => {
    console.log(err.message);
    process.exit(1);
});
