import type {Recipe} from '@refinio/one.core/lib/recipes.js';

declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        DiaryEntry: DiaryEntry;
    }
}

export interface DiaryEntry {
    $type$: 'DiaryEntry';
    entry: string;
    text?: string;
    mood?: string;
    patientId?: string;
}

const DiaryEntryRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'DiaryEntry',
    rule: [
        {
            itemprop: 'entry',
            itemtype: {type: 'string'}
        },
        {
            itemprop: 'text',
            itemtype: {type: 'string'},
            optional: true
        },
        {
            itemprop: 'mood',
            itemtype: {type: 'string'},
            optional: true
        },
        {
            itemprop: 'patientId',
            itemtype: {type: 'string'},
            optional: true
        }
    ]
};

const DiaryRecipes: Recipe[] = [DiaryEntryRecipe];

export default DiaryRecipes;
