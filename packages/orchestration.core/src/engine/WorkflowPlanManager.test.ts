import {describe, it, expect, vi, beforeEach} from 'vitest';
import {createWorkflowPlanManager} from './WorkflowPlanManager.js';
import type {WorkflowPlanManagerDeps} from './WorkflowPlanManager.js';

function createMockDeps() {
    const storedPlans = new Map<string, any>();
    const registeredPlans = new Map<string, any>();

    const mockRegistry = {
        register: vi.fn((name: string, plan: any, meta: any) => {
            registeredPlans.set(name, {plan, meta});
        }),
        unregister: vi.fn((name: string) => {
            registeredPlans.delete(name);
        }),
        hasPlan: vi.fn((name: string) => registeredPlans.has(name)),
        call: vi.fn(async () => ({success: true, data: {}})),
    };

    const deps: WorkflowPlanManagerDeps & {
        _storedPlans: Map<string, any>;
        _registeredPlans: Map<string, any>;
        _registry: typeof mockRegistry;
    } = {
        getOwnerIdHash: () => 'mock-owner-id-hash' as any,
        getRegistry: () => mockRegistry as any,
        storePlan: vi.fn(async (plan: any) => {
            storedPlans.set(plan.name, plan);
            return {hash: 'mock-hash' as any, idHash: 'mock-id-hash' as any};
        }),
        loadPlansByOwner: vi.fn(async () => Array.from(storedPlans.values())),
        isFeatureEnabled: vi.fn(async () => true),
        _storedPlans: storedPlans,
        _registeredPlans: registeredPlans,
        _registry: mockRegistry,
    };

    return deps;
}

describe('WorkflowPlanManager', () => {
    let deps: ReturnType<typeof createMockDeps>;

    beforeEach(() => {
        deps = createMockDeps();
    });

    it('should create and register a new plan', async () => {
        const manager = createWorkflowPlanManager(deps);
        const code = `return { async hello() { return 'hi'; } };`;

        const result = await manager.createPlan({
            name: 'test.hello',
            code,
            description: 'Says hello',
            version: '1.0.0'
        });

        expect(result.name).toBe('test.hello');
        expect(deps.storePlan).toHaveBeenCalled();
        expect(deps._registry.register).toHaveBeenCalledWith(
            'test.hello',
            expect.any(Object),
            expect.objectContaining({description: 'Says hello'})
        );
    });

    it('should reject creation when feature is disabled', async () => {
        deps.isFeatureEnabled = vi.fn(async () => false);
        const manager = createWorkflowPlanManager(deps);

        await expect(
            manager.createPlan({
                name: 'test.blocked',
                code: `return { async noop() {} };`,
                description: 'Should not work',
                version: '1.0.0'
            })
        ).rejects.toThrow('AI plan creation is disabled');
    });

    it('should list plans owned by current identity', async () => {
        deps._storedPlans.set('test.a', {
            $type$: 'WorkflowPlan',
            name: 'test.a',
            owner: 'mock-owner-id-hash',
            code: `return { async a() {} };`,
            description: 'Plan A',
            version: '1.0.0',
            updatedAt: Date.now()
        });

        const manager = createWorkflowPlanManager(deps);
        const plans = await manager.listMyPlans();

        expect(plans).toHaveLength(1);
        expect(plans[0].name).toBe('test.a');
    });

    it('should load and register all persisted plans', async () => {
        deps._storedPlans.set('test.persisted', {
            $type$: 'WorkflowPlan',
            name: 'test.persisted',
            owner: 'mock-owner-id-hash',
            code: `return { async work() { return 'done'; } };`,
            description: 'Persisted plan',
            version: '1.0.0',
            updatedAt: Date.now()
        });

        const manager = createWorkflowPlanManager(deps);
        const loaded = await manager.loadAndRegisterAll();

        expect(loaded).toBe(1);
        expect(deps._registry.register).toHaveBeenCalledWith(
            'test.persisted',
            expect.any(Object),
            expect.objectContaining({description: 'Persisted plan'})
        );
    });

    it('should update an existing plan', async () => {
        const manager = createWorkflowPlanManager(deps);

        // Create initial plan
        await manager.createPlan({
            name: 'test.update',
            code: `return { async greet() { return 'v1'; } };`,
            description: 'Original',
            version: '1.0.0'
        });

        // Update it
        const result = await manager.updatePlan({
            name: 'test.update',
            code: `return { async greet() { return 'v2'; } };`,
            description: 'Updated',
            version: '2.0.0'
        });

        expect(result.name).toBe('test.update');
        expect(result.version).toBe('2.0.0');
        // register called twice (create + update)
        expect(deps._registry.register).toHaveBeenCalledTimes(2);
    });

    it('should remove a plan from registry', async () => {
        // Pre-register so hasPlan returns true
        deps._registeredPlans.set('test.remove', {});

        const manager = createWorkflowPlanManager(deps);
        const result = await manager.removePlan({name: 'test.remove'});

        expect(result.removed).toBe('test.remove');
        expect(deps._registry.unregister).toHaveBeenCalledWith('test.remove');
    });

    it('should skip failed plans during loadAndRegisterAll', async () => {
        deps._storedPlans.set('test.good', {
            $type$: 'WorkflowPlan',
            name: 'test.good',
            owner: 'mock-owner-id-hash',
            code: `return { async work() { return 'ok'; } };`,
            description: 'Good plan',
            version: '1.0.0',
            updatedAt: Date.now()
        });
        deps._storedPlans.set('test.bad', {
            $type$: 'WorkflowPlan',
            name: 'test.bad',
            owner: 'mock-owner-id-hash',
            code: `return { broken syntax`,
            description: 'Bad plan',
            version: '1.0.0',
            updatedAt: Date.now()
        });

        const manager = createWorkflowPlanManager(deps);
        const loaded = await manager.loadAndRegisterAll();

        // Only the good plan should have been registered
        expect(loaded).toBe(1);
        expect(deps._registry.register).toHaveBeenCalledWith(
            'test.good',
            expect.any(Object),
            expect.objectContaining({description: 'Good plan'})
        );
    });
});
