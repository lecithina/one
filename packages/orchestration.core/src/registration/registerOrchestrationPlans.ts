/**
 * Orchestration Plan Registration
 *
 * Single function to register all orchestration plans into a PlanRegistry.
 * Called at app startup with injected dependencies.
 */

import type { PlanRegistry } from '@refinio/api/registry';
import { createOrchestrationPlan, type OrchestrationPlanDeps } from '../plans/OrchestrationPlan.js';
import { createSessionPlan, type SessionPlanDeps } from '../plans/SessionPlan.js';
import { createPairingPlan, type PairingPlanDeps } from '../plans/PairingPlan.js';
import { createContactStubPlan, type ContactStubPlanDeps } from '../plans/ContactStubPlan.js';
import { createTrustCeremonyPlan, type TrustCeremonyPlanDeps } from '../plans/TrustCeremonyPlan.js';
import { createWorkflowPlanManager, type WorkflowPlanManagerDeps } from '../engine/WorkflowPlanManager.js';

export interface OrchestrationDeps {
  orchestration: OrchestrationPlanDeps;
  session?: SessionPlanDeps;
  pairing?: PairingPlanDeps;
  contactStubs?: ContactStubPlanDeps;
  trustCeremony?: TrustCeremonyPlanDeps;
  workflowPlans?: WorkflowPlanManagerDeps;
}

export type WorkflowPlanManager = ReturnType<typeof createWorkflowPlanManager>;

export interface OrchestrationPlansResult {
  /** The WorkflowPlanManager instance, if workflowPlans deps were provided. */
  workflowPlanManager?: WorkflowPlanManager;
}

/**
 * Register orchestration plans into a PlanRegistry.
 *
 * - `orchestration` (status, listPlans, describe) is always registered.
 * - `session` and `pairing` are optional — only registered when deps are provided.
 *   In the cube, session/pairing use IPC so they're not needed here.
 *   In the browser, they're registered pre-login for URL-based automation.
 * - `workflowPlans` enables AI plan creation — creates a WorkflowPlanManager,
 *   loads persisted plans, and returns the manager for orchestration.ai wiring.
 */
export function registerOrchestrationPlans(
  registry: PlanRegistry,
  deps: OrchestrationDeps
): OrchestrationPlansResult {
  // Always register introspection plan
  registry.register('orchestration', createOrchestrationPlan(deps.orchestration) as any, {
    description: 'Registry introspection — status, listPlans, describe',
    version: '1.0.0',
  });

  // Session plan (pre-login, browser only)
  if (deps.session) {
    registry.register('session', createSessionPlan(deps.session) as any, {
      description: 'Session lifecycle — registerAndSetup, loginAndInit',
      version: '1.0.0',
    });
  }

  // Pairing plan (post-login, browser only)
  if (deps.pairing) {
    registry.register('pairing', createPairingPlan(deps.pairing) as any, {
      description: 'Pairing automation — acceptInvite',
      version: '1.0.0',
    });
  }

  // Contact stubs plan (optional — provided by apps that use stub-based invitations)
  if (deps.contactStubs) {
    registry.register('contactStubs', createContactStubPlan(deps.contactStubs) as any, {
      description: 'Contact stub and invitation management',
      version: '1.0.0',
    });
  }

  // Trust ceremony plan (optional — root-of-trust key ceremony)
  if (deps.trustCeremony) {
    registry.register('trustCeremony', createTrustCeremonyPlan(deps.trustCeremony) as any, {
      description: 'Root-of-trust key ceremony — generateAdminKeys, completeAdminSetup',
      version: '1.0.0',
    });
  }

  // Workflow plan manager (AI plan creation — gated by settings)
  let workflowPlanManager: WorkflowPlanManager | undefined;
  if (deps.workflowPlans) {
    workflowPlanManager = createWorkflowPlanManager(deps.workflowPlans);

    // Load persisted plans from ONE.core (fire-and-forget, don't block startup)
    workflowPlanManager.loadAndRegisterAll().catch(err => {
      console.error('[OrchestrationPlans] Failed to load workflow plans:', err);
    });
  }

  console.log('[OrchestrationPlans] Registered:', [
    'orchestration',
    deps.session ? 'session' : null,
    deps.pairing ? 'pairing' : null,
    deps.contactStubs ? 'contactStubs' : null,
    deps.trustCeremony ? 'trustCeremony' : null,
    deps.workflowPlans ? 'workflowPlans' : null,
  ].filter(Boolean).join(', '));

  return { workflowPlanManager };
}
