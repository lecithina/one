/**
 * Policy match string encoding/decoding
 *
 * Format: policy:<priority>:<action>:<callerTypes>:<entryPoints>:<plans>:<methods>
 *
 * Examples:
 * - policy:900:allow:user:ipc:*:*
 * - policy:800:allow-with-audit:llm:mcp-local:*:*
 * - policy:500:allow-with-audit:*:*:*:delete*
 */

import type { PolicyAction, RateLimitConfig } from '../types/decision.js';
import type { CallerTypeHash, EntryPointHash } from '../types/registration.js';

/**
 * Parsed policy supply data
 */
export interface ParsedPolicySupply {
  id: string;
  priority: number;
  action: PolicyAction;
  callerTypes: CallerTypeHash[] | null;  // null = any
  entryPoints: EntryPointHash[] | null;  // null = any
  plans: string[] | null;                 // null = any
  methods: string[] | null;               // null = any
  rateLimit?: RateLimitConfig;
}

/**
 * Parameters for creating a policy supply match string
 */
export interface PolicySupplyParams {
  priority: number;
  action: PolicyAction;
  callerTypes?: CallerTypeHash[];
  entryPoints?: EntryPointHash[];
  plans?: string[];
  methods?: string[];
  rateLimit?: RateLimitConfig;
}

const POLICY_PREFIX = 'policy:';

/**
 * Encode policy parameters into a match string
 */
export function encodePolicyMatch(params: PolicySupplyParams): string {
  const callerTypes = params.callerTypes?.join(',') || '*';
  const entryPoints = params.entryPoints?.join(',') || '*';
  const plans = params.plans?.join(',') || '*';
  const methods = params.methods?.join(',') || '*';

  let match = `${POLICY_PREFIX}${params.priority}:${params.action}:${callerTypes}:${entryPoints}:${plans}:${methods}`;

  // Append rate limit config if present
  if (params.rateLimit) {
    const rl = params.rateLimit;
    match += `:rl:${rl.maxRequests}:${rl.windowMs}:${rl.keyBy}`;
  }

  return match;
}

/**
 * Check if a match string is a policy match
 */
export function isPolicyMatch(match: string): boolean {
  return match.startsWith(POLICY_PREFIX);
}

/**
 * Decode a policy match string into parsed supply data
 */
export function decodePolicyMatch(id: string, match: string): ParsedPolicySupply | null {
  if (!isPolicyMatch(match)) {
    return null;
  }

  const parts = match.slice(POLICY_PREFIX.length).split(':');
  if (parts.length < 6) {
    return null;
  }

  const [priorityStr, action, callerTypesStr, entryPointsStr, plansStr, methodsStr, ...rest] = parts;

  const priority = parseInt(priorityStr, 10);
  if (isNaN(priority)) {
    return null;
  }

  const validActions: PolicyAction[] = ['allow', 'deny', 'allow-with-audit', 'rate-limit'];
  if (!validActions.includes(action as PolicyAction)) {
    return null;
  }

  const parseList = <T extends string>(s: string): T[] | null => {
    if (s === '*') return null;
    return s.split(',') as T[];
  };

  const result: ParsedPolicySupply = {
    id,
    priority,
    action: action as PolicyAction,
    callerTypes: parseList<CallerTypeHash>(callerTypesStr),
    entryPoints: parseList<EntryPointHash>(entryPointsStr),
    plans: parseList(plansStr),
    methods: parseList(methodsStr)
  };

  // Parse rate limit if present
  if (rest.length >= 4 && rest[0] === 'rl') {
    result.rateLimit = {
      maxRequests: parseInt(rest[1], 10),
      windowMs: parseInt(rest[2], 10),
      keyBy: rest[3] as RateLimitConfig['keyBy']
    };
  }

  return result;
}

/**
 * Check if a value matches any of the patterns (wildcard support)
 */
export function matchesPattern(value: string, patterns: string[] | null): boolean {
  // null patterns = match any
  if (patterns === null) {
    return true;
  }

  for (const pattern of patterns) {
    if (pattern === '*') {
      return true;
    }
    if (pattern.endsWith('*')) {
      const prefix = pattern.slice(0, -1);
      if (value.startsWith(prefix)) {
        return true;
      }
    } else if (pattern.startsWith('*')) {
      const suffix = pattern.slice(1);
      if (value.endsWith(suffix)) {
        return true;
      }
    } else if (pattern === value) {
      return true;
    }
  }

  return false;
}
