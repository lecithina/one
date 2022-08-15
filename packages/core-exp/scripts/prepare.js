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

/**
 * This file  is for installs of @refinio/one.core from the GitHub git repo (instead of the
 * package). in that case the dev dependencies are needed because the build script is run.
 *
 * From {@link https://docs.npmjs.com/cli/v8/using-npm/scripts#life-cycle-scripts}
 *
 * NOTE: If a package being installed through git contains a "prepare" script, its dependencies
 * and devDependencies will be installed, and the prepare script will be run, before the package
 * is packaged and installed.
 *
 * @file prepare.js
 */
