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
 * @file Build project files for nodejs or for browsers. This is triggered on "npm publish" and
 * on "npm install" when the source is the one.core GitHub repository. When the one.core package
 * is used npm does not invoke the "prepare" step.
 *
 * For installations from GitHub sources the "[pre|post]prepare" step(s) of npm use a temporary
 * directory. The repository is cloned, the lifecycle steps including "prepare" are run, then
 * npm does a "pack" step to create a package what is then used to install into the parent
 * project's `node_modules` directory.
 *
 * See {@link https://docs.npmjs.com/cli/v8/using-npm/scripts#npm-install}, however, the details
 * especially of how installaions from GitHub work are not documented.
 *
 * in addition to  using a temporary directory to install into the "prepare" step also includes
 * the installation of all dependencies and also all the devDependencies listed in package.json
 * to be installed.
 *
 * See {https://docs.npmjs.com/cli/v8/using-npm/scripts#life-cycle-scripts} under "prepare", quote:
 *
 * > NOTE: If a package being installed through git contains a prepare script, its dependencies
 * > and devDependencies will be installed, and the prepare script will be run, before the
 * > package is packaged and installed.
 */

const fs = require('fs');
const {join} = require('path');
const {execSync} = require('child_process');
const {rm} = fs.promises;
const {addBabelPlugin, createDeclarationFiles, processAllFiles} = require('./_build-common');

const MODULE_SYSTEM = 'commonjs';

/**
 * ### Publishing the one.core package: `npm publish` or `npm pack`
 *
 * Different from normal builds, this does not create a `lib/system/` folder from
 * `lib/system-browser/` or `lib/system-nodejs`. Instead, the resulting package will contain both
 * those system folders.
 *
 * The selection of the system will be done when somebody installs that package and this prepare
 * script is called through `npm install` and finds a `lib/` folder already present but no
 * `src/` folder.
 * @returns {Promise<void>}
 */
async function buildForPublishing() {
    console.log('\n=> Begin building one.core for PUBLISHING ==========');

    addBabelPlugin(MODULE_SYSTEM);

    await rm('lib', {recursive: true, force: true});
    await processAllFiles('src', 'lib', undefined, MODULE_SYSTEM);
    await createDeclarationFiles('src', 'lib');

    await processAllFiles('test', 'test', undefined, MODULE_SYSTEM);
    await createDeclarationFiles('test', 'test');

    await rm(join('lib', 'system'), {recursive: true, force: true});

    console.log('=> Generating doc/API/ using "jsdoc3"...');
    await rm(join('doc', 'API'), {recursive: true, force: true});
    execSync('jsdoc --verbose -a undefined -a public -c jsdoc.json', {stdio: 'inherit'});

    console.log('=> Done building one.core for PUBLISHING ==========\n');
}

/**
 * Two options: package.json pointed to
 *
 * * The GitHub source repository.
 *
 * We are working on a  clone of the full repository which npm installs in a temporary directory
 * and runs the installation script(s) there. Then it copies everything listed in the
 * package.json `"files"` section over into `node_modules` and runs the installation scripts
 * *again* from that location. The `npm` parameter `--foreground-scripts will only show output
 * from that second run done in `node_modules/@refinio/one.core/`.
 *
 * * The published package.
 *
 * The pre-built one.core _package_ does not incldue source and development files. The `lib/`
 * folder contains both browser and node.js system files, during package installation one is
 * selected and chosen as `@refinio/one.core/lib/system/` folder.
 * @returns {Promise<void>}
 */
async function run() {
    console.log('========== Prepare one.core ==========');
    await buildForPublishing();
    console.log('========== End prepare one.core ==========');
}

process.chdir(join(__dirname, '..'));

run().catch(err => {
    console.log(err.message);
    process.exit(1);
});
