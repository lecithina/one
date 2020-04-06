export const CONFIGURATION = {
    alice: {
        instanceOptions: {
            name: 'personAlice',
            email: 'personAlice',
            secret: 'pass1',
            directory: 'OneStorage'
        }
    },
    bob: {
        instanceOptions: {
            name: 'personBob',
            email: 'personBob',
            secret: 'pass1',
            directory: 'OneStorage'
        }
    },
    commServerUrl: 'ws://localhost:8000/'
};

export const FUNCTION = {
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
