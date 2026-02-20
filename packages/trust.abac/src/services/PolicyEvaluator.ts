/**
 * PolicyEvaluator - Evaluates access policies against attributes.
 *
 * Determines if a subject's trust level meets a resource's requirements.
 * Access is granted when supply (subject's trust level) >= demand (resource's requirement).
 */

import type { PolicyRule, ResourceMatcher, AttributeMatcher, AccessAttributes, TrustLevel } from '../types/filter-types.js';
import { TRUST_LEVEL_ORDER, trustLevelMeetsDemand } from '../types/filter-types.js';
import { DEFAULT_POLICY_RULES } from '../recipes/AccessPolicy.js';

/**
 * Resource being accessed.
 */
export interface ResourceInfo {
  /** ONE object type */
  type: string;

  /** Context (e.g., 'chat:abc123') */
  context?: string;

  /** Owner person ID */
  owner?: string;
}

/**
 * PolicyEvaluator - matches resources against policies.
 */
export class PolicyEvaluator {
  private customRules: PolicyRule[] = [];

  /**
   * Set custom rules (from AccessPolicy objects).
   */
  setCustomRules(rules: PolicyRule[]): void {
    this.customRules = rules;
  }

  /**
   * Get all applicable rules for a resource.
   * Custom rules take precedence over defaults.
   */
  getApplicableRules(resource: ResourceInfo): PolicyRule[] {
    const allRules = [...this.customRules, ...DEFAULT_POLICY_RULES];
    return allRules.filter(rule => this.matchesResource(rule.resource, resource));
  }

  /**
   * Check if attributes satisfy requirements for a resource.
   */
  evaluate(
    attributes: AccessAttributes,
    resource: ResourceInfo
  ): { allowed: boolean; reason: string } {
    const rules = this.getApplicableRules(resource);

    if (rules.length === 0) {
      // No rules = deny by default
      return { allowed: false, reason: `No policy rules for resource type: ${resource.type}` };
    }

    // Check each applicable rule - need to satisfy at least one
    for (const rule of rules) {
      const result = this.satisfiesRule(attributes, rule.required);
      if (result.satisfied) {
        return { allowed: true, reason: `Satisfied rule for ${resource.type}` };
      }
    }

    // Get the first rule's requirements for the error message
    const firstRule = rules[0];
    const result = this.satisfiesRule(attributes, firstRule.required);
    return { allowed: false, reason: result.reason };
  }

  /**
   * Check if a resource matches a matcher.
   */
  private matchesResource(matcher: ResourceMatcher, resource: ResourceInfo): boolean {
    // Type match
    if (matcher.type !== undefined && matcher.type !== resource.type) {
      return false;
    }

    // Context match (glob-style)
    if (matcher.context !== undefined && resource.context !== undefined) {
      if (!this.matchContext(matcher.context, resource.context)) {
        return false;
      }
    }

    // Owner match
    if (matcher.owner !== undefined) {
      if (matcher.owner === 'any') {
        // Matches any owner
      } else if (matcher.owner === 'self') {
        // TODO: Need self ID to check this
      } else if (matcher.owner !== resource.owner) {
        return false;
      }
    }

    return true;
  }

  /**
   * Check if a context matches a pattern.
   */
  private matchContext(pattern: string, context: string): boolean {
    if (pattern === '*') return true;
    if (pattern === context) return true;

    // Prefix match (e.g., 'chat:*' matches 'chat:abc123')
    if (pattern.endsWith(':*')) {
      const prefix = pattern.slice(0, -1);
      return context.startsWith(prefix);
    }

    return false;
  }

  /**
   * Check if attributes satisfy requirements.
   * Core check: trust level (supply) >= demand.
   */
  private satisfiesRule(
    attributes: AccessAttributes,
    required: AttributeMatcher
  ): { satisfied: boolean; reason: string } {
    // Trust level check (demand/supply)
    if (required.trustLevel !== undefined) {
      if (!trustLevelMeetsDemand(attributes.trustLevel, required.trustLevel)) {
        return {
          satisfied: false,
          reason: `Trust level ${attributes.trustLevel} < required ${required.trustLevel}`
        };
      }
    }

    // Context check (subject must have access to resource context)
    if (required.contexts !== undefined) {
      const hasAccess = required.contexts.some(reqCtx =>
        attributes.contexts.includes('*') ||
        attributes.contexts.includes(reqCtx) ||
        attributes.contexts.some(c => c.endsWith(':*') && reqCtx.startsWith(c.slice(0, -1)))
      );
      if (!hasAccess) {
        return {
          satisfied: false,
          reason: `No access to required contexts`
        };
      }
    }

    return { satisfied: true, reason: 'Requirements satisfied' };
  }
}
