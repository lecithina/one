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
 * @file These file provides helper functions for the install-step. Note that you are not
 * allowed to use dev-dependencies here, because they are not always available when installing.
 */

import {fileExists} from './_helpers.js';

/**
 * @returns {Promise<void>}
 */
export async function buildIfNotBuilt() {
    if (!(await fileExists('lib'))) {
        // Require it only on-demand, because this line requires dev-dependencies. If
        // dev-dependencies are missing this will fail badly.
        // const {build} = require('./_build-common.js');
        // await build(moduleSystem);
    }
}
