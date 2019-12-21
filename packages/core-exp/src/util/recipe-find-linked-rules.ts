/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * Helper module for object-recipes with functions that help set up rule inheritance from the
 * recipes given to this module's function one by one during initialization or whenever rules
 * are added.
 * Two things have to be found: 1) Named rules that other rules (may) inherit from, and 2) rules
 * inheriting from those rules.
 * @private
 * @module
 */

/**
 * @private
 * @typedef {object} NamesAndLinks
 * @property {Map<string, RecipeRule>} names
 * @property {Set<RecipeRule>} links
 */
interface NamesAndLinks {
    names: Map<string, RecipeRule>;
    links: Set<RecipeRule>;
}

import {RecipeRule} from '@OneCoreTypes';
import {createError} from '../errors';

/**
 * This function does two separate things while recursively iterating over the (possibly nested)
 * rules of a ONE object recipe:
 *
 * 1. Collect a Map (rule.name => rule) of all named rules
 * 2. Collect a Set of all rules that inherit from another rule (in the same recipe)
 *
 * The two collections are returned, during *this* function no connection is made between them.
 * @private
 * @param {RecipeRule[]} rules
 * @param {Set<RecipeRule[]>} [seenRulesArrays=new Set()] - To prevent infinite recursion
 * @param {Map<string, RecipeRule>} [names=new Map()] - A Map for fast access by name. Key: "name"
 * property of the named rule; Value: the entire named rule object
 * @param {Set<RecipeRule>} [links=new Set()] - All rules that inherit from another rule
 * @returns {NamesAndLinks}
 * @throws {Error} Throws an Error if a duplicate rule "name" is discovered in the array of
 * {@link RecipeRule} objects including any nested object rules
 */
function findAllNamesAndLinks(
    rules: readonly RecipeRule[],
    seenRulesArrays = new Set(),
    names: Map<string, RecipeRule> = new Map(),
    links: Set<RecipeRule> = new Set()
): NamesAndLinks {
    for (const rule of rules) {
        if (rule.name !== undefined) {
            // Rule names may not be duplicate (which one would a link point to?)
            if (names.has(rule.name)) {
                throw createError('ULR-FNL1', {ruleName: rule.name});
            }

            names.set(rule.name, rule);
        }

        if (rule.inheritFromNamedRule !== undefined) {
            // Links may be duplicated, but since we only check if a link leads to a name that
            // exists we don't need to count them and a Set can be used
            links.add(rule);
        }

        // Recursion, nested rules for nested objects
        if (Array.isArray(rule.rule) && !seenRulesArrays.has(rule.rule)) {
            seenRulesArrays.add(rule.rule);
            findAllNamesAndLinks(rule.rule, seenRulesArrays, names, links);
        }
    }

    return {
        names,
        links
    };
}

/**
 * For a given set of rules (of a ONE recipe object) this function creates a Map of all rules in
 * the (possibly nested) set of rules that inherit from another rule to the rule it inherits
 * from. The map can be used to quickly get the entire linked rule, of which the source rule only
 * has the name.
 * @static
 * @param {RecipeRule[]} rules
 * @returns {Map<RecipeRule, RecipeRule>} Returns a Map where the key is the rule that inherits
 * from another rule, and the value is the rule it inherits from
 * @throws {Error} Throws an Error a) if there are multiple rules using the same name, or
 * b) if there is no rule of the name given in a link
 */
export function findAllLinkedRules(rules: readonly RecipeRule[]): Map<RecipeRule, RecipeRule> {
    const {names, links} = findAllNamesAndLinks(rules);

    const namedLinks: Map<RecipeRule, RecipeRule> = new Map();

    for (const link of links) {
        if (link.inheritFromNamedRule === undefined) {
            throw createError('ULR-FLR1');
        }

        const name = names.get(link.inheritFromNamedRule);

        if (name === undefined) {
            throw createError('ULR-FLR2', {rule: link.inheritFromNamedRule});
        }

        namedLinks.set(link, name);
    }

    return namedLinks;
}
