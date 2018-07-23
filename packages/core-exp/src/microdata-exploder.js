// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {OneObjectTypes, RecipeObj, RecipeRuleObj} from './core-types.js';
import type {AnyObjectCreation, WriteStorageApi} from './storage.js';

const FunctionHelpers = require('./function-helpers.js');
const MicrodataToObject = require('./microdata-to-object.js');
const ObjectRecipes = require('./object-recipes.js');

/**
 * @param {OneObjectTypes} obj
 * @param {Array.<RecipeRuleObj>} rules
 * @returns {Promise.<Array.<AnyObjectCreation>>}
 */
const explodeObject = async function (
    obj: OneObjectTypes,
    rules: Array<RecipeRuleObj>
): Promise<Array<AnyObjectCreation>> {
    // Iterating over the rules - which contain the "itemprop" string (keys in obj) - lets us
    // access the information in the rule used to create the object property while still
    // accessing all object properties. Since each property can be a single value or an array of
    // values ("list" is set in the rule for the property) we may get an array of values and
    // arrays that has to be flattened to get an array of values.
    const results: Array<AnyObjectCreation | Array<AnyObjectCreation>> = await Promise.all(
        rules.reduce(
            (
                acc: Array<Promise<AnyObjectCreation | Array<AnyObjectCreation>>>,
                rule: RecipeRuleObj
            ): Array<Promise<AnyObjectCreation | Array<AnyObjectCreation>>> => {
                if (obj[rule.itemprop] === undefined) {
                    return acc;
                }

                // Nested objects
                if (Array.isArray(rule.rule)) {
                    // For Flow, which assumes this could have mutated when one of the inner
                    // functions below is called
                    const rules: Array<RecipeRuleObj> = rule.rule;

                    if (Array.isArray(obj[rule.itemprop])) {
                        acc.push(
                            Promise.all(
                                obj[rule.itemprop].map(
                                    (obj: OneObjectTypes): Promise<Array<AnyObjectCreation>> =>
                                        explodeObject(obj[rule.itemprop], rules)
                                )
                            )
                        );
                    } else {
                        acc.push(explodeObject(obj[rule.itemprop], rule.rule));
                    }
                }

                // Included objects
                if (rule.referenceTo instanceof Set) {
                    // For Flow, which assumes this could have mutated when one of the inner
                    // functions below is called
                    const recipe: RecipeObj = ObjectRecipes.getRecipe(obj.type);

                    if (Array.isArray(obj[rule.itemprop])) {
                        acc.push(
                            Promise.all(
                                obj[rule.itemprop].map(
                                    (obj: OneObjectTypes): Promise<Array<AnyObjectCreation>> =>
                                        explodeObject(obj[rule.itemprop], recipe.rule)
                                )
                            )
                        );
                    } else {
                        acc.push(explodeObject(obj[rule.itemprop], recipe.rule));
                    }
                }

                return acc;
            },
            []
        )
    );

    return FunctionHelpers.flat(results);
};

/**
 * This function is the counter-part to {@link module:microdata-imploder}.
 *
 * The assumed use case for imploder and exploder is
 *
 * 1. The source ONE node that wants to send a ONE object from its local storage to a target ONE
 *    node uses the imploder to "pack" objects by recursively replacing references by the referenced
 *    objects (imploded ONE objects)
 * 2. The imploded object microdata is transferred to the target ONE node
 * 3. The target ONE node "explodes" the bundled objects and saves them to its own local
 *    storage, starting with the innermost objects, saving each one and then replacing it it
 *    in the parent object with a reference to the just saved object, until the outermost object
 *    is saved with references instead of included objects.
 *
 * Both imploder and exploder use the ONE object recipes to determine which included objects can
 * be replaced by references (and vice versa). Any ONE object property rule oin a recipe that
 * has a `referenceTo` can point either to a ONE object or a ONE Reference object (in turn
 * pointing to a ONE object, but in the local persistent storage).
 *
 * In addition both imploder and exploder allow limiting their respective operation to only
 * certain property names or ONE object types.
 *
 * **Note:** This microdata-exploder itself is not implemented as Plan module because what the
 * Plan should record is not (only) this trivial and standard operation, but the context of how
 * the imploded microdata object is obtained in the first place.
 * @param {WriteStorageApi} WriteStorage Since this function writes to storage it needs to be
 * called from a module that is run through a {@link module:storage-plan|Plan}. The
 * `createObjects` function of that Plan module receives a {@link WriteStorageApi} object with
 * functions that allow writes to ONE storage.
 * @param {string} microdata A ONE microdata object that includes other ONE objects
 * @returns {Promise.<Array.<AnyObjectCreation>>} Resolves with array of object creation results
 * for all objects written to storage
 */
module.exports.explode = async function (
    WriteStorage: WriteStorageApi,
    microdata: string
): Promise<Array<AnyObjectCreation>> {
    const obj: OneObjectTypes = MicrodataToObject.convert(microdata);
    const recipe: RecipeObj = ObjectRecipes.getRecipe(obj.type);

    try {
        // The silly-looking "await" enables the try/catch for the promise
        return await explodeObject(obj, recipe.rule);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};
