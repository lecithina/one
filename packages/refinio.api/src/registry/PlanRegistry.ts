/**
 * Plan Registry
 *
 * Aligns with ONE first principles where:
 * - Plan objects contain method and parameters
 * - Plans reference immutable functions
 * - Plans are evaluated and results stored in Story objects
 *
 * From ONE first principles:
 * "Transactions in ONE are defined in ONE objects called Plan.
 *  Plan objects reference immutable functions and their parameters.
 *  After a Plan object has been evaluated, the Plan object and
 *  the result are referenced in a Story object."
 *
 * This registry manages Plans (collections of executable methods)
 * that can be invoked through various transports.
 */

import type { SHA256Hash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Instance } from '@refinio/one.core-exp/lib/recipes.js';

export interface Plan {
  // Plans are classes with async methods
  // Methods must return promises - enforced at registration time
  [methodName: string]: any;
}

/**
 * Call result wrapper for transport layer (HTTP, MCP, QUIC)
 * Used by call() method for error-safe invocation
 */
export interface CallResult<T = any> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
}

export interface PlanMetadata {
  name: string;
  description?: string;
  version?: string;
  methods: MethodMetadata[];
}

export interface MethodMetadata {
  name: string;
  description?: string;
  params?: ParameterMetadata[];
  returns?: string;
}

export interface ParameterMetadata {
  name: string;
  type: string;
  required?: boolean;
  description?: string;
}

/**
 * Tool parameter definition (for LLM tool calling)
 */
export interface ToolParam {
  name: string;
  type: string;
  description: string;
  required?: boolean;
  examples?: unknown[];
}

/**
 * Tool definition for a plan method (for LLM tool calling)
 */
export interface ToolDefinition {
  name: string;
  description: string;
  params: ToolParam[];
  returns?: string;
  examples?: Array<Record<string, unknown>>;
}

/**
 * Plan info with optional tool definitions
 */
export interface PlanInfo {
  name: string;
  category: string;
  description?: string;
  methods: MethodMetadata[];
  instance: any;
  tools?: ToolDefinition[];
}

/**
 * Transaction Definition (ONE Plan object)
 *
 * Captures method + parameters before execution
 */
export interface PlanTransaction {
  plan: string; // Plan name (e.g., 'one.storage')
  method: string; // Method name (e.g., 'storeVersionedObject')
  params: any; // Method parameters
  /** Instance version hash at the time of execution (if within a transaction) */
  instanceVersion?: SHA256Hash<Instance>;
}

/**
 * Execution Result
 *
 * Captures Plan + Product after execution.
 * This is the transport/API layer representation - NOT a persisted ONE Story.
 * For persisted audit trail, use StoryFactory to create actual ONE Story objects.
 *
 * On error, execute() throws - no error property needed.
 */
export interface ExecutionResult<T = any> {
  plan: PlanTransaction; // The executed plan
  product: T; // The product of execution
  timestamp: number;
  executionTime?: number;
  /** Instance version hash at the time of execution (if within a transaction) */
  instanceVersion?: SHA256Hash<Instance>;
}

/**
 * Plan Registry
 *
 * Manages all Plans and provides unified invocation interface
 * following ONE's transaction pattern: Plan → Evaluate → Story
 */
export class PlanRegistry {
  private plans = new Map<string, Plan>();
  private metadata = new Map<string, PlanMetadata>();
  private planInfo = new Map<string, PlanInfo>();

  constructor() {
    this._registerIntrospection();
  }

  /**
   * Register a Plan (basic registration)
   *
   * Idempotent: if plan already exists, it will be replaced (supports re-login).
   *
   * @param name - Plan name (e.g., 'one.storage', 'one.leute')
   * @param plan - Plan instance with executable methods
   * @param metadata - Optional metadata for documentation/discovery
   */
  register(name: string, plan: any, metadata?: Partial<PlanMetadata>) {
    // Idempotent: replace existing plan (supports re-login)
    if (this.plans.has(name)) {
      this.unregister(name);
    }

    this.plans.set(name, plan);

    // Extract method names from plan
    const methods = this.extractMethods(plan);

    const planMetadata: PlanMetadata = {
      name,
      description: metadata?.description,
      version: metadata?.version,
      methods: methods.map(methodName => ({
        name: methodName,
        description: metadata?.methods?.find(m => m.name === methodName)?.description
      }))
    };

    this.metadata.set(name, planMetadata);

    // Also create PlanInfo for unified access
    this.planInfo.set(name, {
      name,
      category: 'general',
      description: metadata?.description,
      methods: planMetadata.methods,
      instance: plan
    });
  }

  /**
   * Register a Plan with category and tool definitions (for LLM tool calling)
   *
   * @param name - Plan name (e.g., "chat", "contacts", "ai")
   * @param category - Plan category (e.g., "messaging", "contacts", "llm")
   * @param instance - The plan instance
   * @param description - Optional description
   * @param tools - Optional tool definitions for LLM function calling
   */
  registerPlan(
    name: string,
    category: string,
    instance: any,
    description?: string,
    tools?: ToolDefinition[]
  ): void {
    // Idempotent: replace existing plan (supports re-login)
    if (this.plans.has(name)) {
      this.unregister(name);
    }

    this.plans.set(name, instance);

    // Extract method names from plan
    const methods = this.extractMethods(instance);

    const planMetadata: PlanMetadata = {
      name,
      description,
      methods: methods.map(methodName => ({
        name: methodName,
        description: `Call ${methodName} on the plan`
      }))
    };

    this.metadata.set(name, planMetadata);

    // Create PlanInfo with full details
    this.planInfo.set(name, {
      name,
      category,
      description,
      methods: planMetadata.methods,
      instance,
      tools
    });

    const toolsInfo = tools ? `, ${tools.length} tools` : '';
    console.log(`[PlanRegistry] Registered plan: ${name} (${methods.length} methods${toolsInfo})`);
  }

  /**
   * Unregister a Plan
   */
  unregister(name: string): boolean {
    this.metadata.delete(name);
    this.planInfo.delete(name);
    return this.plans.delete(name);
  }

  /**
   * Execute a Plan (ONE transaction pattern)
   *
   * 1. Create Plan object (method + params)
   * 2. Evaluate Plan
   * 3. Create Story object (Plan + Result)
   *
   * @returns Story object with Plan and Result
   */
  async execute<T = any>(
    planName: string,
    methodName: string,
    params?: any
  ): Promise<ExecutionResult<T>> {
    const startTime = Date.now();

    // Create Plan transaction
    const planTransaction: PlanTransaction = {
      plan: planName,
      method: methodName,
      params
    };

    const plan = this.plans.get(planName);
    if (!plan) {
      throw new Error(`Plan '${planName}' not found`);
    }

    const method = (plan as any)[methodName];
    if (typeof method !== 'function') {
      throw new Error(`Method '${methodName}' not found on plan '${planName}'`);
    }

    // Evaluate Plan - invoke method
    const result = Array.isArray(params)
      ? await method.apply(plan, params)
      : await method.call(plan, params);

    // Return ExecutionResult - Plan + Product
    return {
      plan: planTransaction,
      product: result,
      timestamp: Date.now(),
      executionTime: Date.now() - startTime
    };
  }

  /**
   * Get a Plan instance
   */
  getPlan<T extends Plan = Plan>(name: string): T | undefined {
    return this.plans.get(name) as T | undefined;
  }

  /**
   * Check if Plan exists
   */
  hasPlan(name: string): boolean {
    return this.plans.has(name);
  }

  /**
   * Get Plan metadata
   */
  getMetadata(name: string): PlanMetadata | undefined {
    return this.metadata.get(name);
  }

  /**
   * List all registered Plans
   */
  listPlans(): string[] {
    return Array.from(this.plans.keys());
  }

  /**
   * Get all Plan metadata
   */
  getAllMetadata(): PlanMetadata[] {
    return Array.from(this.metadata.values());
  }

  /**
   * Extract method names from Plan
   * (skips constructor and private methods starting with _)
   *
   * Checks both own properties (plain object plans) and prototype
   * methods (class instance plans).
   */
  private extractMethods(plan: Plan): string[] {
    const methods = new Set<string>();

    // Own properties (plain object literals)
    for (const name of Object.getOwnPropertyNames(plan)) {
      if (
        name !== 'constructor' &&
        !name.startsWith('_') &&
        typeof (plan as any)[name] === 'function'
      ) {
        methods.add(name);
      }
    }

    // Prototype methods (class instances)
    const proto = Object.getPrototypeOf(plan);
    if (proto && proto !== Object.prototype) {
      for (const name of Object.getOwnPropertyNames(proto)) {
        if (
          name !== 'constructor' &&
          !name.startsWith('_') &&
          typeof proto[name] === 'function'
        ) {
          methods.add(name);
        }
      }
    }

    return Array.from(methods);
  }

  /**
   * Extract full source code of all public methods from a Plan.
   * Same iteration as extractMethods() but returns method source via toString().
   */
  private _extractMethodSources(plan: Plan): Record<string, string> {
    const sources: Record<string, string> = {};

    // Own properties (plain object literals)
    for (const name of Object.getOwnPropertyNames(plan)) {
      if (
        name !== 'constructor' &&
        !name.startsWith('_') &&
        typeof (plan as any)[name] === 'function'
      ) {
        sources[name] = (plan as any)[name].toString();
      }
    }

    // Prototype methods (class instances)
    const proto = Object.getPrototypeOf(plan);
    if (proto && proto !== Object.prototype) {
      for (const name of Object.getOwnPropertyNames(proto)) {
        if (
          name !== 'constructor' &&
          !name.startsWith('_') &&
          typeof proto[name] === 'function'
        ) {
          sources[name] = proto[name].toString();
        }
      }
    }

    return sources;
  }

  /**
   * Self-register the introspection plan so AI/MCP can inspect any plan's source code.
   * Called from constructor — always available as the 'introspection' plan.
   */
  private _registerIntrospection(): void {
    const registry = this;

    const introspectionPlan = {
      getPlanSource({plan}: {plan: string}) {
        const instance = registry.getPlan(plan);
        if (!instance) {
          throw new Error(
            `Plan '${plan}' not found. Available: ${registry.listPlans().join(', ')}`
          );
        }
        const meta = registry.getMetadata(plan);
        return {
          plan,
          description: meta?.description,
          methods: registry._extractMethodSources(instance)
        };
      },

      getMethodSource({plan, method}: {plan: string; method: string}) {
        const instance = registry.getPlan(plan);
        if (!instance) {
          throw new Error(
            `Plan '${plan}' not found. Available: ${registry.listPlans().join(', ')}`
          );
        }
        const fn = (instance as any)[method];
        if (typeof fn !== 'function') {
          const available = registry.getPlanMethods(plan).map(m => m.name);
          throw new Error(
            `Method '${method}' not found on plan '${plan}'. Available: ${available.join(', ')}`
          );
        }
        return {
          plan,
          method,
          source: fn.toString()
        };
      }
    };

    this.registerPlan(
      'introspection',
      'system',
      introspectionPlan,
      'Inspect registered plans — retrieve full JavaScript source code of plan methods to understand their parameters, behavior, and return values. Use getPlanSource to see all methods on a plan, or getMethodSource for a single method.',
      [
        {
          name: 'getPlanSource',
          description:
            'Returns the full JavaScript source code of every public method on a registered plan. ' +
            'Use this to understand what parameters a plan method expects, what it does internally, ' +
            'and what it returns. Source is extracted at runtime from live code via Function.prototype.toString(). ' +
            'Call listPlans() first to discover available plan names.',
          params: [
            {
              name: 'plan',
              type: 'string',
              description: 'Plan name as returned by listPlans()',
              required: true
            }
          ]
        },
        {
          name: 'getMethodSource',
          description:
            'Returns the full JavaScript source code of a single method on a plan. ' +
            'Use this for targeted inspection when you already know which method you need. ' +
            'Source is the live runtime code extracted via Function.prototype.toString().',
          params: [
            {
              name: 'plan',
              type: 'string',
              description: 'Plan name',
              required: true
            },
            {
              name: 'method',
              type: 'string',
              description: 'Method name',
              required: true
            }
          ]
        }
      ]
    );
  }

  /**
   * Create a proxy for type-safe Plan invocation
   *
   * Usage:
   * const storage = registry.proxy<OneStoragePlan>('one.storage');
   * const result = await storage.storeVersionedObject(obj);
   */
  proxy<T extends Plan>(planName: string): T {
    const registry = this;

    return new Proxy({} as T, {
      get(_target, methodName: string) {
        return async (...args: any[]) => {
          const result = await registry.execute(planName, methodName, args);
          return result.product;
        };
      }
    });
  }

  /**
   * Get all registered plans with full info
   */
  getAllPlans(): PlanInfo[] {
    return Array.from(this.planInfo.values());
  }

  /**
   * Get plan info by name
   */
  getPlanInfo(name: string): PlanInfo | undefined {
    return this.planInfo.get(name);
  }

  /**
   * Get methods for a specific plan
   */
  getPlanMethods(planName: string): MethodMetadata[] {
    const meta = this.metadata.get(planName);
    return meta ? meta.methods : [];
  }

  /**
   * Call a method on a plan (alternative to execute, returns just the result)
   *
   * @param planName - Plan name (e.g., "chat")
   * @param methodName - Method name (e.g., "sendMessage")
   * @param params - Parameters to pass to the method
   */
  async callPlanMethod(
    planName: string,
    methodName: string,
    params: any = {}
  ): Promise<any> {
    const plan = this.plans.get(planName);

    if (!plan) {
      throw new Error(`Plan not found: ${planName}`);
    }

    const method = (plan as any)[methodName];

    if (!method || typeof method !== 'function') {
      throw new Error(`Method not found: ${planName}.${methodName}`);
    }

    // Call the method with params
    return await method.call(plan, params);
  }

  /**
   * Clear all registered plans
   */
  clear(): void {
    this.plans.clear();
    this.metadata.clear();
    this.planInfo.clear();
  }

  // ==========================================
  // Transport Layer Support
  // (used by transports: MCP, REST, QUIC, IPC)
  // ==========================================

  /**
   * Call a plan method with error-safe CallResult wrapper.
   * Used by transport layer (MCP, REST, QUIC) for consistent error handling.
   *
   * @param planName - Plan name
   * @param methodName - Method name
   * @param params - Method parameters (single object or array of args)
   * @returns Result wrapped in CallResult
   */
  async call<T = any>(
    planName: string,
    methodName: string,
    params?: any
  ): Promise<CallResult<T>> {
    try {
      const plan = this.plans.get(planName);

      if (!plan) {
        return {
          success: false,
          error: {
            code: 'PLAN_NOT_FOUND',
            message: `Plan '${planName}' not found`
          }
        };
      }

      const method = (plan as any)[methodName];

      if (typeof method !== 'function') {
        return {
          success: false,
          error: {
            code: 'METHOD_NOT_FOUND',
            message: `Method '${methodName}' not found on plan '${planName}'`
          }
        };
      }

      // Invoke method - params can be single object or array
      const result = Array.isArray(params)
        ? await method.apply(plan, params)
        : await method.call(plan, params);

      // If handler already returned wrapped response, pass through
      if (result && typeof result === 'object' && 'success' in result) {
        return result as CallResult<T>;
      }

      return {
        success: true,
        data: result
      };
    } catch (error) {
      return {
        success: false,
        error: {
          code: 'EXECUTION_ERROR',
          message: error instanceof Error ? error.message : String(error),
          details: error
        }
      };
    }
  }

  // ==========================================
  // LLM Tool Format Methods
  // ==========================================

  /**
   * Get all registered tools across all plans
   * Returns tools in format suitable for LLM prompt generation
   */
  getAllTools(): Array<{ planName: string; tool: ToolDefinition }> {
    const allTools: Array<{ planName: string; tool: ToolDefinition }> = [];

    this.planInfo.forEach((info, planName) => {
      if (info.tools) {
        for (const tool of info.tools) {
          allTools.push({ planName, tool });
        }
      }
    });

    return allTools;
  }

  /**
   * Get tools in OpenAI-compatible format for native function calling
   * This format is also used by Ollama and other compatible APIs
   */
  getOpenAITools(): Array<{
    type: 'function';
    function: {
      name: string;
      description: string;
      parameters: {
        type: 'object';
        properties: Record<string, { type: string; description: string }>;
        required: string[];
      };
    };
  }> {
    const tools = this.getAllTools();
    if (tools.length === 0) return [];

    return tools.map(({ planName, tool }) => {
      // Build properties from params
      const properties: Record<string, { type: string; description: string }> = {};
      const required: string[] = [];

      for (const param of tool.params) {
        properties[param.name] = {
          type: this.mapTypeToJsonSchema(param.type),
          description: param.description
        };
        if (param.required) {
          required.push(param.name);
        }
      }

      // Use plan:planName:toolName format for tool name
      const fullToolName = `plan:${planName}:${tool.name}`;

      return {
        type: 'function' as const,
        function: {
          name: fullToolName,
          description: tool.description,
          parameters: {
            type: 'object' as const,
            properties,
            required
          }
        }
      };
    });
  }

  /**
   * Map TypeScript/custom types to JSON Schema types
   */
  private mapTypeToJsonSchema(type: string): string {
    const typeMap: Record<string, string> = {
      'string': 'string',
      'number': 'number',
      'integer': 'integer',
      'boolean': 'boolean',
      'array': 'array',
      'object': 'object'
    };
    return typeMap[type.toLowerCase()] || 'string';
  }

  /**
   * Generate tool descriptions for LLM prompts.
   * Includes ALL registered plans — plans with explicit ToolDefinition[] get
   * rich descriptions, others get auto-generated method listings.
   * Use introspection:getPlanSource to inspect full method signatures at runtime.
   */
  getToolDescriptionsForLLM(): string {
    if (this.plans.size === 0) return '';

    let description = '\n\n# Available Tools\n\n';
    description += 'You can use these tools by outputting a JSON block:\n';
    description += '```json\n{"tool":"plan:domain:method","parameters":{...}}\n```\n\n';
    description += 'Use `plan:introspection:getPlanSource` or `plan:introspection:getMethodSource` to inspect the full source code of any plan method and understand its parameters.\n\n';

    // Plans with explicit tool definitions — render rich descriptions
    const richPlans = new Set<string>();
    const explicitTools = this.getAllTools();
    if (explicitTools.length > 0) {
      const byPlan = new Map<string, ToolDefinition[]>();
      for (const { planName, tool } of explicitTools) {
        if (!byPlan.has(planName)) {
          byPlan.set(planName, []);
        }
        byPlan.get(planName)!.push(tool);
        richPlans.add(planName);
      }

      byPlan.forEach((planTools, planName) => {
        const info = this.planInfo.get(planName);
        description += `## ${planName}`;
        if (info?.description) description += ` — ${info.description}`;
        description += '\n\n';
        for (const tool of planTools) {
          description += `**plan:${planName}:${tool.name}**\n`;
          description += `${tool.description}\n`;
          if (tool.params.length > 0) {
            description += 'Parameters:\n';
            for (const param of tool.params) {
              const required = param.required ? ' (required)' : '';
              description += `- ${param.name}: ${param.type}${required} - ${param.description}\n`;
            }
          }
          if (tool.returns) {
            description += `Returns: ${tool.returns}\n`;
          }
          description += '\n';
        }
      });
    }

    // Plans without explicit tool definitions — auto-generate method listings
    this.planInfo.forEach((info, planName) => {
      if (richPlans.has(planName)) return; // Already rendered above

      const methods = info.methods.map(m => m.name);
      if (methods.length === 0) return;

      description += `## ${planName}`;
      if (info.description) description += ` — ${info.description}`;
      description += '\n';
      description += `Methods: ${methods.map(m => `\`plan:${planName}:${m}\``).join(', ')}\n\n`;
    });

    return description;
  }
}

/**
 * Create a new Plan registry
 */
export function createPlanRegistry(): PlanRegistry {
  return new PlanRegistry();
}

// ==========================================
// Global Singleton
// ==========================================

let globalPlanRegistry: PlanRegistry | null = null;

/**
 * Get the global PlanRegistry singleton
 * Creates it if it doesn't exist
 */
export function getGlobalPlanRegistry(): PlanRegistry {
  if (!globalPlanRegistry) {
    globalPlanRegistry = new PlanRegistry();
  }
  return globalPlanRegistry;
}

/**
 * Global PlanRegistry singleton instance
 * Use this for all plan registrations across the application
 */
export const planRegistry = getGlobalPlanRegistry();

/**
 * Reset the global PlanRegistry singleton
 * Called during app data clear to allow fresh login without process restart
 */
export function resetGlobalPlanRegistry(): void {
  if (globalPlanRegistry) {
    globalPlanRegistry.clear();
    console.log('[PlanRegistry] Global registry cleared');
  }
}
