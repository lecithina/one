import { describe, it, expect } from 'vitest';
import { OneInstanceInfoRecipe } from './OneInstanceInfo.js';

describe('OneInstanceInfo Recipe', () => {
  it('should have correct recipe name', () => {
    expect(OneInstanceInfoRecipe.name).toBe('OneInstanceInfo');
  });

  it('should have instanceId as ID field', () => {
    const instanceIdRule = OneInstanceInfoRecipe.rule.find(r => r.itemprop === 'instanceId');
    expect(instanceIdRule).toBeDefined();
    expect(instanceIdRule?.isId).toBe(true);
    expect(instanceIdRule?.itemtype).toEqual({ type: 'string' });
  });

  it('should have optional device field with Device reference', () => {
    const deviceRule = OneInstanceInfoRecipe.rule.find(r => r.itemprop === 'device');
    expect(deviceRule).toBeDefined();
    expect(deviceRule?.optional).toBe(true);
    expect(deviceRule?.itemtype).toEqual({
      type: 'referenceToId',
      allowedTypes: new Set(['Device'])
    });
  });

  it('should have exactly 2 fields', () => {
    expect(OneInstanceInfoRecipe.rule).toHaveLength(2);
  });
});
