#!/usr/bin/env node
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

'use strict';

const {
    buildIfNotBuilt,
    copyPlatformSystemToSystemFolderIfExists,
    redirectOutputToFile,
    removePlatformSystemFolders,
    isCwdInsideNodeModules
} = require('./_build-common');
const {findHighestPkgJsonRefinioPlatform} = require('./_detect-platform');

// #### Debug Start - Remove me ####
redirectOutputToFile('/tmp/log.txt');
// #### Debug End - Remove me ####

async function run() {
    const system = (await findHighestPkgJsonRefinioPlatform()) || 'nodejs';

    console.log(`########## one.core: Install (${system}) ##########`);
    console.log(`CWD:  ${process.cwd()}`);
    console.log(`ARGS: ${JSON.stringify(process.argv)}`);

    await buildIfNotBuilt('commonjs');
    await copyPlatformSystemToSystemFolderIfExists(system);

    if (await isCwdInsideNodeModules('@refinio/one.core')) {
        await removePlatformSystemFolders();
    }

    console.log('########## one.core: End install ##########\n');
}

run().catch(err => {
    console.log(err.message);
    process.exit(1);
});
