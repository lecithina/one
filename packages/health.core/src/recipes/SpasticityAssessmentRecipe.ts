/**
 * SpasticityAssessment ONE.core Recipe
 *
 * Defines the SpasticityAssessment unversioned object type for channel-based
 * storage. Assessments are posted to patient channels with discriminator
 * 'spasticity' and synced via CHUM.
 */
import type { Recipe } from '@refinio/one.core/lib/recipes.js';

declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        SpasticityAssessment: SpasticityAssessmentObject;
    }
}

export interface SpasticityAssessmentObject {
    $type$: 'SpasticityAssessment';
    id: string;
    patientId: string;
    bodyPart: string;
    movementType: string;
    side: string;
    masGrade: string;
    mrcGrade: string;
    functionLoss: number;
    painLevel: number;
    assessedBy: string;
    assessorId: string;
    date: string;
    notes: string;
    createdAt: number;
}

export const SpasticityAssessmentRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'SpasticityAssessment',
    rule: [
        { itemprop: 'id', itemtype: { type: 'string' } },
        { itemprop: 'patientId', itemtype: { type: 'string' } },
        { itemprop: 'bodyPart', itemtype: { type: 'string' } },
        { itemprop: 'movementType', itemtype: { type: 'string' } },
        { itemprop: 'side', itemtype: { type: 'string' } },
        { itemprop: 'masGrade', itemtype: { type: 'string' } },
        { itemprop: 'mrcGrade', itemtype: { type: 'string' }, optional: true },
        { itemprop: 'functionLoss', itemtype: { type: 'number' } },
        { itemprop: 'painLevel', itemtype: { type: 'number' } },
        { itemprop: 'assessedBy', itemtype: { type: 'string' } },
        { itemprop: 'assessorId', itemtype: { type: 'string' }, optional: true },
        { itemprop: 'date', itemtype: { type: 'string' } },
        { itemprop: 'notes', itemtype: { type: 'string' }, optional: true },
        { itemprop: 'createdAt', itemtype: { type: 'number' } },
    ],
};

export const EddaClinicalRecipes: Recipe[] = [SpasticityAssessmentRecipe];
