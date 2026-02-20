/**
 * Central recipe registry for chat.media
 * All ONE.core recipes that need to be registered
 */

import { StreamRecipe } from './StreamRecipe.js';
import { MediaChunkRecipe } from './MediaChunkRecipe.js';

/**
 * All recipes that need to be registered with ONE.core
 * Pass this array to registerRecipes() during initialization
 */
export const CHAT_MEDIA_RECIPES = [
    StreamRecipe,
    MediaChunkRecipe
];

// Re-export individual recipes
export { StreamRecipe, MediaChunkRecipe };

// Re-export types
export type { Stream, StreamStatus } from './StreamRecipe.js';
export type { MediaChunk } from './MediaChunkRecipe.js';
