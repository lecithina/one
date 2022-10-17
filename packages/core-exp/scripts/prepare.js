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

const reallog = console.log;

console.log = (...args) => {
    reallog(...args);

    for (const arg of args) {
        fs.writeFileSync('/tmp/log.txt', arg + '\n', {
            flag: 'a'
        });
    }
};

console.log(`CWD: ${process.cwd()}`);
console.log(`ARGS: ${JSON.stringify(process.argv)}`);

const {buildIfNotBuilt} = require('./_build-common');

async function run() {
    console.log('========== one.core: Move system folder ==========');
    await buildIfNotBuilt();
    console.log('========== one.core: End move system folder ==========');
}

run().catch(err => {
    console.log(err.message);
    process.exit(1);
});
