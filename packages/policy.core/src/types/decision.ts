/**
 * PolicyDecision - result of policy evaluation
 */

/**
 * Actions a policy supply can specify
 */
export type PolicyAction = 'allow' | 'deny' | 'allow-with-audit' | 'rate-limit';

/**
 * Rate limit information
 */
export interface RateLimitInfo {
  limited: boolean;
  remaining: number;
  resetAt: number;
  retryAfter?: number;
}

/**
 * Rate limit configuration for a supply
 */
export interface RateLimitConfig {
  maxRequests: number;
  windowMs: number;
  keyBy: 'caller' | 'topic' | 'method' | 'plan';
}

/**
 * Result of policy evaluation
 */
export interface PolicyDecision {
  /** Whether the request is allowed */
  allowed: boolean;

  /** Reason for denial (if not allowed) */
  reason?: string;

  /** Whether to audit this request */
  audit?: boolean;

  /** Rate limit info (if rate limited) */
  rateLimit?: RateLimitInfo;

  /** IDs of supplies that matched */
  matchedRules: string[];
}
