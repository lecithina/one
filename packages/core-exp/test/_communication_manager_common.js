"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.FUNCTION = exports.CONFIGURATION = void 0;
const CONFIGURATION = {
  alice: {
    instanceOptions: {
      name: 'personAlice',
      email: 'personAlice',
      secret: 'personAlice',
      directory: 'OneStorage'
    }
  },
  bob: {
    instanceOptions: {
      name: 'personBob',
      email: 'personBob',
      secret: 'personBob',
      directory: 'OneStorage'
    }
  },
  commServerUrl: 'ws://localhost:8000/'
};
exports.CONFIGURATION = CONFIGURATION;
const FUNCTION = {
  init: 'init',
  generateFirstPairingInformation: 'generateFirstPairingInformation',
  connectFirstTime: 'connect',
  connectNextTime: 'connectNextTime',
  closeAllConnections: 'closeAllConnections'
};
exports.FUNCTION = FUNCTION;