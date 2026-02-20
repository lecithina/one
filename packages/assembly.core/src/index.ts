/**
 * assembly.core - Generic Demand/Supply/Assembly system for ONE.core
 *
 * Provides the foundation for matching systems:
 * - Demand: what is needed
 * - Supply: what is available
 * - Assembly: the outcome of matching demand with supply
 */

// Recipes
export {
    AssemblyRecipe,
    PlanRecipe,
    StoryRecipe,
    AssemblyCoreRecipes
} from './recipes/index.js';

// Re-export foundational matching primitives from cube.core
export type { Supply, Demand, TrustLevel, VerifiableCredential } from '@refinio/cube.core';

// Types
export type {
    Assembly,
    Plan,
    Story,
    DemandPattern,
    SupplyPattern,
    CreateAssemblyParams,
    CreatePlanParams,
    CreateStoryParams
} from './types/Assembly.js';

// Plans
export { AssemblyPlan } from './plans/AssemblyPlan.js';
export type { AssemblyPlanDependencies } from './plans/AssemblyPlan.js';
export { JournalPlan } from './plans/JournalPlan.js';
export type {
    JournalPlanDependencies,
    AssemblyQueryOptions,
    AssemblyWithStory
} from './plans/JournalPlan.js';

// Dimensions (cube.core integration)
export { AssemblyDimension } from './dimensions/index.js';
export type { AssemblyIndexValue, IndexedAssembly, AssemblyDimensionQuery } from './dimensions/index.js';

// Listeners
export { AssemblyListener } from './listeners/index.js';
export type { AssemblyListenerDependencies } from './listeners/index.js';
