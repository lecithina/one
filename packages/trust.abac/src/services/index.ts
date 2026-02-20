/**
 * Services exports for trust.abac
 */

export { ChainResolver } from './ChainResolver.js';
export type { ChainResolverConfig, CertificateLookup, CertificatesByIssuer, TrustChain } from './ChainResolver.js';

export { PolicyEvaluator } from './PolicyEvaluator.js';
export type { ResourceInfo } from './PolicyEvaluator.js';

export { FilterGate } from './FilterGate.js';
export type {
  OneObject,
  EffectiveAccessLookup,
  CertificateChangedCallback,
  GetObjectContext,
  FilterGateConfig
} from './FilterGate.js';

export { CertificateIndex } from './CertificateIndex.js';
export type {
  LoadAllCertificates,
  LoadAllAccessWithCert,
  LoadCertificate,
  CertificateIndexConfig,
  CachedCertificate,
  IndexChangeType,
  IndexChangeEvent,
  IndexChangeListener
} from './CertificateIndex.js';

export { RevocationService } from './RevocationService.js';
export type {
  RevocationServiceConfig,
  RevocationResult,
  AccessInfo
} from './RevocationService.js';
