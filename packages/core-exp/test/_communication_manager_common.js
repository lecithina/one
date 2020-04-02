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
      secret: 'password',
      directory: 'OneStorage'
    }
  },
  bob: {
    instanceOptions: {
      name: 'personBob',
      email: 'personBob',
      secret: 'password',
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
  closeAllConnections: 'closeAllConnections',
  generateTaveOverPairingInformation: 'generateTaveOverPairingInformation',
  connectForTakeOver: 'connectForTakeOver',
  checkExistence: 'checkExistence',
  emptyChum: 'emptyChum'
};
exports.FUNCTION = FUNCTION;