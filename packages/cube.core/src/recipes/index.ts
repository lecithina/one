/**
 * Core Cube Recipes
 *
 * Export all cube.core recipes for registration with ONE.core
 */

import {CubeObjectRecipe} from './CubeObjectRecipe.js';
import {DimensionRecipe} from './DimensionRecipe.js';
import {DimensionValueRecipe} from './DimensionValueRecipe.js';
import {QueryResultRecipe} from './QueryResultRecipe.js';
import {DimensionStateRecipe} from './DimensionStateRecipe.js';
import {DimensionStateReferenceRecipe} from './DimensionStateReferenceRecipe.js';
import {TrieNodeRecipe} from './TrieNodeRecipe.js';

// Re-export individual recipes
export {
    CubeObjectRecipe,
    DimensionRecipe,
    DimensionValueRecipe,
    QueryResultRecipe,
    DimensionStateRecipe,
    DimensionStateReferenceRecipe,
    TrieNodeRecipe
};

/**
 * All cube.core recipes - spread this into MultiUser recipes array
 */
export const CubeCoreRecipes = [
    CubeObjectRecipe,
    DimensionRecipe,
    DimensionValueRecipe,
    QueryResultRecipe,
    DimensionStateRecipe,
    DimensionStateReferenceRecipe,
    TrieNodeRecipe
];
