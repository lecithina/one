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
const {join, normalize, sep} = require('path');
const {execSync} = require('child_process');

const {cp, rm, mkdir, readdir, readFile, writeFile, unlink} = fs.promises;

// @ts-ignore
const babel = require('@babel/core');
const {fileExists} = require('./_helpers');

/**
 * @type {{
 *   presets: string[],
 *   sourceMap: boolean,
 *   plugins: any[],
 *   comments: boolean,
 *   filename: string
 * }}
 */
const BABEL_OPTS = {
    presets: ['@babel/preset-typescript'],
    sourceMap: true,
    plugins: [
        // https://babel.dev/docs/en/babel-plugin-transform-typescript
        ['@babel/plugin-transform-typescript', {strictMode: true}],
        // https://babel.dev/docs/en/babel-plugin-transform-runtime
        '@babel/plugin-transform-runtime'
    ],
    comments: false,
    filename: ''
};

/**
 * One of them will be added to the BABEL_OPTS.plugin array
 * @type {{systemjs:string, commonjs:[string,object], umd:string}}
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
 * @param {string} plugin
 * @returns {void}
 */
function addBabelPlugin(plugin) {
    switch (plugin) {
        case 'es2015':
            break;

        case 'commonjs':
        case 'systemjs':
        case 'umd':
            BABEL_OPTS.plugins.push(BABEL_MODULE_TARGETS[plugin]);
            break;

        default:
            throw new Error(
                'Option -m detected but no valid module system string (see usage with -h)'
            );
    }
}

/**
 * babel.transform returns
 * `['metadata', 'options', 'ast', 'code', 'map', 'sourceType']`
 * The "map" is an object of type `SourceMap`.
 * @typedef {object} SourceMap
 * @property {number} version
 * @property {string[]} sources
 * @property {string[]} names
 * @property {string} mappings
 * @property {string[]} sourcesContent
 */

/**
 * @param {string} code
 * @param {object} options - See https://babeljs.io/docs/en/options
 * @returns {Promise<{code:string, map:SourceMap}>} Returns the transformed code string
 */
function transform(code, options) {
    return new Promise((resolve, reject) => {
        // See https://babeljs.io/docs/en/babel-core
        // result: {code, map, ast}
        babel.transform(code, options, (/** @type {Error|null}*/ err, /** @type {any}*/ result) => {
            if (err) {
                return reject(err);
            }

            return resolve({code: result.code, map: result.map});
        });
    });
}

/**
 * @param {string} targetDir - Where to write the transpiled file to
 * @param {string} srcDir - Directory relative to PROJECT_ROOT
 * @param {string} file - The filename without path
 * @param {('nodejs'|'browser'|undefined)} system - nodejs, browser
 * @param {string} moduleTarget - commonjs, es2015, systemjs, umd
 * @returns {Promise<void>}
 */
async function transformAndWriteJsFile(targetDir, srcDir, file, system, moduleTarget) {
    if (!file.endsWith('.ts')) {
        return;
    }

    const fileBaseName = file.replace(/\.ts$/, '');
    const code = await readFile(join(__dirname, '..', srcDir, file), 'utf8');

    if (!code) {
        return console.warn(`WARNING: empty file ${file}`);
    }

    await mkdir(targetDir, {recursive: true});

    const destination = join(targetDir, fileBaseName);

    if (file.endsWith('.d.ts')) {
        if (targetDir === 'test') {
            return;
        }

        console.log(`Copying file ${join(srcDir, file)} ⇒ ${destination}.ts`);
        await writeFile(destination + '.ts', code, {flag: 'w'});
    } else {
        BABEL_OPTS.filename = file;

        const fileExtension =
            targetDir !== 'test' && system === 'nodejs' && moduleTarget === 'es2015'
                ? '.mjs'
                : '.js';

        console.log(`Processing file ${join(srcDir, file)} ⇒ ${destination}${fileExtension}`);

        const transformedCode = await transform(code, BABEL_OPTS);

        transformedCode.code += `\n//# sourceMappingURL=${fileBaseName}.js.map`;
        await writeFile(destination + fileExtension, transformedCode.code, {flag: 'w'});

        transformedCode.map.sources[0] = `../${srcDir}/` + transformedCode.map.sources[0];
        await writeFile(destination + fileExtension + '.map', JSON.stringify(transformedCode.map), {
            flag: 'w'
        });
    }
}

/**
 * @param {string} srcDir
 * @param {string} targetDir
 * @param {('nodejs'|'browser'|undefined)} system - nodejs, browser, undefined: build for PUBLISH
 * @param {string} moduleTarget - One of commonjs, es2015, systemjs, umd
 * @returns {Promise<void>}
 */
async function processAllFiles(srcDir, targetDir, system, moduleTarget) {
    console.log(`=> Processing directory ${srcDir}...`);

    const files = await readdir(srcDir);

    for (const file of files) {
        const stats = fs.statSync(join(srcDir, file));

        if (stats.isDirectory()) {
            if (
                system === undefined ||
                file.includes('system-' + system) ||
                // Ignore src/system/ dummy-stubs folder
                !file.startsWith('system')
            ) {
                await processAllFiles(
                    join(srcDir, file),
                    join(targetDir, file),
                    system,
                    moduleTarget
                );
            }
        } else {
            await transformAndWriteJsFile(targetDir, srcDir, file, system, moduleTarget);
        }
    }
}

/**
 * @param {string} srcDir
 * @param {string} targetDir
 * @returns {Promise<void>}
 */
async function createDeclarationFiles(srcDir, targetDir) {
    // The incremental build files can lead to unpredictable build issues for the full-build
    // run, possibly because the target directory is deleted first.
    try {
        console.log(`=> Remove tsc build cache file tsconfig.${srcDir}.tsbuildinfo`);
        await unlink(`tsconfig.${srcDir}.tsbuildinfo`);
    } catch (/** @type any */ err) {
        if (err.code !== 'ENOENT') {
            throw err;
        }
    }

    try {
        console.log(`=> Calling tsc for ${srcDir} => ${targetDir} to create declaration files...`);
        execSync(`npx --no-install tsc -p ${srcDir}/tsconfig.json --outDir ${targetDir}`, {
            stdio: 'inherit'
        });
    } catch (/** @type any */ err) {
        console.error(
            '\ntsc failed with ' +
                err.message +
                '   ERRORS CAN BE IGNORED if the declaration files were creasted.\n'
        );
    }
}

exports.addBabelPlugin = addBabelPlugin;
exports.createDeclarationFiles = createDeclarationFiles;
exports.processAllFiles = processAllFiles;
exports.transformAndWriteJsFile = transformAndWriteJsFile;

/**
 * Redirects output to a file for easier debugging npm stuff.
 *
 * @param {string} file
 */
function redirectOutputToFile(file) {
    const reallog = console.log;

    console.log = (...args) => {
        reallog(...args);

        for (const arg of args) {
            fs.writeFileSync(file, arg + '\n', {
                flag: 'a'
            });
        }
    };
}

/**
 * Build all ts files.
 *
 * This creates the *.js, *.d.ts and map files.
 *
 * @param {string} moduleSystem
 * @returns {Promise<void>}
 */
async function build(moduleSystem) {
    console.log('========== Begin building one.core ==========');

    addBabelPlugin(moduleSystem);

    // Step 1: Remove all output
    await rm('lib', {recursive: true, force: true});

    // Step 2: Build src/ and test/ folders and create declaration files
    await processAllFiles('src', 'lib', undefined, moduleSystem);
    await createDeclarationFiles('src', 'lib');
    await processAllFiles('test', 'test', undefined, moduleSystem);
    await createDeclarationFiles('test', 'test');

    // Step 3: Remove the system folder
    await rm(join('lib', 'system'), {recursive: true, force: true});

    console.log('========== Done building one.core ==========');
}

/**
 * @param {string} moduleSystem
 * @returns {Promise<void>}
 */
async function buildIfNotBuilt(moduleSystem) {
    if (!(await fileExists('lib'))) {
        await build(moduleSystem);
    }
}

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
 * @returns {Promise<void>}
 */
async function copyPlatformSystemToSystemFolder(system) {
    const source = join('lib', `system-${system}`);
    const target = join('lib', 'system');

    console.log(`=> Copy folder ${source} to ${target}`);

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
 * @returns {Promise<void>}
 */
async function copyPlatformSystemToSystemFolderIfExists(system) {
    const source = join('lib', `system-${system}`);

    if (!(await fileExists(source))) {
        return;
    }

    await copyPlatformSystemToSystemFolder(system);
}

/**
 * Remove the system-nodejs and system-browser.
 *
 * @returns {Promise<void>}
 */
async function removePlatformSystemFolders() {
    for (const system of ['nodejs', 'browser']) {
        const folder = `system-${system}`;
        console.log(`=> Remove folder ${folder}`);
        await rm(join('lib', folder), {recursive: true, force: true});
    }
}

/**
 *
 * @param {string} expectedLibPath
 * @returns {Promise<boolean>}
 */
async function isCwdInsideNodeModules(expectedLibPath) {
    const expected = join('node_modules', normalize(expectedLibPath)).split(sep);
    const cwd = normalize(process.cwd()).split(sep);

    console.log('#1', expected, cwd);

    if (cwd.length < expected.length) {
        return false;
    }

    const cwdLast = cwd.slice(-expected.length);

    console.log('#2', expected, cwdLast);

    for (let i = 0; i < cwdLast.length; ++i) {
        if (cwdLast[i] !== expected[i]) {
            return false;
        }
    }

    return true;
}

exports.redirectOutputToFile = redirectOutputToFile;
exports.build = build;
exports.buildIfNotBuilt = buildIfNotBuilt;
exports.generateDocumentation = generateDocumentation;
exports.generateDocumentationIfNotExist = generateDocumentationIfNotExist;
exports.copyPlatformSystemToSystemFolder = copyPlatformSystemToSystemFolder;
exports.copyPlatformSystemToSystemFolderIfExists = copyPlatformSystemToSystemFolderIfExists;
exports.removePlatformSystemFolders = removePlatformSystemFolders;
exports.isCwdInsideNodeModules = isCwdInsideNodeModules;
