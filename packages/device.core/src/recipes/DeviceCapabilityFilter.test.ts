import { describe, it, expect } from 'vitest';
import { DeviceCapabilityFilterRecipe } from './DeviceCapabilityFilter.js';

describe('DeviceCapabilityFilter Recipe', () => {
  it('should have correct recipe name', () => {
    expect(DeviceCapabilityFilterRecipe.name).toBe('DeviceCapabilityFilter');
  });

  it('should have device as ID field with Device reference', () => {
    const deviceRule = DeviceCapabilityFilterRecipe.rule.find(r => r.itemprop === 'device');
    expect(deviceRule).toBeDefined();
    expect(deviceRule?.isId).toBe(true);
    expect(deviceRule?.itemtype).toEqual({
      type: 'referenceToId',
      allowedTypes: new Set(['Device'])
    });
  });

  it('should have user as ID field with Person reference', () => {
    const userRule = DeviceCapabilityFilterRecipe.rule.find(r => r.itemprop === 'user');
    expect(userRule).toBeDefined();
    expect(userRule?.isId).toBe(true);
    expect(userRule?.itemtype).toEqual({
      type: 'referenceToId',
      allowedTypes: new Set(['Person'])
    });
  });

  it('should have exactly two ID fields (composite key)', () => {
    const idFields = DeviceCapabilityFilterRecipe.rule.filter(r => r.isId === true);
    expect(idFields).toHaveLength(2);
    expect(idFields.map(f => f.itemprop)).toEqual(['device', 'user']);
  });

  it('should have optional allowedCapabilities field', () => {
    const allowedRule = DeviceCapabilityFilterRecipe.rule.find(r => r.itemprop === 'allowedCapabilities');
    expect(allowedRule).toBeDefined();
    expect(allowedRule?.optional).toBe(true);
    expect(allowedRule?.itemtype).toEqual({
      type: 'bag',
      item: { type: 'string' }
    });
  });

  it('should have optional blockedCapabilities field', () => {
    const blockedRule = DeviceCapabilityFilterRecipe.rule.find(r => r.itemprop === 'blockedCapabilities');
    expect(blockedRule).toBeDefined();
    expect(blockedRule?.optional).toBe(true);
    expect(blockedRule?.itemtype).toEqual({
      type: 'bag',
      item: { type: 'string' }
    });
  });

  it('should have optional allowedNetworks field', () => {
    const networksRule = DeviceCapabilityFilterRecipe.rule.find(r => r.itemprop === 'allowedNetworks');
    expect(networksRule).toBeDefined();
    expect(networksRule?.optional).toBe(true);
    expect(networksRule?.itemtype).toEqual({
      type: 'bag',
      item: { type: 'string' }
    });
  });

  it('should have exactly 5 rules (device, user, allowedCapabilities, blockedCapabilities, allowedNetworks)', () => {
    expect(DeviceCapabilityFilterRecipe.rule).toHaveLength(5);
  });
});
