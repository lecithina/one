#!/usr/bin/env node
'use strict';

require("core-js/modules/es6.array.for-each");

require("core-js/modules/es7.symbol.async-iterator");

require("core-js/modules/es6.symbol");

require("core-js/modules/es6.set");

require("core-js/modules/web.dom.iterable");

require("core-js/modules/es6.array.iterator");

require("core-js/modules/es6.string.iterator");

require("core-js/modules/es6.map");

var WebSocketServer = require('ws').Server;

var Groups = new Map();

var registerNewClient = function registerNewClient(ws, msg) {
  if (typeof msg !== 'string') {
    return ws.close(4001, 'Invalid message');
  }

  var msgObj;

  try {
    msgObj = JSON.parse(msg);
  } catch (err) {
    return ws.close(4001, 'Invalid JSON');
  }

  if (msgObj.type !== 'REGISTER') {
    return ws.close(4001, 'Unexpected message type');
  }

  var groupName = msgObj.args;

  if (typeof groupName !== 'string') {
    return ws.close(4001, 'Missing group name');
  }

  var currentMembers = Groups.get(groupName);

  if (currentMembers === undefined) {
    Groups.set(groupName, new Set([ws]));
    return groupName;
  }

  if (currentMembers.size === 2) {
    return ws.close(4001, 'Group is already full');
  }

  currentMembers.add(ws);
  broadcastMessageToGroup(groupName, JSON.stringify({
    responseId: msgObj.requestId,
    data: {
      groupSize: currentMembers.size
    }
  }));
  return groupName;
};

var broadcastMessageToGroup = function broadcastMessageToGroup(groupName, message, msgOriginWs) {
  var allMemberWs = Groups.get(groupName);

  if (!allMemberWs) {
    throw new Error("No member Set object for group ".concat(groupName));
  }

  var _iteratorNormalCompletion = true;
  var _didIteratorError = false;
  var _iteratorError = undefined;

  try {
    for (var _iterator = allMemberWs.values()[Symbol.iterator](), _step; !(_iteratorNormalCompletion = (_step = _iterator.next()).done); _iteratorNormalCompletion = true) {
      var memberWs = _step.value;

      if (memberWs !== msgOriginWs && memberWs.readyState === memberWs.OPEN) {
        memberWs.send(message);
      }
    }
  } catch (err) {
    _didIteratorError = true;
    _iteratorError = err;
  } finally {
    try {
      if (!_iteratorNormalCompletion && _iterator.return != null) {
        _iterator.return();
      }
    } finally {
      if (_didIteratorError) {
        throw _iteratorError;
      }
    }
  }
};

var wss = undefined;
var suppressLogs = true;

module.exports.start = function () {
  var _ref = arguments.length > 0 && arguments[0] !== undefined ? arguments[0] : {},
      _ref$host = _ref.host,
      host = _ref$host === void 0 ? 'localhost' : _ref$host,
      _ref$port = _ref.port,
      port = _ref$port === void 0 ? 8000 : _ref$port,
      _ref$silent = _ref.silent,
      silent = _ref$silent === void 0 ? false : _ref$silent;

  suppressLogs = silent;

  if (!suppressLogs) {
    console.log("Starting WebSocket server at ".concat(host, ":").concat(port));
  }

  wss = new WebSocketServer({
    host: host,
    port: port
  });
  wss.on('connection', function (ws) {
    if (!suppressLogs) {
      console.log('A client connected.');
    }

    var groupName;

    ws.onclose = function () {
      if (typeof groupName === 'string') {
        if (!suppressLogs) {
          console.log("Client in group \"".concat(groupName, "\" disconnected."));
        }

        var currentMembers = Groups.get(groupName);

        if (!currentMembers) {
          throw new Error("No member Set object for group ".concat(groupName));
        }

        currentMembers.delete(ws);
        currentMembers.forEach(function (ws) {
          return ws.close(4011);
        });

        if (currentMembers.size === 0) {
          Groups.delete(groupName);
        }
      }
    };

    ws.onmessage = function (ev) {
      var message = ev.data;

      if (typeof groupName === 'string') {
        broadcastMessageToGroup(groupName, message, ws);
      } else {
        groupName = registerNewClient(ws, message);
      }
    };

    ws.onerror = function (ev) {
      console.error('Client error:', ev);
      ws.close(4000);
    };
  });
};

module.exports.stop = function () {
  if (!suppressLogs) {
    console.log('Closed WebSocket server');
  }

  if (wss !== undefined) {
    wss.close();
    wss = undefined;
  }
};

if (require.main === module) {
  module.exports.start();
}