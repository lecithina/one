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
const {join} = require('path');

const {rename, rm} = fs.promises;

const {log} = require('./_helpers.js');
const {fileExists} = require('./_helpers');
const {findHighestPkgJsonRefinioPlatform} = require('./_detect-platform');

console.log = log;

/**
 * ### Package installation: `npm install @refinio/one.core[@version]`
 *
 * This function handles installations of the package. The package only includes files listed in
 * the `"files"` section of `package.json`, which prepublishOnly.js adds to package.json before
 * publishing.
 * @returns {Promise<void>}
 */
async function preparePublishedPkg() {
    console.log('=> Begin setting up installation from package ==========');

    const system = (await findHighestPkgJsonRefinioPlatform()) || 'nodejs';

    console.log(`Platform: "${system}"`);

    if (!(await fileExists(join('lib', 'system')))) {
        console.log(`=> Moving lib/system-${system} => lib/system`);

        await rename(join('lib', `system-${system}`), join('lib', 'system'));

        console.log('=> Remove remaining lib/system-$PLATFORM folders PERMANENTLY');

        for (const p of ['nodejs', 'browser']) {
            await rm(join('lib', `system-${p}`), {recursive: true, force: true});
        }
    }

    console.log(`=> Done setting up package for platform "${system}" ==========`);
}

async function run() {
    console.log('========== Install one.core ==========');

    if (!(await fileExists('src')) && (await fileExists('lib'))) {
        // Installation into node_moduls of one.core from a package.
        // Selects the lib/system/ folder to use.
        await preparePublishedPkg();
    } else {
        console.log('DO NOTHING');
    }

    console.log('========== End install one.core ==========');
}

process.chdir(join(__dirname, '..'));

run().catch(err => {
    console.log(err.message);
    process.exit(1);
});
