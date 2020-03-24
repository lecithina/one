export const CONFIGURATION = {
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

export const FUNCTION = {
    init: 'init',
    generateFirstPairingInformation: 'generateFirstPairingInformation',
    connectFirstTime: 'connect',
    authenticateWithExchangingPubKeys: 'authenticateWithExchangingPubKeys',
    connectNextTime: 'connect',
    authenticateWithoutExchangingPubKeys: 'authenticateWithExchangingPubKeys',
    closeAllConnections: 'closeAllConnections'
};
