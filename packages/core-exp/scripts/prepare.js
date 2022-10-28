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
    redirectOutputToFile,
    generateDocumentationIfNotExist
} = require('./_build-common');

// #### Debug Start - Remove me ####
redirectOutputToFile('/tmp/log.txt');
// #### Debug End - Remove me ####

async function run() {
    // console.log('========== one.core: Prepare ==========');
    // console.log(`CWD:  ${process.cwd()}`);
    // console.log(`ARGS: ${JSON.stringify(process.argv)}`);
    await buildIfNotBuilt('commonjs');
    await generateDocumentationIfNotExist();
    // console.log('========== one.core: End Prepare ==========');
}

run().catch(err => {
    console.log(err.message);
    process.exit(1);
});
