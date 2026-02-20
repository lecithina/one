/**
 * orchestration.core
 *
 * Generic orchestration plans: session lifecycle, pairing automation,
 * contact stub management, trust ceremony, and registry introspection.
 * Registered into PlanRegistry at app startup.
 */

export { registerOrchestrationPlans } from './registration/registerOrchestrationPlans.js';
export type { OrchestrationDeps, OrchestrationPlansResult, WorkflowPlanManager } from './registration/registerOrchestrationPlans.js';

// Plan factories — usable standalone or via registerOrchestrationPlans
export { createContactStubPlan } from './plans/ContactStubPlan.js';
export type { ContactStubPlanDeps, ContactStub } from './plans/ContactStubPlan.js';

export { createTrustCeremonyPlan } from './plans/TrustCeremonyPlan.js';
export type { TrustCeremonyPlanDeps } from './plans/TrustCeremonyPlan.js';

export { createPairingPlan } from './plans/PairingPlan.js';
export type { PairingPlanDeps } from './plans/PairingPlan.js';

// WorkflowPlan recipe
export {WorkflowPlanRecipe} from './recipes/WorkflowPlanRecipe.js';
export type {WorkflowPlan} from './recipes/WorkflowPlanRecipe.js';
export {default as WorkflowPlanRecipes} from './recipes/WorkflowPlanRecipe.js';

// WorkflowPlan evaluator
export {evaluatePlanCode} from './engine/evaluatePlanCode.js';

// WorkflowPlan lifecycle manager
export {createWorkflowPlanManager} from './engine/WorkflowPlanManager.js';
export type {WorkflowPlanManagerDeps, CreatePlanParams} from './engine/WorkflowPlanManager.js';
