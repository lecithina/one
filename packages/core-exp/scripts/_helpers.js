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
 * @file Build project files for nodejs, React-Native or for browsers, and strip type annotations.
 */

const fs = require('fs');
const {join} = require('path');
const {tmpdir} = require('os');

const {access, readdir, stat} = fs.promises;

/**
 * @param {string[]} str
 */
function log(...str) {
    fs.appendFileSync(join(tmpdir(), 'INSTALL-SCRIPTS-LOG.txt'), str.join(' ') + '\n', {
        encoding: 'utf8',
        flag: 'as'
    });
}

exports.log = log;

/**
 * @param {string} file
 * @returns {Promise<boolean>}
 */
async function fileExists(file) {
    // See the note at the top about the use of .catch()
    return await access(file, fs.constants.F_OK)
        .then(() => true)
        .catch(err => {
            if (err.code === 'ENOENT') {
                return false;
            }

            throw err;
        });
}

exports.fileExists = fileExists;
