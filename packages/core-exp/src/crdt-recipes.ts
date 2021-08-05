import type {OneCrdtToMetaObjectInterfaces} from '@OneObjectInterfaces';
import type {
    Recipe,
    RecipeRule,
    OneCrdtObjectTypeNames,
    OneObjectTypeNames,
    OneCrdtMetaObjectTypeNames,
    OneCrdtObjectTypes,
    OneCrdtMetaObjectTypes,
    OneObjectTypes
} from './recipes';
import {getCrdtImplementation} from './crdt/CRDTRegistry';
import {getRecipe, isVersionedObjectType} from './object-recipes';

// ######## Recipe Implementation ########

const crdtMetaTypesMap = new Map<OneObjectTypeNames, OneCrdtMetaObjectTypeNames>();
const crdtMetaTypesSet = new Set<OneCrdtMetaObjectTypeNames>();

/**
 * Empty the CRDT meta types map and set.
 */
export function emptyCrdtMetaTypes(): void {
    crdtMetaTypesMap.clear();
    crdtMetaTypesSet.clear();
}

/**
 * Get the metadata recipe name based on the data crdt recipe name.
 *
 * @param {T} crdtObjectName
 * @returns {OneCrdtMetaObjectTypeNames}
 */
export function getCrdtMetaRecipeName(
    crdtObjectName: OneCrdtObjectTypeNames
): OneCrdtMetaObjectTypeNames {
    const crdtMetaObjectName = crdtMetaTypesMap.get(crdtObjectName);

    if (crdtMetaObjectName === undefined) {
        throw new Error(
            `No CRDT Metatype found for the passed CRDT managed object: ${crdtObjectName}`
        );
    }

    return crdtMetaObjectName;
}

/**
 * Check if the passed versioned object is a crdt type.
 *
 * @param {T} arg
 * @returns {boolean}
 */
export function isCrdtObject(arg: OneObjectTypes): arg is OneCrdtObjectTypes {
    return isCrdtTypeName(arg.$type$);
}

export function isCrdtTypeName(arg: OneObjectTypeNames): arg is OneCrdtObjectTypeNames {
    return crdtMetaTypesMap.get(arg) !== undefined;
}

/**
 * Check if the passed versioned object is a crdt type.
 *
 * @param {T} arg
 * @returns {boolean}
 */
export function isCrdtMetaObject(arg: OneObjectTypes): arg is OneCrdtMetaObjectTypes {
    return isCrdtMetaTypeName(arg.$type$);
}

export function isCrdtMetaTypeName(arg: OneObjectTypeNames): arg is OneCrdtMetaObjectTypeNames {
    return crdtMetaTypesMap.get(arg) !== undefined;
}

/**
 * Check if the passed object is a meta object for the passed crdt type.
 *
 * @param {OneObjectTypes} arg
 * @param {T} baseType
 * @returns {boolean}
 */
export function isCrdtMetaObjectForCrdtObjectTypeName<T extends OneCrdtObjectTypeNames>(
    arg: OneObjectTypes,
    baseType: T
): arg is OneCrdtToMetaObjectInterfaces[T] {
    return arg.$type$ === getCrdtMetaRecipeName(baseType);
}

/**
 * Check if the passed meta type is the base type for a crdt type.
 *
 * @param {OneObjectTypeNames} arg
 * @param {OneCrdtObjectTypeNames} baseType
 * @returns {boolean}
 */
export function isCrdtMetaObjectTypeNameForCrdtObjectTypeName(
    arg: OneObjectTypeNames,
    baseType: OneCrdtObjectTypeNames
): arg is OneCrdtMetaObjectTypeNames {
    return arg === getCrdtMetaRecipeName(baseType);
}

/**
 * Function for generating the meta recipe for a crdt based recipe.
 *
 * This also registers the passed recipe as CRDT recipe, so that the is* functions in this module
 * return true.
 *
 * @param {RecipeT} recipe
 * @param {MetaT} crdtRecipeName
 * @returns {Recipe}
 */
export function generateCrdtRecipe(
    recipe: Recipe,
    crdtRecipeName: OneCrdtMetaObjectTypeNames
): Recipe {
    if (crdtMetaTypesMap.has(recipe.name)) {
        throw new Error(`Type ${recipe.name} is already registered as crdt type.`);
    }

    if (crdtMetaTypesSet.has(crdtRecipeName)) {
        throw new Error(`Type ${crdtRecipeName} is already registered as crdt meta type.`);
    }

    // Build the runtime map for determining crdt meta type string based on
    // the crdt object type
    crdtMetaTypesMap.set(recipe.name, crdtRecipeName);
    crdtMetaTypesSet.add(crdtRecipeName);

    // Build the recipe and return it.
    return {
        $type$: 'Recipe',
        name: crdtRecipeName,
        rule: [
            {
                itemprop: 'data',
                referenceToObj: new Set(['*'])
            },
            {
                itemprop: 'crdt',
                rule: generateCrdtRecipeRulesFromRules(recipe.rule, recipe.name)
            },
            {
                itemprop: 'source',
                valueType: 'string',
                optional: true
            }
        ]
    };
}

/**
 * Recursive part of generateCrdtRecipe.
 *
 * @param {RecipeRule[]} rules
 * @param {string} path
 * @returns {RecipeRule[]}
 */
function generateCrdtRecipeRulesFromRules(rules: RecipeRule[], path: string): RecipeRule[] {
    const crdtRules: RecipeRule[] = [];

    for (const rule of rules) {
        const currPath = path + '.' + rule.itemprop;

        if (rule.list !== undefined && rule.optional) {
            throw new Error(`Optional lists for CRDTs are not supported: ${rule}`);
        }

        // Here we have three classes of data:
        // 1) Containers of datatype in (2)
        //    * rule.list ordered by one
        //    * rule.list ordered by app
        // 2) Data types
        //    * rule.referenceToObj (1 reference constrained by unversioned type)
        //    * rule.referenceToId (1 reference constrained by versioned type)
        //    * rule.referenceToClob (1 reference to CLOB)
        //    * rule.referenceToBlob (1 reference to BLOB)
        //    * rule.valueType: string | boolean | number | regexp | object | Map | Set
        //    -> valueType can be constrained by a regular expression (rule.regex)
        // 3) Reference to another type

        const subrule: RecipeRule = {
            itemprop: rule.itemprop
        };

        // Handle lists by choosing the default list crdt
        if (rule.list !== undefined) {
            subrule.rule = generateMetaRecipeRuleFromListRule(rule, currPath);
        } else if (rule.rule !== undefined) {
            // Handle child rules by handling members individually
            subrule.rule = generateCrdtRecipeRulesFromRules(rule.rule, currPath);

            // eslint-disable-next-line no-negated-condition
        } else if (rule.referenceToObj !== undefined) {
            subrule.rule = generateMetaRecipeRuleFromRuleWithReferenceToObj(rule, currPath);
        } else {
            // Handle normal types, id links CLOB and BLOB types as register
            // If not a container, then we have a register crdt
            const registerCrdt = getCrdtImplementation('register');

            if (registerCrdt === undefined) {
                throw new Error('Register CRDT implementation not found');
            }

            subrule.rule = registerCrdt.generateRecipeRules(rule, currPath);
        }

        // Ignore empty rules
        // This happens if no crdt relevant child exists
        if (subrule.rule && subrule.rule.length > 0) {
            crdtRules.push(subrule);
        }
    }

    return crdtRules;
}

/**
 * Generate meta recipe rule for a list rule using the CRDT-Set algorithm.
 * @param {RecipeRule} rule - The rule to be processed for the meta recipe generation.
 * @param {string} currPath
 * @returns {RecipeRule[]}
 */
function generateMetaRecipeRuleFromListRule(rule: RecipeRule, currPath: string): RecipeRule[] {
    const listCrdt = getCrdtImplementation('list');

    if (listCrdt === undefined) {
        throw new Error('List CRDT implementation not found.');
    }

    return listCrdt.generateRecipeRules(rule, currPath);
}

/**
 * Generate the meta recipe rule for a rule with a 'referenceToObj' property. The reference to an
 * unversioned child object is handled recursively if it has only one concrete type ('*' is not
 * handled recursively).
 * @param {RecipeRule} rule - The rule to be processed for the meta recipe generation.
 * @param {string} currPath
 * @returns {RecipeRule[]}
 */
function generateMetaRecipeRuleFromRuleWithReferenceToObj(
    rule: RecipeRule,
    currPath: string
): RecipeRule[] {
    if (rule.referenceToObj === undefined) {
        throw new Error(`referenceToObj is undefined for rule ${rule}`);
    }

    // Extract the first object reference from the set
    const referenceToObject = rule.referenceToObj.values().next().value;

    if (
        !isVersionedObjectType(referenceToObject) &&
        referenceToObject !== '*' &&
        rule.referenceToObj.size === 1 &&
        (rule.optional === false || rule.optional === undefined)
    ) {
        const recipeOfUnversionedObj = getRecipe(referenceToObject as OneObjectTypeNames);

        return generateCrdtRecipeRulesFromRules(
            recipeOfUnversionedObj.rule,
            recipeOfUnversionedObj.name
        );
    }

    // Rule not treated recursively
    // If not a container, then we have a register crdt
    const registerCrdt = getCrdtImplementation('register');

    if (registerCrdt === undefined) {
        throw new Error('Register CRDT implementation not found');
    }

    return registerCrdt.generateRecipeRules(rule, currPath);
}
