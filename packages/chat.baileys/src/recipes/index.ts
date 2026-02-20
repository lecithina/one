/**
 * WhatsApp Baileys recipes index
 *
 * Export all recipes and types for ONE.core integration.
 */

export { WhatsAppSessionRecipe, type WhatsAppSession } from './WhatsAppSessionRecipe.js';
export { WhatsAppEndpointRecipe, type WhatsAppEndpoint } from './WhatsAppEndpointRecipe.js';
export { WhatsAppTopicMappingRecipe, type WhatsAppTopicMapping } from './WhatsAppTopicMappingRecipe.js';
export { WhatsAppStatusRecipe, type WhatsAppStatus } from './WhatsAppStatusRecipe.js';
export { WhatsAppChatPreferenceRecipe, type WhatsAppChatPreference } from './WhatsAppChatPreferenceRecipe.js';

import { WhatsAppSessionRecipe } from './WhatsAppSessionRecipe.js';
import { WhatsAppEndpointRecipe } from './WhatsAppEndpointRecipe.js';
import { WhatsAppTopicMappingRecipe } from './WhatsAppTopicMappingRecipe.js';
import { WhatsAppStatusRecipe } from './WhatsAppStatusRecipe.js';
import { WhatsAppChatPreferenceRecipe } from './WhatsAppChatPreferenceRecipe.js';
import type { Recipe } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * All WhatsApp Baileys recipes for registration with ONE.core
 */
export const WhatsAppRecipes: Recipe[] = [
    WhatsAppSessionRecipe,
    WhatsAppEndpointRecipe,
    WhatsAppTopicMappingRecipe,
    WhatsAppStatusRecipe,
    WhatsAppChatPreferenceRecipe
];
