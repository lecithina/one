import type {RecipeRule} from '../lib/recipes.js';

// --------------- Check Recipe Rules -----------------------
// needs to be updated if the class implementation changes

export function checkLWWRegisterRecipeRules(rules: RecipeRule[]): boolean {
    return rules[0].itemprop === 'timestamp';
}

export function checkLWWSetRecipeRules(rules: RecipeRule[]): boolean {
    return Boolean(
        rules[0].itemprop === 'addList' &&
            rules[0].itemtype &&
            rules[0].itemtype.type === 'bag' &&
            rules[0].itemtype.item.type === 'object' &&
            rules[0].itemtype.item.rules[0].itemprop === 'timestamp' &&
            rules[0].itemtype.item.rules[1].itemprop === 'value' &&
            rules[1].itemprop === 'removeList' &&
            rules[1].itemtype &&
            rules[1].itemtype.type === 'bag' &&
            rules[1].itemtype.item.type === 'object' &&
            rules[1].itemtype.item.rules[0].itemprop === 'timestamp' &&
            rules[1].itemtype.item.rules[1].itemprop === 'value'
    );
}

export function checkORRegisterRecipeRules(rules: RecipeRule[]): boolean {
    return Boolean(
        rules[0].itemprop === 'addList' &&
            rules[0].itemtype &&
            rules[0].itemtype.type === 'array' &&
            rules[0].itemtype.item.type === 'object' &&
            rules[0].itemtype.item.rules[0].itemprop === 'uniqueId' &&
            rules[0].itemtype.item.rules[1].itemprop === 'timestamp' &&
            rules[0].itemtype.item.rules[2].itemprop === 'value' &&
            rules[1].itemprop === 'removeList' &&
            rules[1].itemtype &&
            rules[1].itemtype.type === 'array' &&
            rules[1].itemtype.item.type === 'object' &&
            rules[1].itemtype.item.rules[0].itemprop === 'uniqueId' &&
            rules[1].itemtype.item.rules[1].itemprop === 'timestamp' &&
            rules[0].itemtype.item.rules[2].itemprop === 'value'
    );
}

export function checkORSetRecipeRules(rules: RecipeRule[]): boolean {
    return Boolean(
        rules[0].itemprop === 'addList' &&
            rules[0].itemtype &&
            rules[0].itemtype.type === 'array' &&
            rules[0].itemtype.item.type === 'object' &&
            rules[0].itemtype.item.rules[0].itemprop === 'uniqueId' &&
            rules[0].itemtype.item.rules[1].itemprop === 'value' &&
            rules[1].itemprop === 'removeList' &&
            rules[1].itemtype &&
            rules[1].itemtype.type === 'array' &&
            rules[1].itemtype.item.type === 'object' &&
            rules[1].itemtype.item.rules[0].itemprop === 'uniqueId' &&
            rules[1].itemtype.item.rules[1].itemprop === 'value'
    );
}
