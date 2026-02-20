import { describe, it, expect } from 'vitest';
import {
  encodePolicyMatch,
  decodePolicyMatch,
  isPolicyMatch,
  matchesPattern
} from './matching.js';

describe('encodePolicyMatch', () => {
  it('should encode basic policy match', () => {
    const match = encodePolicyMatch({
      priority: 900,
      action: 'allow'
    });

    expect(match).toBe('policy:900:allow:*:*:*:*');
  });

  it('should encode with caller types', () => {
    const match = encodePolicyMatch({
      priority: 800,
      action: 'allow-with-audit',
      callerTypes: ['hash1' as any, 'hash2' as any]
    });

    expect(match).toBe('policy:800:allow-with-audit:hash1,hash2:*:*:*');
  });

  it('should encode with rate limit', () => {
    const match = encodePolicyMatch({
      priority: 700,
      action: 'rate-limit',
      rateLimit: {
        maxRequests: 100,
        windowMs: 60000,
        keyBy: 'caller'
      }
    });

    expect(match).toBe('policy:700:rate-limit:*:*:*:*:rl:100:60000:caller');
  });
});

describe('decodePolicyMatch', () => {
  it('should decode basic policy match', () => {
    const result = decodePolicyMatch('supply-1', 'policy:900:allow:*:*:*:*');

    expect(result).not.toBeNull();
    expect(result!.id).toBe('supply-1');
    expect(result!.priority).toBe(900);
    expect(result!.action).toBe('allow');
    expect(result!.callerTypes).toBeNull();
    expect(result!.plans).toBeNull();
  });

  it('should decode with specific values', () => {
    const result = decodePolicyMatch('supply-2', 'policy:800:deny:hash1,hash2:ep1:plan*:method*');

    expect(result).not.toBeNull();
    expect(result!.callerTypes).toEqual(['hash1', 'hash2']);
    expect(result!.entryPoints).toEqual(['ep1']);
    expect(result!.plans).toEqual(['plan*']);
    expect(result!.methods).toEqual(['method*']);
  });

  it('should return null for non-policy match', () => {
    const result = decodePolicyMatch('supply-3', 'other:match');
    expect(result).toBeNull();
  });
});

describe('isPolicyMatch', () => {
  it('should return true for policy prefix', () => {
    expect(isPolicyMatch('policy:900:allow:*:*:*:*')).toBe(true);
  });

  it('should return false for other prefixes', () => {
    expect(isPolicyMatch('other:match')).toBe(false);
  });
});

describe('matchesPattern', () => {
  it('should match null patterns (any)', () => {
    expect(matchesPattern('anything', null)).toBe(true);
  });

  it('should match exact string', () => {
    expect(matchesPattern('contacts', ['contacts'])).toBe(true);
    expect(matchesPattern('contacts', ['other'])).toBe(false);
  });

  it('should match wildcard *', () => {
    expect(matchesPattern('anything', ['*'])).toBe(true);
  });

  it('should match suffix wildcard', () => {
    expect(matchesPattern('deleteContact', ['delete*'])).toBe(true);
    expect(matchesPattern('getContact', ['delete*'])).toBe(false);
  });

  it('should match prefix wildcard', () => {
    expect(matchesPattern('getContact', ['*Contact'])).toBe(true);
    expect(matchesPattern('getUser', ['*Contact'])).toBe(false);
  });
});
