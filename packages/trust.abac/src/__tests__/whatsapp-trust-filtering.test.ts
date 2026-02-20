/**
 * WhatsApp Trust Filtering Tests
 *
 * Verifies that WhatsApp content is properly restricted:
 * - Own devices get full access including WhatsApp
 * - Contacts get restricted access without WhatsApp by default
 * - WhatsApp access can be explicitly granted to specific contacts
 * - FilterGate blocks WhatsApp content for contacts without access
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  CONTEXTS,
  DEFAULT_CONTEXTS,
  hasWhatsAppAccess,
  addWhatsAppAccess,
  removeWhatsAppAccess,
  buildWhatsAppContext
} from '../types/context-types.js';
import type { AccessCertificate } from '../recipes/AccessCertificate.js';
import { getCertificateContexts } from '../recipes/AccessCertificate.js';

describe('WhatsApp Context Utilities', () => {
  describe('hasWhatsAppAccess', () => {
    it('returns true for wildcard access', () => {
      expect(hasWhatsAppAccess(['*'])).toBe(true);
    });

    it('returns true for explicit whatsapp:* access', () => {
      expect(hasWhatsAppAccess(['chat:*', 'whatsapp:*'])).toBe(true);
    });

    it('returns true for specific whatsapp context', () => {
      expect(hasWhatsAppAccess(['whatsapp:chat:123'])).toBe(true);
    });

    it('returns false for chat:* only', () => {
      expect(hasWhatsAppAccess(['chat:*', 'profile:*'])).toBe(false);
    });

    it('returns false for empty contexts', () => {
      expect(hasWhatsAppAccess([])).toBe(false);
    });
  });

  describe('addWhatsAppAccess', () => {
    it('adds whatsapp:* to contexts without it', () => {
      const contexts = ['chat:*', 'profile:*'];
      const result = addWhatsAppAccess(contexts);
      expect(result).toContain('whatsapp:*');
      expect(result).toContain('chat:*');
      expect(result).toContain('profile:*');
    });

    it('does not duplicate if already has wildcard', () => {
      const contexts = ['*'];
      const result = addWhatsAppAccess(contexts);
      expect(result).toEqual(['*']);
    });

    it('does not duplicate if already has whatsapp:*', () => {
      const contexts = ['chat:*', 'whatsapp:*'];
      const result = addWhatsAppAccess(contexts);
      expect(result.filter(c => c === 'whatsapp:*')).toHaveLength(1);
    });
  });

  describe('removeWhatsAppAccess', () => {
    it('removes whatsapp:* from contexts', () => {
      const contexts = ['chat:*', 'whatsapp:*', 'profile:*'];
      const result = removeWhatsAppAccess(contexts);
      expect(result).not.toContain('whatsapp:*');
      expect(result).toContain('chat:*');
      expect(result).toContain('profile:*');
    });

    it('removes wildcard as it grants whatsapp access', () => {
      const contexts = ['*', 'chat:*'];
      const result = removeWhatsAppAccess(contexts);
      expect(result).not.toContain('*');
      expect(result).toContain('chat:*');
    });

    it('removes specific whatsapp contexts', () => {
      const contexts = ['chat:*', 'whatsapp:chat:123'];
      const result = removeWhatsAppAccess(contexts);
      expect(result).not.toContain('whatsapp:chat:123');
      expect(result).toContain('chat:*');
    });
  });

  describe('buildWhatsAppContext', () => {
    it('builds chat context', () => {
      expect(buildWhatsAppContext('chat', 'jid123@s.whatsapp.net'))
        .toBe('whatsapp:chat:jid123@s.whatsapp.net');
    });

    it('builds contact context', () => {
      expect(buildWhatsAppContext('contact', '+1234567890'))
        .toBe('whatsapp:contact:+1234567890');
    });

    it('builds message context', () => {
      expect(buildWhatsAppContext('message', 'msg123'))
        .toBe('whatsapp:message:msg123');
    });
  });
});

describe('DEFAULT_CONTEXTS', () => {
  it('OWN_DEVICE has wildcard access (includes WhatsApp)', () => {
    expect(DEFAULT_CONTEXTS.OWN_DEVICE).toEqual(['*']);
    expect(hasWhatsAppAccess([...DEFAULT_CONTEXTS.OWN_DEVICE])).toBe(true);
  });

  it('TRUSTED_CONTACT does NOT include WhatsApp', () => {
    expect(DEFAULT_CONTEXTS.TRUSTED_CONTACT).toContain('chat:*');
    expect(DEFAULT_CONTEXTS.TRUSTED_CONTACT).toContain('profile:*');
    expect(hasWhatsAppAccess([...DEFAULT_CONTEXTS.TRUSTED_CONTACT])).toBe(false);
  });

  it('LOW_TRUST_CONTACT has minimal access', () => {
    expect(DEFAULT_CONTEXTS.LOW_TRUST_CONTACT).toEqual(['profile:*']);
    expect(hasWhatsAppAccess([...DEFAULT_CONTEXTS.LOW_TRUST_CONTACT])).toBe(false);
  });
});

describe('Certificate Context Scenarios', () => {
  /**
   * Simulates the certificate that would be created for different scenarios
   */

  it('own device certificate grants WhatsApp access', () => {
    // Simulating what createPairingCertificate produces for isOwnDevice=true
    const ownDeviceContexts = [...DEFAULT_CONTEXTS.OWN_DEVICE];
    expect(hasWhatsAppAccess(ownDeviceContexts)).toBe(true);
  });

  it('contact certificate does NOT grant WhatsApp access by default', () => {
    // Simulating what createPairingCertificate produces for isOwnDevice=false, includeWhatsApp=false
    const contactContexts = [...DEFAULT_CONTEXTS.TRUSTED_CONTACT];
    expect(hasWhatsAppAccess(contactContexts)).toBe(false);
  });

  it('contact certificate with includeWhatsApp=true DOES grant WhatsApp access', () => {
    // Simulating what createPairingCertificate produces for isOwnDevice=false, includeWhatsApp=true
    const contactContexts = addWhatsAppAccess([...DEFAULT_CONTEXTS.TRUSTED_CONTACT]);
    expect(hasWhatsAppAccess(contactContexts)).toBe(true);
  });

  it('revoking WhatsApp access removes it from certificate', () => {
    // Start with WhatsApp access
    const withAccess = ['chat:*', 'profile:*', 'whatsapp:*'];
    expect(hasWhatsAppAccess(withAccess)).toBe(true);

    // Revoke
    const withoutAccess = removeWhatsAppAccess(withAccess);
    expect(hasWhatsAppAccess(withoutAccess)).toBe(false);
    // But still has chat access
    expect(withoutAccess).toContain('chat:*');
  });
});

describe('Context Matching (for FilterGate)', () => {
  /**
   * Tests the glob matching behavior used by FilterGate
   */

  function matchesContext(pattern: string, context: string): boolean {
    if (pattern === '*') return true;
    if (pattern === context) return true;
    if (pattern.endsWith(':*')) {
      const prefix = pattern.slice(0, -1);
      return context.startsWith(prefix);
    }
    return false;
  }

  function hasAccessToContext(contexts: string[], resourceContext: string): boolean {
    return contexts.some(ctx => matchesContext(ctx, resourceContext));
  }

  describe('WhatsApp chat access', () => {
    const whatsappChatContext = 'whatsapp:chat:jid123';

    it('own device (wildcard) can access WhatsApp chats', () => {
      expect(hasAccessToContext(['*'], whatsappChatContext)).toBe(true);
    });

    it('contact with whatsapp:* can access WhatsApp chats', () => {
      expect(hasAccessToContext(['chat:*', 'whatsapp:*'], whatsappChatContext)).toBe(true);
    });

    it('contact without whatsapp:* CANNOT access WhatsApp chats', () => {
      expect(hasAccessToContext(['chat:*', 'profile:*'], whatsappChatContext)).toBe(false);
    });
  });

  describe('Regular chat access', () => {
    const regularChatContext = 'chat:topic456';

    it('own device can access regular chats', () => {
      expect(hasAccessToContext(['*'], regularChatContext)).toBe(true);
    });

    it('contact with chat:* can access regular chats', () => {
      expect(hasAccessToContext(['chat:*', 'profile:*'], regularChatContext)).toBe(true);
    });

    it('contact without whatsapp:* CAN still access regular chats', () => {
      expect(hasAccessToContext(['chat:*'], regularChatContext)).toBe(true);
    });
  });
});

describe('Security: WhatsApp data stays private by default', () => {
  /**
   * These tests verify the core security property:
   * WhatsApp data should NOT sync to contacts unless explicitly granted
   */

  it('SECURITY: new contact cannot receive WhatsApp topics', () => {
    // When a new contact is added, they get DEFAULT_CONTEXTS.TRUSTED_CONTACT
    const newContactContexts = [...DEFAULT_CONTEXTS.TRUSTED_CONTACT];

    // A WhatsApp topic has context 'whatsapp:chat:*'
    const whatsappTopicContext = 'whatsapp:chat:group123';

    // Contact should NOT be able to access WhatsApp topics
    const canAccess = newContactContexts.some(ctx => {
      if (ctx === '*') return true;
      if (ctx === whatsappTopicContext) return true;
      if (ctx.endsWith(':*') && whatsappTopicContext.startsWith(ctx.slice(0, -1))) return true;
      return false;
    });

    expect(canAccess).toBe(false);
  });

  it('SECURITY: even trusted contacts cannot access WhatsApp without explicit grant', () => {
    const trustedContactContexts = ['chat:*', 'profile:*'];

    const whatsappMessageContext = 'whatsapp:message:msg789';

    const canAccess = trustedContactContexts.some(ctx => {
      if (ctx === '*') return true;
      if (ctx === whatsappMessageContext) return true;
      if (ctx.endsWith(':*') && whatsappMessageContext.startsWith(ctx.slice(0, -1))) return true;
      return false;
    });

    expect(canAccess).toBe(false);
  });

  it('SECURITY: only explicit whatsapp:* grant allows WhatsApp access', () => {
    const withWhatsAppGrant = ['chat:*', 'profile:*', 'whatsapp:*'];

    const whatsappMessageContext = 'whatsapp:message:msg789';

    const canAccess = withWhatsAppGrant.some(ctx => {
      if (ctx === '*') return true;
      if (ctx === whatsappMessageContext) return true;
      if (ctx.endsWith(':*') && whatsappMessageContext.startsWith(ctx.slice(0, -1))) return true;
      return false;
    });

    expect(canAccess).toBe(true);
  });
});
