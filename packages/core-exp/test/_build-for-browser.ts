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

const {join} = require('path');
const {execSync} = require('child_process');

process.chdir(join(__dirname, '..'));

execSync('node ./scripts/build.js -t lib.nodejs nodejs', {stdio: 'inherit'});
execSync('node ./scripts/build.js browser', {stdio: 'inherit'});
