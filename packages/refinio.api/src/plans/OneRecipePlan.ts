/**
 * ONE Recipe Plan
 *
 * Platform-agnostic Plan for Recipe management.
 * Recipes are self-describing data structure definitions.
 */

import { registerRecipes } from '@refinio/one.core-exp/lib/instance.js';
import {
  getRecipe,
  hasRecipe,
  addRecipeToRuntime
} from '@refinio/one.core-exp/lib/object-recipes.js';
import type { Recipe } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * ONE Recipe Plan
 *
 * Recipe registration and lookup
 */
export class OneRecipePlan {
  /**
   * Register a recipe
   *
   * Adds recipe to runtime for immediate use and registers with instance for persistence.
   *
   * @param recipe - Recipe object with $type$: 'Recipe'
   */
  async register(recipe: Recipe) {
    if (!recipe.$type$ || recipe.$type$ !== 'Recipe') {
      throw new Error('Invalid recipe: must have $type$ = "Recipe"');
    }
    if (!recipe.name) {
      throw new Error('Invalid recipe: missing name');
    }

    addRecipeToRuntime(recipe);
    await registerRecipes([recipe]);

    return { name: recipe.name };
  }

  /**
   * Get a recipe by name
   *
   * @param name - Recipe name
   */
  get(name: string): Recipe {
    if (!hasRecipe(name)) {
      throw new Error(`Recipe '${name}' not found`);
    }
    return getRecipe(name as any);
  }

  /**
   * Check if a recipe exists
   *
   * @param name - Recipe name
   */
  has(name: string): boolean {
    return hasRecipe(name);
  }

  /**
   * Create an object template from a recipe
   *
   * Returns an object with $type$ set, ready for data population.
   *
   * @param name - Recipe name
   * @param data - Initial data to merge
   */
  createTemplate(name: string, data?: Record<string, any>) {
    if (!hasRecipe(name)) {
      throw new Error(`Recipe '${name}' not found`);
    }
    return {
      $type$: name,
      ...data
    };
  }
}
