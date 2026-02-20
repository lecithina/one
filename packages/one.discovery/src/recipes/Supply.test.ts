import { describe, it, expect } from 'vitest';
import type { UniversalSupply, TrustLevel, Visibility } from './Supply';

describe('UniversalSupply', () => {
  it('should have required domain and keywords fields', () => {
    const supply: UniversalSupply = {
      id: 'supply-1',
      domain: 'transport',
      keywords: ['sync', 'realtime'],
      supplierId: 'person-hash-123' as any,
      authority: 'person-hash-123' as any,
      visibility: 'contacts',
      payload: { protocol: 'quicvc', endpoint: '192.168.1.1:49497' },
      cost: 0.1,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    expect(supply.domain).toBe('transport');
    expect(supply.keywords).toContain('sync');
    expect(supply.visibility).toBe('contacts');
  });

  it('should support optional location for spatial matching', () => {
    const supply: UniversalSupply = {
      id: 'supply-2',
      domain: 'spatial',
      keywords: ['nearby'],
      supplierId: 'person-hash-123' as any,
      authority: 'person-hash-123' as any,
      visibility: 'public',
      payload: {},
      cost: 0.5,
      location: { lat: 52.52, lng: 13.405 },
      createdAt: new Date(),
      updatedAt: new Date()
    };

    expect(supply.location).toBeDefined();
    expect(supply.location?.lat).toBe(52.52);
  });

  it('should support temporal validity', () => {
    const now = new Date();
    const future = new Date(now.getTime() + 3600000);

    const supply: UniversalSupply = {
      id: 'supply-3',
      domain: 'temporal',
      keywords: ['event'],
      supplierId: 'person-hash-123' as any,
      authority: 'person-hash-123' as any,
      visibility: 'public',
      payload: {},
      cost: 0,
      validFrom: now,
      validUntil: future,
      createdAt: now,
      updatedAt: now
    };

    expect(supply.validFrom).toBe(now);
    expect(supply.validUntil).toBe(future);
  });
});
