import { describe, it, expect, beforeEach, vi } from 'vitest';
import { RegistryPlan, type Supply, type Demand } from './RegistryPlan';

describe('RegistryPlan', () => {
  let registry: RegistryPlan;

  const createSupply = (overrides: Partial<Supply> = {}): Supply => ({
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

  const createDemand = (overrides: Partial<Demand> = {}): Demand => ({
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
    registry = new RegistryPlan();
  });

  describe('supply registration', () => {
    it('should register and retrieve supplies by domain', () => {
      const supply = createSupply();
      registry.registerSupply(supply);

      const supplies = registry.getSuppliesByDomain('transport');
      expect(supplies).toHaveLength(1);
      expect(supplies[0].id).toBe('supply-1');
    });

    it('should retrieve supplies by keyword', () => {
      registry.registerSupply(createSupply({ id: 's1', keywords: ['sync', 'fast'] }));
      registry.registerSupply(createSupply({ id: 's2', keywords: ['backup'] }));

      const supplies = registry.getSuppliesByKeyword('sync');
      expect(supplies).toHaveLength(1);
      expect(supplies[0].id).toBe('s1');
    });

    it('should emit event on supply registration', async () => {
      const callback = vi.fn();
      registry.onSupplyRegistered(callback);

      const supply = createSupply();
      registry.registerSupply(supply);

      // Wait for async emission (OEvent.emit runs in Promise.resolve().then())
      await new Promise(resolve => setImmediate(resolve));

      expect(callback).toHaveBeenCalledWith(supply);
    });
  });

  describe('demand registration', () => {
    it('should register and retrieve demands by domain', () => {
      const demand = createDemand();
      registry.registerDemand(demand);

      const demands = registry.getDemandsByDomain('transport');
      expect(demands).toHaveLength(1);
      expect(demands[0].id).toBe('demand-1');
    });

    it('should emit event on demand registration', async () => {
      const callback = vi.fn();
      registry.onDemandRegistered(callback);

      const demand = createDemand();
      registry.registerDemand(demand);

      // Wait for async emission (OEvent.emit runs in Promise.resolve().then())
      await new Promise(resolve => setImmediate(resolve));

      expect(callback).toHaveBeenCalledWith(demand);
    });
  });

  describe('matching', () => {
    it('should match supplies to demands by domain and keywords', () => {
      registry.registerSupply(createSupply({ id: 's1', keywords: ['sync', 'realtime'] }));
      registry.registerSupply(createSupply({ id: 's2', keywords: ['backup'], domain: 'storage' }));

      const demand = createDemand({ keywords: ['sync'] });
      const matches = registry.match(demand);

      expect(matches).toHaveLength(1);
      expect(matches[0].supply.id).toBe('s1');
    });

    it('should return intents sorted by cost', () => {
      registry.registerSupply(createSupply({ id: 's1', cost: 0.5, keywords: ['sync'] }));
      registry.registerSupply(createSupply({ id: 's2', cost: 0.1, keywords: ['sync'] }));
      registry.registerSupply(createSupply({ id: 's3', cost: 0.3, keywords: ['sync'] }));

      const demand = createDemand({ keywords: ['sync'] });
      const matches = registry.match(demand);

      expect(matches[0].supply.id).toBe('s2');
      expect(matches[1].supply.id).toBe('s3');
      expect(matches[2].supply.id).toBe('s1');
    });
  });
});
