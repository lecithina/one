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

const {readFile, writeFile} = fs.promises;

const {log} = require('./_helpers.js');

console.log = log;

const FILES = ['lib/', 'test/*.js', 'doc/', 'scripts/', 'package.json', 'LICENSE.md', 'README.md'];

async function run() {
    console.log('========== PrepublishOnly one.core ==========');
    console.log('Create backup of package.json and add a "files" section');

    const packageJsonOrigTxt = await readFile('./package.json', 'utf8');

    // The .ORIG backup package.json will be used to restore package.json  after publishiing,
    // using lifecycle script postpublish.js
    await writeFile('package.json.ORIG', packageJsonOrigTxt);

    const packageJson = JSON.parse(packageJsonOrigTxt);
    packageJson.files = FILES;
    await writeFile('package.json', JSON.stringify(packageJson, null, 4) + '\n');

    console.log('========== End PrepublishOnly one.core ==========');
}

process.chdir(join(__dirname, '..'));

run().catch(err => {
    console.log(err.message);
    process.exit(1);
});
