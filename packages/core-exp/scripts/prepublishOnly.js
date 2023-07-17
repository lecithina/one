#!/usr/bin/env node

/*
  eslint-disable
  no-console,
  @typescript-eslint/explicit-function-return-type
 */

import {rm} from 'fs/promises';

import {generateDocumentation} from './makeDocs.js';

async function run() {
    console.log('########## one.core: PrepublishOnly ##########');
    console.log(`CWD:  ${process.cwd()}`);
    console.log(`ARGS: ${JSON.stringify(process.argv)}`);

    await rm('lib', {recursive: true, force: true});

    // tsc --build is done through prepare.js script

    await generateDocumentation();

    console.log('########## one.core: End PrepublishOnly ##########\n');
}

run().catch(err => {
    console.log(err.message);
    process.exit(1);
});
