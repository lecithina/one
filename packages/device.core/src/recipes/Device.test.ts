import { describe, it, expect } from 'vitest';
import { DeviceRecipe } from './Device.js';

describe('Device Recipe', () => {
  it('should have correct recipe name', () => {
    expect(DeviceRecipe.name).toBe('Device');
  });

  it('should have name as ID field', () => {
    const nameRule = DeviceRecipe.rule.find(r => r.itemprop === 'name');
    expect(nameRule).toBeDefined();
    expect(nameRule?.isId).toBe(true);
    expect(nameRule?.itemtype).toEqual({ type: 'string' });
  });

  it('should have owner as ID field (composite key)', () => {
    const ownerRule = DeviceRecipe.rule.find(r => r.itemprop === 'owner');
    expect(ownerRule).toBeDefined();
    expect(ownerRule?.isId).toBe(true);
    expect(ownerRule?.itemtype).toEqual({
      type: 'referenceToId',
      allowedTypes: new Set(['Person'])
    });
  });

  it('should have exactly two ID fields (composite key)', () => {
    const idFields = DeviceRecipe.rule.filter(r => r.isId === true);
    expect(idFields).toHaveLength(2);
    expect(idFields.map(f => f.itemprop)).toEqual(['name', 'owner']);
  });

  it('should have interfaces field as required set', () => {
    const interfacesRule = DeviceRecipe.rule.find(r => r.itemprop === 'interfaces');
    expect(interfacesRule).toBeDefined();
    expect(interfacesRule?.optional).toBeUndefined(); // Required field
    expect(interfacesRule?.itemtype).toEqual({
      type: 'set',
      item: { type: 'string' }
    });
  });

  it('should have displayName as required field', () => {
    const displayNameRule = DeviceRecipe.rule.find(r => r.itemprop === 'displayName');
    expect(displayNameRule).toBeDefined();
    expect(displayNameRule?.optional).toBeUndefined(); // Required field
    expect(displayNameRule?.itemtype).toEqual({ type: 'string' });
  });

  it('should have optional manufacturer field', () => {
    const manufacturerRule = DeviceRecipe.rule.find(r => r.itemprop === 'manufacturer');
    expect(manufacturerRule).toBeDefined();
    expect(manufacturerRule?.optional).toBe(true);
    expect(manufacturerRule?.itemtype).toEqual({ type: 'string' });
  });

  it('should have optional model field', () => {
    const modelRule = DeviceRecipe.rule.find(r => r.itemprop === 'model');
    expect(modelRule).toBeDefined();
    expect(modelRule?.optional).toBe(true);
    expect(modelRule?.itemtype).toEqual({ type: 'string' });
  });

  it('should have optional description field', () => {
    const descriptionRule = DeviceRecipe.rule.find(r => r.itemprop === 'description');
    expect(descriptionRule).toBeDefined();
    expect(descriptionRule?.optional).toBe(true);
    expect(descriptionRule?.itemtype).toEqual({ type: 'string' });
  });

  it('should have all expected fields', () => {
    const expectedFields = [
      'name',
      'owner',
      'interfaces',
      'displayName',
      'manufacturer',
      'model',
      'description'
    ];
    const actualFields = DeviceRecipe.rule.map(r => r.itemprop);
    expect(actualFields).toEqual(expectedFields);
  });
});
