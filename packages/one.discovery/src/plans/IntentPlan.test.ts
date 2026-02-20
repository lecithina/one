import { describe, it, expect, beforeEach, vi } from 'vitest';
import { IntentPlan, type Intent, type IntentState } from './IntentPlan';
import type { UniversalSupply } from '../recipes/Supply';
import type { UniversalDemand } from '../recipes/Demand';

describe('IntentPlan', () => {
  const createSupply = (): UniversalSupply => ({
    id: 'supply-1',
    domain: 'transport',
    keywords: ['sync'],
    supplierId: 'person-1' as any,
    authority: 'person-1' as any,
    visibility: 'public',
    payload: { endpoint: '192.168.1.1:49497' },
    cost: 0.1,
    createdAt: new Date(),
    updatedAt: new Date()
  });

  const createDemand = (): UniversalDemand => ({
    id: 'demand-1',
    domain: 'transport',
    keywords: ['sync'],
    demanderId: 'person-2' as any,
    acceptFrom: 'public',
    payload: {},
    createdAt: new Date()
  });

  describe('createIntent', () => {
    it('should create an intent from supply and demand', () => {
      const supply = createSupply();
      const demand = createDemand();

      const intent = IntentPlan.createIntent(supply, demand, {
        score: 0.95,
        reason: 'Keyword match: sync'
      });

      expect(intent.id).toBeDefined();
      expect(intent.supplyId).toBe('supply-1');
      expect(intent.demandId).toBe('demand-1');
      expect(intent.score).toBe(0.95);
      expect(intent.state).toBe('pending');
    });
  });

  describe('state transitions', () => {
    let intent: Intent;

    beforeEach(() => {
      const supply = createSupply();
      const demand = createDemand();
      intent = IntentPlan.createIntent(supply, demand, { score: 1.0 });
    });

    it('should transition from pending to running', () => {
      const updated = IntentPlan.start(intent);
      expect(updated.state).toBe('running');
      expect(updated.startedAt).toBeDefined();
    });

    it('should transition from running to completed', () => {
      const running = IntentPlan.start(intent);
      const completed = IntentPlan.complete(running, { connection: 'established' });

      expect(completed.state).toBe('completed');
      expect(completed.result).toEqual({ connection: 'established' });
      expect(completed.completedAt).toBeDefined();
    });

    it('should transition from running to failed', () => {
      const running = IntentPlan.start(intent);
      const failed = IntentPlan.fail(running, 'Connection timeout');

      expect(failed.state).toBe('failed');
      expect(failed.error).toBe('Connection timeout');
    });
  });
});
