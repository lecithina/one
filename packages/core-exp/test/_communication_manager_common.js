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
      secret: 'pass1',
      directory: 'test/Alice'
    }
  },
  bob: {
    instanceOptions: {
      name: 'personBob',
      email: 'personBob',
      secret: 'pass1',
      directory: 'test/Bob'
    }
  },
  dummy: {
    instanceOptions: {
      name: 'thirdPerson',
      email: 'thirdPerson',
      secret: 'dummy1',
      directory: 'test/third'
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
  emptyChum: 'emptyChum',
  connectNextTimeTakeOver: 'connectNextTimeTakeOver',
  generateFirstPairingInformationDummy: 'generateFirstPairingInformationDummy',
  connectFirstTimeDummy: 'connectFirstTimeDummy',
  emptyChumDummy: 'emptyChumDummy',
  getOwnerEmail: 'getOwnerEmail',
  getNonce: 'getNonce',
  connectToPersonalCloud: 'connectToPersonalCloud',
  overwriteOwner: 'overwriteOwner'
};
exports.FUNCTION = FUNCTION;