/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */
import type { Recipe } from '../recipes';
/**
 * A test performed internally before adding new recipes for ONE objects.
 * @static
 * @param {*} thing
 * @returns {Recipe} Returns the Recipe ONE object
 * @throws {Error} Throws an Error when there is an error in the recipe that our
 * (incomplete) tests detect
 */
export declare function ensureRecipeObj(thing: unknown): Recipe;
//# sourceMappingURL=recipe-checks.d.ts.map