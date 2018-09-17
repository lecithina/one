// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {RecipeRule} from '../core-types.js';
import type {Void} from '../type-checks.js';

/**
 * @private
 * @typedef {Object}
 * @property {Map<string, RecipeRule>} names
 * @property {Set<RecipeRule>} links
 */
type NamesAndLinks = {|
    names: Map<string, RecipeRule>,
    links: Set<RecipeRule>
|};

/**
 * This function does two separate things while recursively iterating over the (possibly nested)
 * rules of a ONE object recipe:
 *
 * 1. Collect a Map (rule.name => rule) of all named rules
 * 2. Collect a Set of all rules that inherit from another rule (in the same recipe)
 *
 * The two collections are returned, during *this* function no connection is made between them.
 *
 * @private
 * @param {Array<RecipeRule>} rules
 * @param {Map<string, RecipeRule>} [names=new Map()] A Map for fast access by name. Key: "name"
 * property of the named rule; Value: the entire named rule object
 * @param {Set<RecipeRule>} [links=new Set()] All rules that inherit from another rule
 * @returns {NamesAndLinks}
 */
const findAllNamesAndLinks = function (
    rules: $ReadOnlyArray<RecipeRule>,
    names: Map<string, RecipeRule> = new Map(),
    links: Set<RecipeRule> = new Set()
): NamesAndLinks {
    for (const rule: RecipeRule of rules) {
        // For Flow
        const name: Void<string> = rule.name;

        if (name !== undefined) {
            // Rule names may not be duplicate (which one would a link point to?)
            if (names.has(name)) {
                throw new TypeError(`Rule name ${name} found twice`);
            }

            names.set(name, rule);
        }

        if (rule.inheritFromNamedRule !== undefined) {
            // Links may be duplicated, but since we only check if a link leads to a name that
            // exists we don't need to count them and a Set can be used
            links.add(rule);
        }

        // Recursion, nested rules for nested objects
        if (Array.isArray(rule.rule)) {
            findAllNamesAndLinks(rule.rule, names, links);
        }
    }

    return {
        names,
        links
    };
};

/**
 * For a given set of rules (of a ONE recipe object) this function creates a Map of all rules in
 * the (possibly nested) set of rules that inherit from another rule to the rule it inherits
 * from. The map can be used to quickly get the entire linked rule, of which the source rule only
 * has the name.
 * @param {Array<RecipeRule>} rules
 * @returns {Map<RecipeRule, RecipeRule>} Returns a Map where the key is the rule that inherits
 * from another rule, and the value is the rule it inherits from
 * @throws {TypeError} Throws a TypeError a) if there are multiple rules using the same name, or
 * b) if there is no rule of the name given in a link
 */
module.exports.findAllLinkedRules = function (
    rules: $ReadOnlyArray<RecipeRule>
): Map<RecipeRule, RecipeRule> {
    const {names, links}: NamesAndLinks = findAllNamesAndLinks(rules);

    const namedLinks: Map<RecipeRule, RecipeRule> = new Map();

    for (const link: RecipeRule of links) {
        if (link.inheritFromNamedRule === undefined) {
            // For Flow, which ignores the type refinement check in findAllNamesAndLinks
            throw new Error('No inheritFromNamedRule (impossible to get here)');
        }

        const name: Void<RecipeRule> = names.get(link.inheritFromNamedRule);

        if (name === undefined) {
            throw new TypeError(`Link to non-existent rule "${String(link.inheritFromNamedRule)}"`);
        }

        namedLinks.set(link, name);
    }

    return namedLinks;
};
