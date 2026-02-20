/**
 * Standard Context Types for Access Control
 *
 * Contexts scope what resources a certificate grants access to.
 * Use glob patterns: 'chat:*' matches 'chat:topic123', 'chat:abc', etc.
 */

/**
 * Standard context prefixes.
 * Use these with glob patterns for certificate contexts.
 */
export const CONTEXT_PREFIX = {
  /** Regular chat content (topics, messages, channels) */
  CHAT: 'chat',

  /** Profile and identity information */
  PROFILE: 'profile',

  /** WhatsApp-sourced content (topics, messages, contacts) */
  WHATSAPP: 'whatsapp',

  /** Health/medical data (highly restricted) */
  HEALTH: 'health',

  /** Financial data */
  FINANCE: 'finance'
} as const;

/**
 * Standard context patterns for certificates.
 */
export const CONTEXTS = {
  /** Access to all resources (use for own devices only) */
  ALL: '*',

  /** Access to all regular chat content */
  CHAT_ALL: 'chat:*',

  /** Access to all profile data */
  PROFILE_ALL: 'profile:*',

  /** Access to all WhatsApp content */
  WHATSAPP_ALL: 'whatsapp:*',

  /** Access to all health data */
  HEALTH_ALL: 'health:*'
} as const;

/**
 * Default contexts for different trust scenarios.
 * These exclude sensitive contexts like WhatsApp by default.
 *
 * IMPORTANT: Chat access is granted per-topic, NOT via wildcard.
 * Topic-specific contexts like 'chat:topicIdHash' are added when
 * participants are added to a topic.
 */
export const DEFAULT_CONTEXTS = {
  /**
   * For own devices (IoM/IoP) - full access including WhatsApp
   */
  OWN_DEVICE: ['*'],

  /**
   * For trusted contacts - profile access only.
   * Chat access is granted per-topic via grantTopicAccess().
   * NO wildcard chat:* - that would expose ALL chats.
   */
  TRUSTED_CONTACT: ['profile:*'],

  /**
   * For low trust contacts - minimal access
   */
  LOW_TRUST_CONTACT: ['profile:*']
} as const;

/**
 * Check if contexts include WhatsApp access.
 */
export function hasWhatsAppAccess(contexts: string[]): boolean {
  return contexts.some(ctx =>
    ctx === '*' ||
    ctx === 'whatsapp:*' ||
    ctx.startsWith('whatsapp:')
  );
}

/**
 * Add WhatsApp access to existing contexts.
 */
export function addWhatsAppAccess(contexts: string[]): string[] {
  if (hasWhatsAppAccess(contexts)) {
    return contexts;
  }
  return [...contexts, CONTEXTS.WHATSAPP_ALL];
}

/**
 * Remove WhatsApp access from contexts.
 */
export function removeWhatsAppAccess(contexts: string[]): string[] {
  return contexts.filter(ctx =>
    ctx !== '*' &&
    ctx !== 'whatsapp:*' &&
    !ctx.startsWith('whatsapp:')
  );
}

/**
 * Build a WhatsApp context for a specific resource.
 *
 * @example
 * buildWhatsAppContext('chat', 'jid123') // 'whatsapp:chat:jid123'
 * buildWhatsAppContext('contact', 'phone456') // 'whatsapp:contact:phone456'
 */
export function buildWhatsAppContext(type: 'chat' | 'contact' | 'message', id: string): string {
  return `whatsapp:${type}:${id}`;
}

// ============================================================================
// Topic-Specific Chat Access Helpers
// ============================================================================

/**
 * Build a chat context for a specific topic.
 *
 * @example
 * buildChatContext('abc123hash') // 'chat:abc123hash'
 */
export function buildChatContext(topicId: string): string {
  return `${CONTEXT_PREFIX.CHAT}:${topicId}`;
}

/**
 * Check if contexts include access to a specific topic.
 *
 * Matches:
 * - '*' (full access)
 * - 'chat:*' (all chats - legacy, should not be used)
 * - 'chat:topicId' (specific topic)
 */
export function hasChatAccess(contexts: string[], topicId: string): boolean {
  const topicContext = buildChatContext(topicId);
  return contexts.some(ctx =>
    ctx === '*' ||
    ctx === CONTEXTS.CHAT_ALL ||
    ctx === topicContext
  );
}

/**
 * Add access to a specific topic.
 * Returns new array with topic context added (if not already present).
 */
export function addChatAccess(contexts: string[], topicId: string): string[] {
  // If already has full access, no need to add specific topic
  if (contexts.includes('*') || contexts.includes(CONTEXTS.CHAT_ALL)) {
    return contexts;
  }

  const topicContext = buildChatContext(topicId);
  if (contexts.includes(topicContext)) {
    return contexts;
  }
  return [...contexts, topicContext];
}

/**
 * Remove access to a specific topic.
 * Returns new array without the topic context.
 */
export function removeChatAccess(contexts: string[], topicId: string): string[] {
  const topicContext = buildChatContext(topicId);
  return contexts.filter(ctx => ctx !== topicContext);
}

/**
 * Get all topic-specific chat contexts from a contexts array.
 * Excludes wildcards like '*' and 'chat:*'.
 */
export function getTopicContexts(contexts: string[]): string[] {
  return contexts.filter(ctx =>
    ctx.startsWith(`${CONTEXT_PREFIX.CHAT}:`) &&
    ctx !== CONTEXTS.CHAT_ALL
  );
}

/**
 * Extract topic IDs from topic-specific contexts.
 *
 * @example
 * extractTopicIds(['chat:abc123', 'profile:*']) // ['abc123']
 */
export function extractTopicIds(contexts: string[]): string[] {
  const prefix = `${CONTEXT_PREFIX.CHAT}:`;
  return contexts
    .filter(ctx => ctx.startsWith(prefix) && ctx !== CONTEXTS.CHAT_ALL)
    .map(ctx => ctx.slice(prefix.length));
}
