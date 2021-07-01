// import {RecipeRule} from '@OneCoreTypes';
// import {ORDERED_BY} from '../recipes';
// import {CRDTImplementation} from './CRDTImplementation';

/**
 * Implementation of the Observed-Remove Set (OR-Set)
 *
 * See paper:
 * A comprehensive study of Convergent and Commutative Replicated Data Types
 * Marc Shapiro, Nuno Preguiça, Carlos Baquero, Marek Zawirski
 * p. 26, Section 3.3.5
 * https://hal.inria.fr/inria-00555588/document
 */
/* class ORSet implements CRDTImplementation {
    generateRecipeRules(rule: RecipeRule, path: string): RecipeRule[] {
        return [
            {
                itemprop: rule.itemprop,
                list: ORDERED_BY.APP,
                rule: [
                    {
                        itemprop: 'unique_id',
                        valueType: 'string'
                    },
                    {
                        itemprop: 'value',
                        inheritFrom: path
                    }
                ]
            }
        ];
    }

    async generateMetaData(oldObj: any, newObj: any, rule: RecipeRule): Promise<any> {}

    mergeMetaData(): void {}
}*/
