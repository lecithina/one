import {expect} from 'chai';
import OutgoingQuicVCRoute from '../lib/misc/ConnectionEstablishment/routes/OutgoingQuicVCRoute.js';

describe('OutgoingQuicVCRoute', () => {
    it('should have correct static type', () => {
        expect(OutgoingQuicVCRoute.staticType).to.equal('OutgoingQuicVCRoute');
    });

    it('should calculate route ID from quicvc URL', () => {
        const id = OutgoingQuicVCRoute.calculateId('quicvc://192.168.1.100:49497');
        expect(id).to.equal('OutgoingQuicVCRoute:quicvc://192.168.1.100:49497');
    });
});
