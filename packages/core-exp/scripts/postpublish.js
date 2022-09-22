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

const fs = require('fs');
const {join} = require('path');

const {rename} = fs.promises;

const {log} = require('./_helpers.js');

console.log = log;

async function run() {
    console.log('========== Postpublish one.core ==========');
    console.log('Restore the original package.json changed in prepublishOnly');

    await rename('package.json.ORIG', 'package.json');

    console.log('========== End Postpublish one.core ==========');
}

process.chdir(join(__dirname, '..'));

run().catch(err => {
    console.log(err.message);
    process.exit(1);
});
