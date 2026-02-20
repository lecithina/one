import { describe, it, expect, beforeEach } from 'vitest';
import { KeywordMatcherPlan } from './KeywordMatcherPlan';
import type { UniversalSupply } from '../recipes/Supply';
import type { UniversalDemand } from '../recipes/Demand';

describe('KeywordMatcherPlan', () => {
  let matcher: KeywordMatcherPlan;

  const createSupply = (overrides: Partial<UniversalSupply> = {}): UniversalSupply => ({
    id: 'supply-1',
    domain: 'transport',
    keywords: ['sync', 'realtime'],
    supplierId: 'person-1' as any,
    authority: 'person-1' as any,
    visibility: 'public',
    payload: {},
    cost: 0.1,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides
  });

  const createDemand = (overrides: Partial<UniversalDemand> = {}): UniversalDemand => ({
    id: 'demand-1',
    domain: 'transport',
    keywords: ['sync'],
    demanderId: 'person-2' as any,
    acceptFrom: 'public',
    payload: {},
    createdAt: new Date(),
    ...overrides
  });

  beforeEach(() => {
    matcher = new KeywordMatcherPlan();
  });

  describe('filter', () => {
    it('should filter supplies by matching keywords', () => {
      const supplies = [
        createSupply({ id: 's1', keywords: ['sync', 'realtime'] }),
        createSupply({ id: 's2', keywords: ['backup', 'archive'] }),
        createSupply({ id: 's3', keywords: ['sync', 'batch'] })
      ];
      const demand = createDemand({ keywords: ['sync'] });

      const filtered = matcher.filter(supplies, demand);

      expect(filtered).toHaveLength(2);
      expect(filtered.map(s => s.id)).toContain('s1');
      expect(filtered.map(s => s.id)).toContain('s3');
    });

    it('should require all demand keywords to match', () => {
      const supplies = [
        createSupply({ id: 's1', keywords: ['sync', 'realtime'] }),
        createSupply({ id: 's2', keywords: ['sync'] })
      ];
      const demand = createDemand({ keywords: ['sync', 'realtime'] });

      const filtered = matcher.filter(supplies, demand);

      expect(filtered).toHaveLength(1);
      expect(filtered[0].id).toBe('s1');
    });

    it('should filter by domain', () => {
      const supplies = [
        createSupply({ id: 's1', domain: 'transport' }),
        createSupply({ id: 's2', domain: 'storage' })
      ];
      const demand = createDemand({ domain: 'transport' });

      const filtered = matcher.filter(supplies, demand);

      expect(filtered).toHaveLength(1);
      expect(filtered[0].id).toBe('s1');
    });
  });

  describe('score', () => {
    it('should score based on keyword overlap', () => {
      const supply = createSupply({ keywords: ['sync', 'realtime', 'fast'] });
      const demand = createDemand({ keywords: ['sync', 'realtime'] });

      const score = matcher.score(supply, demand);

      // 2 out of 2 demand keywords matched
      expect(score).toBe(1.0);
    });

    it('should return 0 for no keyword match', () => {
      const supply = createSupply({ keywords: ['backup'] });
      const demand = createDemand({ keywords: ['sync'] });

      const score = matcher.score(supply, demand);

      expect(score).toBe(0);
    });
  });

  describe('rank', () => {
    it('should rank by cost (lower is better)', () => {
      const supplies = [
        createSupply({ id: 's1', cost: 0.5 }),
        createSupply({ id: 's2', cost: 0.1 }),
        createSupply({ id: 's3', cost: 0.3 })
      ];

      const ranked = matcher.rank(supplies);

      expect(ranked[0].id).toBe('s2');
      expect(ranked[1].id).toBe('s3');
      expect(ranked[2].id).toBe('s1');
    });
  });
});
