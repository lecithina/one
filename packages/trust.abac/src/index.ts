/**
 * trust.abac - Attribute-Based Access Control for LAMA
 *
 * Provides ABAC (Attribute-Based Access Control) filtering for the sync layer.
 * Uses TrustLevel from trust.core as the single source of truth.
 * Replaces scattered createAccess() calls with certificate-based decisions.
 *
 * @example
 * ```typescript
 * import { FilterGate, ABACRecipes } from '@refinio/trust.abac';
 *
 * // Register recipes with ONE.core
 * registerRecipes(ABACRecipes);
 *
 * // Create filter gate
 * const gate = new FilterGate({
 *   getEffectiveAccess: (subject) => lookupEffectiveAccess(subject)
 * });
 *
 * // Use in sync layer
 * if (await gate.canExport(object, peer)) {
 *   await syncToPeer(object, peer);
 * }
 * ```
 */

// Recipes
export type { AccessCertificate } from './recipes/AccessCertificate.js';
export {
  AccessCertificateRecipe,
  isCertificateValid,
  getCertificateContexts,
  createRevocationCertificate
} from './recipes/AccessCertificate.js';

export type { AccessPolicy } from './recipes/AccessPolicy.js';
export {
  AccessPolicyRecipe,
  getPolicyRules,
  DEFAULT_POLICY_RULES
} from './recipes/AccessPolicy.js';

export type { EffectiveAccess } from './recipes/EffectiveAccess.js';
export {
  EffectiveAccessRecipe,
  getContexts,
  getBasedOn,
  hasAccess,
  createDeniedAccess
} from './recipes/EffectiveAccess.js';

export { FilterCoreRecipes } from './recipes/index.js';

// Services
export { ChainResolver } from './services/ChainResolver.js';
export type { ChainResolverConfig, CertificateLookup } from './services/ChainResolver.js';

export { PolicyEvaluator } from './services/PolicyEvaluator.js';
export type { ResourceInfo } from './services/PolicyEvaluator.js';

export { FilterGate } from './services/FilterGate.js';
export type {
  OneObject,
  EffectiveAccessLookup,
  CertificateChangedCallback,
  GetObjectContext,
  FilterGateConfig
} from './services/FilterGate.js';

export { CertificateIndex } from './services/CertificateIndex.js';
export type {
  LoadAllCertificates,
  LoadAllAccessWithCert,
  LoadCertificate,
  CertificateIndexConfig,
  CachedCertificate,
  IndexChangeType,
  IndexChangeEvent,
  IndexChangeListener
} from './services/CertificateIndex.js';

export { RevocationService } from './services/RevocationService.js';
export type {
  RevocationServiceConfig,
  RevocationResult,
  AccessInfo
} from './services/RevocationService.js';

// Models
export { FilterModel } from './models/FilterModel.js';
export type { FilterModelConfig } from './models/FilterModel.js';

// Plans
export type {
  FilterPlan,
  FilterPlanEvents,
  CertificateSummary,
  AccessSummary
} from './plans/FilterPlan.js';

// Types
export type {
  TrustLevel,
  AccessAttributes,
  PolicyRule,
  ResourceMatcher,
  AttributeMatcher,
  FilterDecision,
  AccessEvaluation,
  CertificateId
} from './types/filter-types.js';

export {
  TRUST_LEVEL_ORDER,
  makeCertificateId,
  trustLevelMeetsDemand,
  hasAnyAccess
} from './types/filter-types.js';

// Context Types
export {
  CONTEXT_PREFIX,
  CONTEXTS,
  DEFAULT_CONTEXTS,
  addWhatsAppAccess,
  removeWhatsAppAccess,
  buildWhatsAppContext,
  // Topic-specific access helpers
  buildChatContext,
  hasChatAccess,
  addChatAccess,
  removeChatAccess,
  getTopicContexts,
  extractTopicIds
} from './types/context-types.js';

// Adapters
export { ChumFilterAdapter } from './adapters/ChumFilterAdapter.js';
export type {
  ChumFilterFn,
  ObjectLoader,
  ChumFilterAdapterConfig
} from './adapters/ChumFilterAdapter.js';

// Helpers
export {
  createPairingCertificate,
  createLowTrustCertificate,
  createContextRestrictedCertificate,
  updateWhatsAppAccess,
  hasWhatsAppAccess,
  revokeUserTrust,
  createRevocationHelper,
  // Topic-specific access helpers
  grantTopicAccess,
  revokeTopicAccess,
  grantMultipleTopicAccess
} from './helpers/index.js';
export type {
  PairingCertificateConfig,
  PairingCertificateResult,
  RevokeUserConfig,
  TopicAccessConfig
} from './helpers/index.js';
