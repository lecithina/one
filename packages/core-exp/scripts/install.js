#!/usr/bin/env node

'use strict';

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

const {buildIfNotBuilt, moveTargetSystemFolder} = require('./_build-common');
const {findHighestPkgJsonRefinioPlatform} = require('./_detect-platform');

async function run() {
    console.log('========== one.core: Install ==========');

    let system = await findHighestPkgJsonRefinioPlatform();

    if (system === undefined) {
        console.log('Nobody defined for which platform to build');
        system = 'nodejs';
    }

    await buildIfNotBuilt();
    await moveTargetSystemFolder(system);
    console.log('========== one.core: End install ==========');
}

/** process.chdir(join(__dirname, '..')); */

run().catch(err => {
    console.log(err.message);
    process.exit(1);
});
