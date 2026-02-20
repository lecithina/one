/**
 * ONE.knowledge Recipe Exports
 *
 * All recipes for the knowledge assembly system.
 * OneKnowledgeRecipes array is used for batch registration in lama.cube.
 *
 * NOTE: Demand/Supply/Memory recipes REMOVED - over-engineered noise.
 * The actual matching logic is in MarketplaceMatchingService using embeddings.
 */

import { ArtifactRecipe, ArtifactLocationRecipe, ArtifactRefRecipe } from './Artifact.js';
import { KeywordCleanRecipe } from './KeywordClean.js';
import { Subject } from './Subject.js';
import { Summary } from './Summary.js';
import { Assembly } from './Assembly.js';

// Export individual recipes
export { ArtifactRecipe, ArtifactLocationRecipe, ArtifactRefRecipe } from './Artifact.js';
export { KeywordCleanRecipe } from './KeywordClean.js';
export { Subject, type SubjectData } from './Subject.js';
export { Summary, type SummaryData } from './Summary.js';
export { Assembly, type AssemblyData, type AssemblyStep } from './Assembly.js';

// Re-export KeywordClean types
export { KeywordClean, KeywordType, KeywordMetadata } from '../types/keyword-clean.js';

/**
 * All ONE.knowledge recipes for batch registration.
 *
 * Usage in CoreInstanceInitializationPlan:
 * ```typescript
 * const { OneKnowledgeRecipes } = await import('@refinio/one.knowledge/recipes/index.js');
 * const allRecipes = [...RecipesStable, ...(OneKnowledgeRecipes || [])];
 * ```
 */
export const OneKnowledgeRecipes = [
    ArtifactLocationRecipe,
    ArtifactRefRecipe,
    ArtifactRecipe,
    KeywordCleanRecipe,
    // Note: Subject, Summary, Assembly are not proper ONE.core Recipe types yet
    // They use a different format. Only add properly-typed recipes here.
];
