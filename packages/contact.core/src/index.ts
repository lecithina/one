// Base contact management - Foundation for any contact system
export {ContactsPlan} from './plans/ContactsPlan.js'
export {SomeonePlan} from './plans/SomeonePlan.js'
export type {SomeonePlanDependencies, CreateOwnerSomeoneRequest, CreateOwnerSomeoneResponse} from './plans/SomeonePlan.js'
export * from './types/index.js'
export * from './recipes/index.js'

// Invitation utilities — shared between flexibel and edda
export { personIdFromEmail, buildInvitationUrl, parseInvitationParams } from './invitation/url-utils.js'
export { createTokenStore } from './invitation/token-store.js'
export type { PendingRoleAcceptance } from './invitation/token-store.js'
export { lookupRoleCertificate } from './invitation/cert-lookup.js'
export type { RoleCertInfo } from './invitation/cert-lookup.js'
export { createCertChainStore } from './invitation/cert-chain-store.js'
