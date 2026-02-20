import { describe, it, expect } from 'vitest';
import { NetworkDeviceInfoRecipe } from './NetworkDeviceInfo.js';

describe('NetworkDeviceInfo Recipe', () => {
  it('should have correct recipe name', () => {
    expect(NetworkDeviceInfoRecipe.name).toBe('NetworkDeviceInfo');
  });

  it('should have mac as ID field', () => {
    const macRule = NetworkDeviceInfoRecipe.rule.find(r => r.itemprop === 'mac');
    expect(macRule).toBeDefined();
    expect(macRule?.isId).toBe(true);
  });

  it('should have networkType field', () => {
    const typeRule = NetworkDeviceInfoRecipe.rule.find(r => r.itemprop === 'networkType');
    expect(typeRule).toBeDefined();
    expect(typeRule?.itemtype).toEqual({ type: 'string' });
  });

  it('should have optional device reference', () => {
    const deviceRule = NetworkDeviceInfoRecipe.rule.find(r => r.itemprop === 'device');
    expect(deviceRule).toBeDefined();
    expect(deviceRule?.optional).toBe(true);
    expect(deviceRule?.itemtype).toEqual({
      type: 'referenceToId',
      allowedTypes: new Set(['Device'])
    });
  });
});
