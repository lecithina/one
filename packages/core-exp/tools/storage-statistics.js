#!/usr/bin/env node
'use strict';

var _interopRequireDefault = require("@babel/runtime/helpers/interopRequireDefault");

var _regenerator = _interopRequireDefault(require("@babel/runtime/regenerator"));

require("core-js/modules/web.dom.iterable");

require("core-js/modules/es6.array.iterator");

require("core-js/modules/es6.object.keys");

require("core-js/modules/es6.array.sort");

require("core-js/modules/es6.array.map");

require("regenerator-runtime/runtime");

var _asyncToGenerator2 = _interopRequireDefault(require("@babel/runtime/helpers/asyncToGenerator"));

var Instance = require('../lib/instance.js');

var StorageStatistics = require('../lib/storage-statistics.js');

var directory = process.argv[2];

if (!directory) {
  console.log('\nUsage: ./tools/storage-statistics.js [path]\n' + '\nExample: ./tools/storage-statistics.js /C/ONE/\n');
  process.exit(0);
}

var run = function () {
  var _ref = (0, _asyncToGenerator2.default)(_regenerator.default.mark(function _callee() {
    var result, unfinished, output;
    return _regenerator.default.wrap(function _callee$(_context) {
      while (1) {
        switch (_context.prev = _context.next) {
          case 0:
            _context.next = 2;
            return Instance.init({
              email: 'foo@bar.com',
              instanceName: 'Dontcare',
              directory: directory
            });

          case 2:
            _context.next = 4;
            return StorageStatistics.storageObjectsOverview();

          case 4:
            result = _context.sent;
            unfinished = result.nrUnfinishedPlans;
            output = "\nTotal nr. of files: ".concat(result.nrFiles, "\n\nNr. of objects by type:\n\n").concat(Object.keys(result.typeCounts).sort().map(function (type) {
              return '  ' + type + ': ' + result.typeCounts[type];
            }).join('\n'), "\n\nNr. of unfinished Plans: ").concat(unfinished.length, "\n");

            if (unfinished.length > 0) {
              output += '\nHashes of unfinished Plan objects:\n' + JSON.stringify(unfinished, null, 4);
            }

            console.log(output);

          case 9:
          case "end":
            return _context.stop();
        }
      }
    }, _callee, this);
  }));

  return function run() {
    return _ref.apply(this, arguments);
  };
}();

run().catch(console.error);