#!/usr/bin/env node
'use strict';

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.start = start;
exports.stop = stop;

var _ws = require("ws");

const Groups = new Map();

function log(...args) {
  if (!suppressLogs) {
    console.log(...args);
  }
}

function registerNewClient(ws, msg) {
  if (typeof msg !== 'string') {
    return ws.close(4001, 'Invalid message');
  }

  let msgObj;

  try {
    msgObj = JSON.parse(msg);
  } catch (err) {
    return ws.close(4001, 'Invalid JSON');
  }

  if (msgObj.type !== 0) {
    return ws.close(4001, 'Unexpected message type');
  }

  const groupName = msgObj.args;

  if (typeof groupName !== 'string') {
    return ws.close(4001, 'Missing group name');
  }

  const currentMembers = Groups.get(groupName);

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
}

function broadcastMessageToGroup(groupName, message, msgOriginWs) {
  const allMemberWs = Groups.get(groupName);

  if (!allMemberWs) {
    throw new Error(`No member Set object for group ${groupName}`);
  }

  for (const memberWs of allMemberWs.values()) {
    if (memberWs !== msgOriginWs && memberWs.readyState === memberWs.OPEN) {
      memberWs.send(message);
    }
  }
}

let wss = undefined;
let suppressLogs = true;

function onConnection(ws) {
  log('A client connected.');
  let groupName;

  ws.onclose = () => {
    if (typeof groupName === 'string') {
      log(`Client in group "${groupName}" disconnected.`);
      const currentMembers = Groups.get(groupName);

      if (!currentMembers) {
        throw new Error(`No member Set object for group ${groupName}`);
      }

      currentMembers.delete(ws);
      currentMembers.forEach(ws => ws.close(4011));

      if (currentMembers.size === 0) {
        Groups.delete(groupName);
      }
    }
  };

  ws.onmessage = ev => {
    const message = ev.data;

    if (typeof groupName === 'string') {
      broadcastMessageToGroup(groupName, message, ws);
    } else {
      groupName = registerNewClient(ws, message);
    }
  };

  ws.onerror = ev => {
    console.error('Client error:', ev);
    ws.close(4000);
  };
}

function start({
  host = 'localhost',
  port = 8000,
  silent = false
} = {}) {
  suppressLogs = silent;
  log(`Starting WebSocket server at ${host}:${port}`);
  wss = new _ws.Server({
    host,
    port
  });
  wss.on('connection', onConnection);
}

function stop() {
  log('Closed WebSocket server');

  if (wss !== undefined) {
    wss.close();
    wss = undefined;
  }
}

if (require.main === module) {
  start();
}