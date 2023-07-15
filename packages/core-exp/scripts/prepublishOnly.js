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

import {rm} from 'fs/promises';
import {generateDocumentation} from './makeDocs.js';

async function run() {
    console.log('########## one.core: PrepublishOnly ##########');
    console.log(`CWD:  ${process.cwd()}`);
    console.log(`ARGS: ${JSON.stringify(process.argv)}`);

    await rm('lib', {recursive: true, force: true});
    await rm('tsconfig.src.tsbuildinfo', {force: true});
    await rm('tsconfig.test.tsbuildinfo', {force: true});
    await rm('tsconfig.tsbuildinfo', {force: true});

    await generateDocumentation();

    console.log('########## one.core: End PrepublishOnly ##########\n');
}

run().catch(err => {
    console.log(err.message);
    process.exit(1);
});
