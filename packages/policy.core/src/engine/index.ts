/**
 * Engine exports
 */

export {
  encodePolicyMatch,
  decodePolicyMatch,
  isPolicyMatch,
  matchesPattern,
  type ParsedPolicySupply,
  type PolicySupplyParams
} from './matching.js';

export {
  PolicyEngine,
  type PolicyEngineDependencies,
  type PolicyDemandData
} from './PolicyEngine.js';
