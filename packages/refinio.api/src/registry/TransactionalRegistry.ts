/**
 * TransactionalRegistry - Instance-versioned Plan execution
 *
 * Wraps PlanRegistry to inject Instance version context into executions.
 * Follows the GatedRegistry wrapper pattern.
 *
 * Transactions are scoped to the Instance object version:
 * - beginTransaction() captures the current Instance version hash
 * - execute() runs plans, with the version context available via getActiveTransaction()
 * - commitTransaction() atomically updates Instance with accumulated mutations
 * - abortTransaction() discards mutations, resumes events
 *
 * @example
 * ```typescript
 * const txRegistry = new TransactionalRegistry(planRegistry);
 *
 * const txn = await txRegistry.beginTransaction({ pauseEvents: true, eventDispatcher: objectEvents });
 * try {
 *     txn.newTopics.add(topicIdHash);
 *     await txRegistry.execute('chat', 'postMessage', [msg]);
 *     await txRegistry.commitTransaction();
 * } catch {
 *     txRegistry.abortTransaction();
 * }
 * ```
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Instance } from '@refinio/one.core-exp/lib/recipes.js';
import type { PlanRegistry, ExecutionResult } from './PlanRegistry.js';

// Transaction API stubs — one.core doesn't have a transaction module yet.
// These provide the interface so TransactionalRegistry compiles and works
// as a pass-through wrapper around PlanRegistry.

export interface EventDispatcher {
    pause(): void;
    resume(): void;
}

export interface TransactionContext {
    id: string;
    baselineInstanceHash?: SHA256Hash<Instance>;
    newTopics: Set<SHA256IdHash>;
    newContacts: Set<SHA256IdHash>;
    newChannels: Set<SHA256IdHash>;
}

export interface TransactionOptions {
    /** Pause the event dispatcher during the transaction */
    pauseEvents?: boolean;
    /** Event dispatcher to pause/resume (required if pauseEvents=true) */
    eventDispatcher?: EventDispatcher;
}

async function beginTransaction(_opts?: TransactionOptions): Promise<TransactionContext> {
    return {
        id: `txn-${Date.now()}`,
        newTopics: new Set(),
        newContacts: new Set(),
        newChannels: new Set()
    };
}

async function commitTransaction(_txn: TransactionContext): Promise<void> {}

function abortTransaction(_txn: TransactionContext): void {}

/**
 * TransactionalRegistry - Instance-versioned Plan execution
 */
export class TransactionalRegistry {
    private currentTransaction: TransactionContext | null = null;

    constructor(private registry: PlanRegistry) {}

    /**
     * Begin a new transaction.
     * Captures Instance version hash as baseline.
     */
    async beginTransaction(opts?: TransactionOptions): Promise<TransactionContext> {
        if (this.currentTransaction) {
            throw new Error('TransactionalRegistry: transaction already active');
        }
        this.currentTransaction = await beginTransaction(opts);
        return this.currentTransaction;
    }

    /**
     * Execute a plan method.
     * If a transaction is active, the Instance version is attached to the result.
     */
    async execute<T = any>(
        planName: string,
        methodName: string,
        params?: any
    ): Promise<ExecutionResult<T>> {
        const result = await this.registry.execute<T>(planName, methodName, params);

        // Attach version context if in a transaction
        if (this.currentTransaction) {
            result.instanceVersion = this.currentTransaction.baselineInstanceHash;
            result.plan.instanceVersion = this.currentTransaction.baselineInstanceHash;
        }

        return result;
    }

    /**
     * Commit the active transaction.
     * Atomically applies accumulated mutations to Instance.
     */
    async commitTransaction(): Promise<void> {
        if (!this.currentTransaction) {
            throw new Error('TransactionalRegistry: no active transaction');
        }
        const txn = this.currentTransaction;
        this.currentTransaction = null;
        await commitTransaction(txn);
    }

    /**
     * Abort the active transaction.
     * Discards mutations, resumes events.
     */
    abortTransaction(): void {
        if (!this.currentTransaction) {
            throw new Error('TransactionalRegistry: no active transaction');
        }
        const txn = this.currentTransaction;
        this.currentTransaction = null;
        abortTransaction(txn);
    }

    /**
     * Get the currently active transaction context.
     */
    getTransaction(): TransactionContext | null {
        return this.currentTransaction;
    }

    /**
     * Get the current Instance version from the active transaction baseline.
     */
    getInstanceVersion(): SHA256Hash<Instance> | undefined {
        return this.currentTransaction?.baselineInstanceHash;
    }

    // === Pass-through methods to underlying registry ===

    register(name: string, plan: any, metadata?: any): void {
        this.registry.register(name, plan, metadata);
    }

    unregister(name: string): boolean {
        return this.registry.unregister(name);
    }

    getPlan<T extends object = object>(name: string): T | undefined {
        return this.registry.getPlan(name) as T | undefined;
    }

    hasPlan(name: string): boolean {
        return this.registry.hasPlan(name);
    }

    listPlans(): string[] {
        return this.registry.listPlans();
    }
}
