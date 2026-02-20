import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import type {Person} from '@refinio/one.core-exp/lib/recipes.js';
import type {PlanRegistry} from '@refinio/api/registry';
import type {WorkflowPlan} from '../recipes/WorkflowPlanRecipe.js';
import {evaluatePlanCode} from './evaluatePlanCode.js';

export interface WorkflowPlanManagerDeps {
    /** Get the current AI/user identity's Person idHash. */
    getOwnerIdHash: () => SHA256IdHash<Person>;

    /** Get the PlanRegistry to register evaluated plans into. */
    getRegistry: () => PlanRegistry;

    /** Persist a WorkflowPlan to ONE.core storage. */
    storePlan: (plan: WorkflowPlan) => Promise<{hash: SHA256Hash<WorkflowPlan>; idHash: SHA256IdHash<WorkflowPlan>}>;

    /** Load all WorkflowPlan objects owned by a given Person. */
    loadPlansByOwner: (owner: SHA256IdHash<Person>) => Promise<WorkflowPlan[]>;

    /** Check if the AI plan creation feature is enabled in settings. */
    isFeatureEnabled: () => Promise<boolean>;
}

export interface CreatePlanParams {
    name: string;
    code: string;
    description: string;
    version: string;
}

export function createWorkflowPlanManager(deps: WorkflowPlanManagerDeps) {
    return {
        /**
         * Create a new workflow plan: validate code, store in ONE.core, register.
         */
        async createPlan(params: CreatePlanParams) {
            const enabled = await deps.isFeatureEnabled();
            if (!enabled) {
                throw new Error('AI plan creation is disabled in settings');
            }

            const registry = deps.getRegistry();

            // Validate: evaluate code to catch syntax errors and verify shape
            const planInstance = await evaluatePlanCode(params.code, registry);

            // Build the ONE.core object
            const workflowPlan: WorkflowPlan = {
                $type$: 'WorkflowPlan',
                name: params.name,
                owner: deps.getOwnerIdHash(),
                code: params.code,
                description: params.description,
                version: params.version,
                updatedAt: Date.now()
            };

            // Persist to ONE.core
            await deps.storePlan(workflowPlan);

            // Register in PlanRegistry (immediately available via MCP)
            registry.register(params.name, planInstance as any, {
                description: params.description,
                version: params.version
            });

            console.log(`[WorkflowPlanManager] Created and registered: ${params.name}`);

            return {
                name: params.name,
                description: params.description,
                version: params.version,
                methods: Object.keys(planInstance).filter(
                    k => typeof planInstance[k] === 'function'
                )
            };
        },

        /**
         * Update an existing workflow plan: re-evaluate, re-store, re-register.
         */
        async updatePlan(params: CreatePlanParams) {
            const enabled = await deps.isFeatureEnabled();
            if (!enabled) {
                throw new Error('AI plan creation is disabled in settings');
            }

            const registry = deps.getRegistry();

            // Validate new code
            const planInstance = await evaluatePlanCode(params.code, registry);

            const workflowPlan: WorkflowPlan = {
                $type$: 'WorkflowPlan',
                name: params.name,
                owner: deps.getOwnerIdHash(),
                code: params.code,
                description: params.description,
                version: params.version,
                updatedAt: Date.now()
            };

            await deps.storePlan(workflowPlan);

            // Re-register (PlanRegistry.register is idempotent)
            registry.register(params.name, planInstance as any, {
                description: params.description,
                version: params.version
            });

            console.log(`[WorkflowPlanManager] Updated: ${params.name}`);

            return {
                name: params.name,
                description: params.description,
                version: params.version,
                methods: Object.keys(planInstance).filter(
                    k => typeof planInstance[k] === 'function'
                )
            };
        },

        /**
         * Remove a workflow plan from the registry.
         * The ONE.core object remains (immutable history), but the plan is no longer active.
         */
        async removePlan(params: {name: string}) {
            const registry = deps.getRegistry();
            if (registry.hasPlan(params.name)) {
                registry.unregister(params.name);
                console.log(`[WorkflowPlanManager] Removed: ${params.name}`);
            }
            return {removed: params.name};
        },

        /**
         * List all workflow plans owned by the current identity.
         */
        async listMyPlans() {
            const owner = deps.getOwnerIdHash();
            const plans = await deps.loadPlansByOwner(owner);
            return plans.map(p => ({
                name: p.name,
                description: p.description,
                version: p.version,
                updatedAt: p.updatedAt
            }));
        },

        /**
         * Load all persisted workflow plans from ONE.core and register them.
         * Called at startup to restore previously created plans.
         */
        async loadAndRegisterAll(): Promise<number> {
            const owner = deps.getOwnerIdHash();
            const plans = await deps.loadPlansByOwner(owner);
            const registry = deps.getRegistry();
            let registered = 0;

            for (const plan of plans) {
                try {
                    const planInstance = await evaluatePlanCode(plan.code, registry);
                    registry.register(plan.name, planInstance as any, {
                        description: plan.description,
                        version: plan.version
                    });
                    registered++;
                    console.log(`[WorkflowPlanManager] Loaded: ${plan.name}`);
                } catch (err) {
                    console.error(
                        `[WorkflowPlanManager] Failed to load plan '${plan.name}':`,
                        err
                    );
                }
            }

            console.log(
                `[WorkflowPlanManager] Loaded ${registered}/${plans.length} plans`
            );
            return registered;
        }
    };
}
