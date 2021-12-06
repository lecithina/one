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

const {execSync} = require('child_process');
const fs = require('fs');
const {join} = require('path');

const {rename, rm, stat} = fs.promises;

const {findHighestPkgJsonRefinioPlatform} = require('./_detect-platform.js');

/**
 * @returns {Promise<void>}
 */
async function prepareSourceRepo() {
    console.log('=> Calling scripts/build.js');
    execSync('node scripts/build.js', {stdio: 'inherit'});
}

/**
 * @returns {Promise<void>}
 */
async function preparePublishedPkg() {
    console.log('========== Setup one.core ==========');

    const system = (await findHighestPkgJsonRefinioPlatform()) || 'nodejs';

    console.log(`Platform: "${system}"`);

    try {
        await stat(join('lib', 'system'));
    } catch (err) {
        if (err.code === 'ENOENT') {
            console.log(`=> Moving lib/system-${system} => lib/system`);

            await rename(join('lib', `system-${system}`), join('lib', 'system'));

            console.log('=> Remove remaining lib/system-$PLATFORM folders PERMANENTLY');

            for (const p of ['nodejs', 'browser']) {
                await rm(join('lib', `system-${p}`), {recursive: true, force: true});
            }
        }

        throw err;
    }

    console.log(`========== Done setting up one.core for platform "${system}" ==========`);
}

/**
 * Two options: package.json pointed to
 * - the GitHub source repository and this is a clone of the full repo
 * - the published package, which does not incldue source and development files
 * @returns {Promise<void>}
 */
async function run() {
    let st;

    try {
        st = await stat('src');
    } catch (err) {
        if (err.code !== 'ENOENT') {
            throw err;
        }
    }

    if (st !== undefined && st.isDirectory()) {
        await prepareSourceRepo();
    } else {
        await preparePublishedPkg();
    }
}

process.chdir(join(__dirname, '..'));

run().catch(err => {
    console.log(err.message);
    process.exit(1);
});
