import { describe, it, expect } from 'vitest';
import type { UniversalDemand } from './Demand';

describe('UniversalDemand', () => {
  it('should have required domain and keywords fields', () => {
    const demand: UniversalDemand = {
      id: 'demand-1',
      domain: 'transport',
      keywords: ['sync'],
      demanderId: 'person-hash-456' as any,
      acceptFrom: 'me',
      payload: { protocols: ['quicvc', 'webrtc'] },
      createdAt: new Date()
    };

    expect(demand.domain).toBe('transport');
    expect(demand.keywords).toContain('sync');
    expect(demand.acceptFrom).toBe('me');
  });

  it('should support spatial constraints', () => {
    const demand: UniversalDemand = {
      id: 'demand-2',
      domain: 'spatial',
      keywords: ['nearby'],
      demanderId: 'person-hash-456' as any,
      acceptFrom: 'contacts',
      payload: {},
      location: { lat: 52.52, lng: 13.405 },
      radius: 1000,
      createdAt: new Date()
    };

    expect(demand.location).toBeDefined();
    expect(demand.radius).toBe(1000);
  });

  it('should support quality constraints', () => {
    const demand: UniversalDemand = {
      id: 'demand-3',
      domain: 'compute',
      keywords: ['llm'],
      demanderId: 'person-hash-456' as any,
      acceptFrom: 'public',
      payload: { minMemory: 8192 },
      maxCost: 0.5,
      minQuality: 0.8,
      createdAt: new Date()
    };

    expect(demand.maxCost).toBe(0.5);
    expect(demand.minQuality).toBe(0.8);
  });
});
