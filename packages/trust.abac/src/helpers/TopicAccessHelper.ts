/**
 * TopicAccessHelper - Grant and revoke topic-specific access
 *
 * Manages per-topic certificate contexts. Instead of granting 'chat:*'
 * (which exposes ALL chats), this grants 'chat:topicId' for each topic
 * a person participates in.
 *
 * @example
 * ```typescript
 * // When creating a topic or adding a participant:
 * await grantTopicAccess({
 *   localPersonId: myId,
 *   remotePersonId: participantId,
 *   topicId: topicIdHash,
 *   storeObject: async (obj) => storeVersionedObject(obj)
 * });
 *
 * // When removing a participant:
 * await revokeTopicAccess({
 *   localPersonId: myId,
 *   remotePersonId: participantId,
 *   topicId: topicIdHash,
 *   storeObject: async (obj) => storeVersionedObject(obj)
 * });
 * ```
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { AccessCertificate } from '../recipes/AccessCertificate.js';
import type { TrustLevel } from '../types/filter-types.js';
import { makeCertificateId } from '../types/filter-types.js';
import {
  buildChatContext,
  addChatAccess,
  removeChatAccess,
  DEFAULT_CONTEXTS
} from '../types/context-types.js';
import type { PairingCertificateResult } from './PairingCertificateHelper.js';

/**
 * Configuration for topic access operations
 */
export interface TopicAccessConfig {
  /** Local person ID (the issuer) */
  localPersonId: SHA256IdHash<Person>;

  /** Remote person ID (the subject - who we're granting/revoking access to) */
  remotePersonId: SHA256IdHash<Person>;

  /** Topic ID to grant/revoke access to */
  topicId: string;

  /** Function to store the certificate */
  storeObject: (obj: AccessCertificate) => Promise<{ hash: SHA256Hash; idHash?: SHA256IdHash<any> }>;

  /**
   * Function to load existing certificate contexts for this person.
   * If not provided, starts with DEFAULT_CONTEXTS.TRUSTED_CONTACT.
   */
  loadExistingContexts?: () => Promise<string[] | undefined>;

  /** Trust level to use (default: 'trusted') */
  trustLevel?: TrustLevel;

  /** Whether the subject can delegate access (default: false for topic access) */
  delegationAllowed?: boolean;
}

/**
 * Grant access to a specific topic.
 *
 * Creates or updates the AccessCertificate to include the topic context.
 * This is the proper way to grant chat access - per topic, not wildcard.
 *
 * @param config - Configuration with person IDs and topic ID
 * @returns Certificate result with updated contexts
 */
export async function grantTopicAccess(
  config: TopicAccessConfig
): Promise<PairingCertificateResult> {
  const {
    localPersonId,
    remotePersonId,
    topicId,
    storeObject,
    loadExistingContexts,
    trustLevel = 'trusted',
    delegationAllowed = false
  } = config;

  // Load existing contexts or start with defaults
  let contexts: string[];
  if (loadExistingContexts) {
    const existing = await loadExistingContexts();
    contexts = existing ?? [...DEFAULT_CONTEXTS.TRUSTED_CONTACT];
  } else {
    contexts = [...DEFAULT_CONTEXTS.TRUSTED_CONTACT];
  }

  // Add topic-specific access
  contexts = addChatAccess(contexts, topicId);

  // Generate certificate ID for versioning
  const certId = makeCertificateId(localPersonId, remotePersonId);

  // Create the certificate
  const certificate: AccessCertificate = {
    $type$: 'AccessCertificate',
    id: certId,
    subject: remotePersonId,
    trustLevel,
    contexts: JSON.stringify(contexts),
    delegationAllowed,
    issuedAt: Date.now(),
    expiresAt: undefined
  };

  // Store the certificate
  const result = await storeObject(certificate);

  const topicContext = buildChatContext(topicId);
  console.log(
    `[TopicAccess] Granted ${topicContext} to ${remotePersonId.substring(0, 8)}... ` +
    `(total contexts: ${contexts.length})`
  );

  return {
    certHash: result.hash,
    certificate,
    certId
  };
}

/**
 * Revoke access to a specific topic.
 *
 * Updates the AccessCertificate to remove the topic context.
 *
 * @param config - Configuration with person IDs and topic ID
 * @returns Certificate result with updated contexts
 */
export async function revokeTopicAccess(
  config: TopicAccessConfig
): Promise<PairingCertificateResult> {
  const {
    localPersonId,
    remotePersonId,
    topicId,
    storeObject,
    loadExistingContexts,
    trustLevel = 'trusted',
    delegationAllowed = false
  } = config;

  // Must have existing contexts to revoke
  if (!loadExistingContexts) {
    throw new Error('loadExistingContexts is required for revokeTopicAccess');
  }

  const existing = await loadExistingContexts();
  if (!existing || existing.length === 0) {
    throw new Error(`No existing certificate found for ${remotePersonId}`);
  }

  // Remove topic-specific access
  const contexts = removeChatAccess(existing, topicId);

  // Generate certificate ID for versioning
  const certId = makeCertificateId(localPersonId, remotePersonId);

  // Create the updated certificate
  const certificate: AccessCertificate = {
    $type$: 'AccessCertificate',
    id: certId,
    subject: remotePersonId,
    trustLevel,
    contexts: JSON.stringify(contexts),
    delegationAllowed,
    issuedAt: Date.now(),
    expiresAt: undefined
  };

  // Store the certificate
  const result = await storeObject(certificate);

  const topicContext = buildChatContext(topicId);
  console.log(
    `[TopicAccess] Revoked ${topicContext} from ${remotePersonId.substring(0, 8)}... ` +
    `(remaining contexts: ${contexts.length})`
  );

  return {
    certHash: result.hash,
    certificate,
    certId
  };
}

/**
 * Grant access to multiple topics at once.
 *
 * More efficient than calling grantTopicAccess multiple times
 * as it only creates one certificate.
 */
export async function grantMultipleTopicAccess(
  config: Omit<TopicAccessConfig, 'topicId'> & { topicIds: string[] }
): Promise<PairingCertificateResult> {
  const {
    localPersonId,
    remotePersonId,
    topicIds,
    storeObject,
    loadExistingContexts,
    trustLevel = 'trusted',
    delegationAllowed = false
  } = config;

  // Load existing contexts or start with defaults
  let contexts: string[];
  if (loadExistingContexts) {
    const existing = await loadExistingContexts();
    contexts = existing ?? [...DEFAULT_CONTEXTS.TRUSTED_CONTACT];
  } else {
    contexts = [...DEFAULT_CONTEXTS.TRUSTED_CONTACT];
  }

  // Add all topic-specific contexts
  for (const topicId of topicIds) {
    contexts = addChatAccess(contexts, topicId);
  }

  // Generate certificate ID for versioning
  const certId = makeCertificateId(localPersonId, remotePersonId);

  // Create the certificate
  const certificate: AccessCertificate = {
    $type$: 'AccessCertificate',
    id: certId,
    subject: remotePersonId,
    trustLevel,
    contexts: JSON.stringify(contexts),
    delegationAllowed,
    issuedAt: Date.now(),
    expiresAt: undefined
  };

  // Store the certificate
  const result = await storeObject(certificate);

  console.log(
    `[TopicAccess] Granted ${topicIds.length} topics to ${remotePersonId.substring(0, 8)}... ` +
    `(total contexts: ${contexts.length})`
  );

  return {
    certHash: result.hash,
    certificate,
    certId
  };
}
