/**
 * Plan Route Adapter
 *
 * Browser-side hashchange listener for #/plan/:handler/:method URLs.
 * Uses parseHash/handleHash from @refinio/api (pure, DOM-free functions)
 * and adds the browser wiring (hashchange event, console logging,
 * window.__lastRouteResult for external access).
 *
 * Usage:
 *   const adapter = new PlanRouteAdapter(registry);
 *   adapter.start();   // listens for hashchange + checks current hash
 *   adapter.stop();    // removes listener
 */

import type { PlanRegistry } from '@refinio/api/registry';
import { parseHash, handleHash } from '@refinio/api/transports/HashTransport.js';
import type { HashRouteResult } from '@refinio/api/transports/HashTransport.js';

export class PlanRouteAdapter {
  private handler: (() => void) | null = null;

  constructor(private registry: PlanRegistry) {}

  start(): void {
    this.handler = () => void this.onHashChange();

    window.addEventListener('hashchange', this.handler);

    // Check current hash (URL may already contain a plan route on page load)
    void this.onHashChange();
  }

  stop(): void {
    if (this.handler) {
      window.removeEventListener('hashchange', this.handler);
      this.handler = null;
    }
  }

  private async onHashChange(): Promise<void> {
    const hash = window.location.hash;
    const route = parseHash(hash);
    if (!route) return;

    console.log(`[PlanRoute] Executing: ${route.planName}/${route.methodName}`, route.params);

    const result: HashRouteResult = await handleHash(route, this.registry);

    // Store for javascript_tool access (Claude in Chrome, automation scripts)
    (window as any).__lastRouteResult = result;

    if (result.success) {
      console.log(`[PlanRoute] OK ${route.planName}/${route.methodName}`, result.data);
    } else {
      console.error(`[PlanRoute] FAIL ${route.planName}/${route.methodName}:`, result.error);
    }

    // Clear hash to prevent re-execution on back navigation
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}
