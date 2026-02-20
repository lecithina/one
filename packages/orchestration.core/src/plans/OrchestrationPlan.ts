/**
 * Orchestration Plan — Registry introspection
 *
 * Provides status, listPlans, and describe methods for inspecting
 * the PlanRegistry at runtime. Works pre- and post-login.
 */

import type { PlanRegistry } from '@refinio/api/registry';

export interface OrchestrationPlanDeps {
  getRegistry: () => PlanRegistry;
}

export function createOrchestrationPlan(deps: OrchestrationPlanDeps) {
  return {
    async status() {
      const registry = deps.getRegistry();
      const plans = registry.listPlans();
      return {
        ready: true,
        planCount: plans.length,
        plans,
      };
    },

    async listPlans() {
      const registry = deps.getRegistry();
      return registry.getAllMetadata();
    },

    async describe(params: { plan: string }) {
      const registry = deps.getRegistry();
      const metadata = registry.getMetadata(params.plan);
      if (!metadata) {
        throw new Error(`Plan '${params.plan}' not found`);
      }
      return metadata;
    },
  };
}
