/**
 * Recipe exports for trust.abac
 *
 * These recipes must be registered with ONE.core during initialization.
 */

import { AccessCertificateRecipe } from './AccessCertificate.js';
import { AccessPolicyRecipe } from './AccessPolicy.js';
import { EffectiveAccessRecipe } from './EffectiveAccess.js';

// Re-export types
export type { AccessCertificate } from './AccessCertificate.js';
export type { AccessPolicy } from './AccessPolicy.js';
export type { EffectiveAccess } from './EffectiveAccess.js';

// Re-export recipes and utilities
export {
  AccessCertificateRecipe,
  isCertificateValid,
  getCertificateContexts,
  createRevocationCertificate
} from './AccessCertificate.js';

export {
  AccessPolicyRecipe,
  getPolicyRules,
  DEFAULT_POLICY_RULES
} from './AccessPolicy.js';

export {
  EffectiveAccessRecipe,
  getContexts,
  getBasedOn,
  hasAccess,
  createDeniedAccess
} from './EffectiveAccess.js';

/**
 * All trust.abac recipes for registration.
 */
export const FilterCoreRecipes = [
  AccessCertificateRecipe,
  AccessPolicyRecipe,
  EffectiveAccessRecipe
];

// Reverse maps: Apps add these to MultiUser.reverseMapsForIdObjects if needed:
// - AccessCertificate: ['subject'] - lookup certs by subject
// - AccessPolicy: ['owner'] - lookup policies by owner
// - EffectiveAccess: ['subject'] - lookup access by subject
