/**
 * Hash Transport Adapter
 *
 * Pure functions for URL-hash-based plan routing.
 * Browser counterpart to RestTransport: instead of POST /api/:plan/:method,
 * uses #/plan/:plan/:method?param1=value1&param2=value2
 *
 * Prefix #/plan/ avoids collision with existing invitation hashes (#{"token":"..."}).
 *
 * These are DOM-free pure functions. The browser-side hashchange listener
 * lives in the consuming app (e.g. flexibel.browser).
 *
 * Usage:
 *   const route = parseHash('#/plan/orchestration/status?verbose=true');
 *   if (route) {
 *     const result = await handleHash(route, registry);
 *   }
 */

import type { PlanRegistry, CallResult } from '../registry/PlanRegistry.js';

// ── Types ────────────────────────────────────────────────────────────────

/**
 * Parsed plan route from a URL hash
 */
export interface HashRoute {
  planName: string;
  methodName: string;
  params: Record<string, string>;
}

/**
 * Result of executing a hash route
 */
export interface HashRouteResult {
  success: boolean;
  route: HashRoute;
  data?: any;
  error?: string;
  executionTime?: number;
}

// ── Pure functions (no DOM) ──────────────────────────────────────────────

const PLAN_PREFIX = '#/plan/';

/**
 * Parse a URL hash into a HashRoute.
 * Returns null if the hash is not a plan route (wrong prefix, missing parts).
 *
 *   parseHash('#/plan/orchestration/status')
 *   → { planName: 'orchestration', methodName: 'status', params: {} }
 *
 *   parseHash('#/plan/session/registerAndSetup?email=sc@test.de&secret=test')
 *   → { planName: 'session', methodName: 'registerAndSetup',
 *       params: { email: 'sc@test.de', secret: 'test' } }
 */
export function parseHash(hash: string): HashRoute | null {
  if (!hash.startsWith(PLAN_PREFIX)) return null;

  const rest = hash.slice(PLAN_PREFIX.length);
  const [pathPart, queryPart] = rest.split('?', 2);
  const segments = pathPart.split('/');

  if (segments.length < 2 || !segments[0] || !segments[1]) return null;

  const params: Record<string, string> = {};
  if (queryPart) {
    for (const pair of queryPart.split('&')) {
      const eqIdx = pair.indexOf('=');
      if (eqIdx === -1) {
        params[decodeURIComponent(pair)] = '';
      } else {
        params[decodeURIComponent(pair.slice(0, eqIdx))] = decodeURIComponent(pair.slice(eqIdx + 1));
      }
    }
  }

  return {
    planName: decodeURIComponent(segments[0]),
    methodName: decodeURIComponent(segments[1]),
    params,
  };
}

/**
 * Execute a parsed HashRoute against a PlanRegistry.
 * Returns a HashRouteResult with the outcome.
 */
export async function handleHash(
  route: HashRoute,
  registry: PlanRegistry
): Promise<HashRouteResult> {
  const start = Date.now();

  const result: CallResult = await registry.call(
    route.planName,
    route.methodName,
    Object.keys(route.params).length > 0 ? route.params : undefined
  );

  return {
    success: result.success,
    route,
    data: result.data,
    error: result.error?.message,
    executionTime: Date.now() - start,
  };
}
