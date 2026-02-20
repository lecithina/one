/**
 * PairingCertificateHelper - Create certificates when pairing succeeds
 *
 * Called from the pairing flow to create an AccessCertificate for the
 * remote person. Trust level determines what sync is allowed.
 *
 * @example
 * ```typescript
 * import { createPairingCertificate } from '@refinio/trust.abac';
 *
 * // In onPairingSuccess callback:
 * const certHash = await createPairingCertificate({
 *   localPersonId: myPersonId,
 *   remotePersonId: peerPersonId,
 *   storeObject: (obj) => storeVersionedObject(obj)
 * });
 * ```
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { AccessCertificate } from '../recipes/AccessCertificate.js';
import type { TrustLevel } from '../types/filter-types.js';
import { makeCertificateId } from '../types/filter-types.js';
import { DEFAULT_CONTEXTS, addWhatsAppAccess, removeWhatsAppAccess, hasWhatsAppAccess } from '../types/context-types.js';

/**
 * Configuration for creating a pairing certificate
 */
export interface PairingCertificateConfig {
  /** Local person ID (the issuer) */
  localPersonId: SHA256IdHash<Person>;

  /** Remote person ID (the subject - who we're granting access to) */
  remotePersonId: SHA256IdHash<Person>;

  /** Function to store the certificate */
  storeObject: (obj: AccessCertificate) => Promise<{ hash: SHA256Hash; idHash?: SHA256IdHash<any> }>;

  /** Trust level to grant (default: 'trusted' for invitation-based pairing) */
  trustLevel?: TrustLevel;

  /**
   * Contexts to grant access to.
   * Default depends on isOwnDevice:
   * - Own device: ['*'] (full access including WhatsApp)
   * - Contact: ['chat:*', 'profile:*'] (NO WhatsApp)
   */
  contexts?: string[];

  /** Whether the subject can delegate access (default: true) */
  delegationAllowed?: boolean;

  /**
   * Whether this is pairing with own device (IoM/IoP) vs external contact.
   * Own devices get full access including WhatsApp.
   * Contacts get restricted access without WhatsApp by default.
   */
  isOwnDevice?: boolean;

  /**
   * Whether to grant WhatsApp access to this contact.
   * Only applies when isOwnDevice is false.
   * Default: false (WhatsApp data stays private)
   */
  includeWhatsApp?: boolean;

  /** Optional callback when certificate is created */
  onCertificateCreated?: (certHash: SHA256Hash, cert: AccessCertificate) => void | Promise<void>;
}

/**
 * Result of certificate creation
 */
export interface PairingCertificateResult {
  /** Hash of the stored certificate */
  certHash: SHA256Hash;

  /** The created certificate */
  certificate: AccessCertificate;

  /** Certificate ID (for versioning) */
  certId: string;
}

/**
 * Create an AccessCertificate for a successfully paired remote person.
 *
 * This is the primary integration point for the pairing flow. Call this
 * when pairing succeeds to create the certificate that authorizes sync.
 *
 * Default grants for invitation-based pairing:
 * - Trust level: trusted
 * - Contexts: all (*)
 * - Delegation: allowed
 *
 * @param config Certificate configuration
 * @returns Certificate hash and details
 */
export async function createPairingCertificate(
  config: PairingCertificateConfig
): Promise<PairingCertificateResult> {
  const {
    localPersonId,
    remotePersonId,
    storeObject,
    trustLevel = 'trusted',
    delegationAllowed = true,
    isOwnDevice = false,
    includeWhatsApp = false,
    onCertificateCreated
  } = config;

  // Determine contexts based on device type and WhatsApp setting
  let contexts: string[];
  if (config.contexts) {
    // Explicit contexts override defaults
    contexts = config.contexts;
  } else if (isOwnDevice) {
    // Own devices get full access including WhatsApp
    contexts = [...DEFAULT_CONTEXTS.OWN_DEVICE];
  } else {
    // Contacts get restricted access
    contexts = [...DEFAULT_CONTEXTS.TRUSTED_CONTACT];
    // Optionally add WhatsApp access
    if (includeWhatsApp) {
      contexts = addWhatsAppAccess(contexts);
    }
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
    expiresAt: undefined // No expiry - revocation creates new version
  };

  // Store the certificate
  const result = await storeObject(certificate);
  const certHash = result.hash;

  // Notify callback if provided
  if (onCertificateCreated) {
    await onCertificateCreated(certHash, certificate);
  }

  console.log(
    `[PairingCertificate] Created certificate for ${remotePersonId.substring(0, 8)}... ` +
    `(trust: ${trustLevel}, contexts: ${contexts.join(',')})`
  );

  return {
    certHash,
    certificate,
    certId
  };
}

/**
 * Create a low-trust certificate (for transitive/minimal verification).
 *
 * Use this for contacts added via transitive trust chains or
 * minimal verification.
 */
export async function createLowTrustCertificate(
  config: Omit<PairingCertificateConfig, 'trustLevel' | 'delegationAllowed'>
): Promise<PairingCertificateResult> {
  return createPairingCertificate({
    ...config,
    trustLevel: 'low',
    delegationAllowed: false
  });
}

/**
 * Create a context-restricted certificate.
 *
 * Use this to grant access only to specific contexts (e.g., a single chat).
 */
export async function createContextRestrictedCertificate(
  config: PairingCertificateConfig & { contexts: string[] }
): Promise<PairingCertificateResult> {
  if (!config.contexts || config.contexts.length === 0) {
    throw new Error('Context-restricted certificate requires at least one context');
  }
  return createPairingCertificate(config);
}

/**
 * Update a contact's certificate to grant or revoke WhatsApp access.
 *
 * This creates a new version of the certificate with updated contexts.
 *
 * @param config Configuration with contact info and whether to grant WhatsApp
 * @returns New certificate result
 */
export async function updateWhatsAppAccess(
  config: Omit<PairingCertificateConfig, 'contexts' | 'isOwnDevice'> & {
    /** Current contexts from existing certificate */
    currentContexts: string[];
    /** Whether to grant (true) or revoke (false) WhatsApp access */
    grantWhatsApp: boolean;
  }
): Promise<PairingCertificateResult> {
  const { currentContexts, grantWhatsApp, ...restConfig } = config;

  // Update contexts based on grant/revoke
  const newContexts = grantWhatsApp
    ? addWhatsAppAccess(currentContexts)
    : removeWhatsAppAccess(currentContexts);

  console.log(
    `[PairingCertificate] ${grantWhatsApp ? 'Granting' : 'Revoking'} WhatsApp access for ${config.remotePersonId.substring(0, 8)}... ` +
    `(contexts: ${currentContexts.join(',')} -> ${newContexts.join(',')})`
  );

  return createPairingCertificate({
    ...restConfig,
    contexts: newContexts,
    isOwnDevice: false // This is always for contacts
  });
}

/**
 * Check if a certificate grants WhatsApp access.
 */
export { hasWhatsAppAccess };
