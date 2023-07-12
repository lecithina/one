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

const {rm} = require('fs/promises');
const {join} = require('path');
const {execSync} = require('child_process');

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

async function run() {
    await rm('lib', {recursive: true, force: true});

    console.log('########## one.core: PrepublishOnly ##########');
    console.log(`CWD:  ${process.cwd()}`);
    console.log(`ARGS: ${JSON.stringify(process.argv)}`);

    await generateDocumentation();

    console.log('########## one.core: End PrepublishOnly ##########\n');
}

run().catch(err => {
    console.log(err.message);
    process.exit(1);
});
