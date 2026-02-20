import {describe, it, expect} from 'vitest';
import {channelDemandToTrustLevel, peerMeetsChannelDemand} from '../rules/default-rules.js';
import type {ChannelTrustLevel} from '../types/sync-types.js';

describe('channelDemandToTrustLevel', () => {
    it('maps none to unknown', () => {
        expect(channelDemandToTrustLevel('none')).toBe('unknown');
    });

    it('maps low to low', () => {
        expect(channelDemandToTrustLevel('low')).toBe('low');
    });

    it('maps medium to trusted', () => {
        expect(channelDemandToTrustLevel('medium')).toBe('trusted');
    });

    it('maps high to trusted', () => {
        expect(channelDemandToTrustLevel('high')).toBe('trusted');
    });

    it('maps self to me', () => {
        expect(channelDemandToTrustLevel('self')).toBe('me');
    });
});

describe('peerMeetsChannelDemand', () => {
    it('trusted peer meets none demand', () => {
        expect(peerMeetsChannelDemand('trusted', 'none')).toBe(true);
    });

    it('unknown peer meets none demand', () => {
        expect(peerMeetsChannelDemand('unknown', 'none')).toBe(true);
    });

    it('unknown peer does not meet trusted demand', () => {
        expect(peerMeetsChannelDemand('unknown', 'medium')).toBe(false);
    });

    it('low peer meets low demand', () => {
        expect(peerMeetsChannelDemand('low', 'low')).toBe(true);
    });

    it('low peer does not meet medium demand', () => {
        expect(peerMeetsChannelDemand('low', 'medium')).toBe(false);
    });

    it('trusted peer meets medium demand', () => {
        expect(peerMeetsChannelDemand('trusted', 'medium')).toBe(true);
    });

    it('trusted peer meets high demand', () => {
        expect(peerMeetsChannelDemand('trusted', 'high')).toBe(true);
    });

    it('trusted peer does not meet self demand', () => {
        expect(peerMeetsChannelDemand('trusted', 'self')).toBe(false);
    });

    it('me meets self demand', () => {
        expect(peerMeetsChannelDemand('me', 'self')).toBe(true);
    });

    it('me meets all demands', () => {
        const demands: ChannelTrustLevel[] = ['none', 'low', 'medium', 'high', 'self'];
        for (const demand of demands) {
            expect(peerMeetsChannelDemand('me', demand)).toBe(true);
        }
    });

    it('ignore peer meets no demands', () => {
        const demands: ChannelTrustLevel[] = ['none', 'low', 'medium', 'high', 'self'];
        for (const demand of demands) {
            expect(peerMeetsChannelDemand('ignore', demand)).toBe(false);
        }
    });
});
