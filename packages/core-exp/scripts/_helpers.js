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

const {access} = fs.promises;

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

/**
 * Redirects output to a file for easier debugging npm stuff.
 *
 * @param {string} file
 */
function redirectOutputToFile(file) {
    const reallog = console.log;

    console.log = (...args) => {
        reallog(...args);

        for (const arg of args) {
            fs.writeFileSync(file, arg + '\n', {
                flag: 'a'
            });
        }
    };
}

exports.fileExists = fileExists;
exports.redirectOutputToFile = redirectOutputToFile;
