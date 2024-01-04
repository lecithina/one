import {getRecipe, resolveRuleInheritance} from '../object-recipes.js';
import type {
    BLOB,
    CLOB,
    MapValue,
    ObjectValue,
    OneIdObjectTypes,
    OneObjectTypes,
    ReferenceToObjValue,
    ValueType
} from '../recipes.js';
import {getObject} from '../storage-unversioned-objects.js';
import type {SHA256Hash, SHA256IdHash} from './type-checks.js';

// ######## CRDT Algorithms ########

// ######## CRDT Algorithm implementations ########

/**
 * Arguments that all callbacks receive.
 */
export interface StdArgs<T> {
    values: T;
    path: string;
}

/**
 * Interface that must be implemented by the caller of iterateObjects.
 */
export interface Callbacks {
    string?(args: StdArgs<string[]>): void;
    integer?(args: StdArgs<number[]>): void;
    number?(args: StdArgs<number[]>): void;
    boolean?(args: StdArgs<boolean[]>): void;
    referenceToObj?(args: StdArgs<SHA256Hash[]>, objs: OneObjectTypes[]): void;
    referenceToId?(args: StdArgs<SHA256IdHash[]>): void;
    referenceToClob?(args: StdArgs<Array<SHA256Hash<CLOB>>>): void;
    referenceToBlob?(args: StdArgs<Array<SHA256Hash<BLOB>>>): void;
    mapEntry?(args: StdArgs<unknown[]>, key: string): boolean;
    bag?(args: StdArgs<unknown[][]>): void;
    array?(args: StdArgs<unknown[][]>): void;
    set?(args: StdArgs<Array<Set<unknown>>>): void;
    objectProperty?(args: StdArgs<unknown[]>, propertyName: string): boolean;
    stringifiable?(args: StdArgs<string[]>): void;
}

/**
 * Iterate over multiple objects at the same time and calling the passed callbacks.
 *
 * @param {T[]} objs
 * @param {Callbacks} cb
 * @returns {Promise<void>}
 */
export async function iterateObjects<T extends OneObjectTypes>(
    objs: T[],
    cb: Callbacks
): Promise<void> {
    for (const obj of objs) {
        if (obj.$type$ !== objs[0].$type$) {
            throw new Error('All objects passed to iterateRecipeAndObj need to be of same type');
        }
    }

    const recipe = getRecipe(objs[0].$type$);
    await iterateObject({type: 'object', rules: recipe.rule}, objs, '', cb);
}

/**
 * Iterate over multiple objects at the same time and calling the passed callbacks.
 *
 * @param {T[]} objs
 * @param {Callbacks} cb
 * @returns {Promise<void>}
 */
export async function iterateIdObjects<T extends OneIdObjectTypes>(
    objs: T[],
    cb: Callbacks
): Promise<void> {
    for (const obj of objs) {
        if (obj.$type$ !== objs[0].$type$) {
            throw new Error('All objects passed to iterateRecipeAndObj need to be of same type');
        }
    }

    const recipe = getRecipe(objs[0].$type$);
    await iterateIdObject({type: 'object', rules: recipe.rule}, objs, '', cb);
}

// ######## Private API ########

async function iterateRecipeValue(
    recipeValue: ValueType,
    values: unknown[],
    path: string,
    cb: Callbacks
): Promise<void> {
    const cbArgs = {
        values: values,
        path
    };

    switch (recipeValue.type) {
        case 'string':
            cb.string && cb.string(cbArgs as StdArgs<string[]>);
            break;
        case 'integer':
            cb.integer && cb.integer(cbArgs as StdArgs<number[]>);
            break;
        case 'number':
            cb.number && cb.number(cbArgs as StdArgs<number[]>);
            break;
        case 'boolean':
            cb.boolean && cb.boolean(cbArgs as StdArgs<boolean[]>);
            break;
        case 'referenceToObj':
            await iterateReferenceToObject(recipeValue, values as SHA256Hash[], path, cb);
            break;
        case 'referenceToId':
            cb.referenceToId && cb.referenceToId(cbArgs as StdArgs<SHA256IdHash[]>);
            break;
        case 'referenceToClob':
            cb.referenceToClob && cb.referenceToClob(cbArgs as StdArgs<Array<SHA256Hash<CLOB>>>);
            break;
        case 'referenceToBlob':
            cb.referenceToBlob && cb.referenceToBlob(cbArgs as StdArgs<Array<SHA256Hash<BLOB>>>);
            break;
        case 'map':
            await iterateMap(recipeValue, path, values as Array<Map<string, unknown>>, cb);
            break;
        case 'bag':
            cb.bag && cb.bag(cbArgs as StdArgs<unknown[][]>);
            break;
        case 'array':
            cb.array && cb.array(cbArgs as StdArgs<unknown[][]>);
            break;
        case 'set':
            cb.set && cb.set(cbArgs as StdArgs<Array<Set<unknown>>>);
            break;
        case 'object':
            await iterateObject(recipeValue, values as OneObjectTypes[], path, cb);
            break;
        case 'stringifiable':
            cb.stringifiable && cb.stringifiable(cbArgs as StdArgs<string[]>);
            break;
    }
}

async function iterateReferenceToObject(
    _recipeValue: ReferenceToObjValue,
    hashes: SHA256Hash[],
    path: string,
    cb: Callbacks
): Promise<void> {
    const objs = await Promise.all(hashes.map(getObject));
    const recipes = objs.map(obj => obj && getRecipe(obj.$type$));
    const types = new Set(objs.map(obj => obj.$type$));

    cb.referenceToObj &&
        cb.referenceToObj(
            {
                values: hashes,
                path
            },
            objs
        );

    if (types.size === 1) {
        await iterateObject({type: 'object', rules: recipes[0].rule}, objs, path, cb);
    }
}

async function iterateObject(
    recipeValue: ObjectValue,
    objs: OneObjectTypes[],
    path: string,
    cb: Callbacks
): Promise<void> {
    for (const rule of recipeValue.rules) {
        const resolvedRule = resolveRuleInheritance(rule);

        const properties = objs.map(
            obj => obj && (obj as unknown as Record<string, unknown>)[resolvedRule.itemprop]
        );

        let iterate =
            cb.objectProperty &&
            cb.objectProperty(
                {
                    values: properties,
                    path:
                        path.length === 0
                            ? resolvedRule.itemprop
                            : path.concat('.', resolvedRule.itemprop)
                },
                resolvedRule.itemprop
            );

        if (iterate === undefined) {
            iterate = !properties.some(value => value === undefined);
        }

        if (iterate) {
            // eslint-disable-next-line no-await-in-loop
            await iterateRecipeValue(
                resolvedRule.itemtype || {type: 'string'},
                properties,
                path.length === 0 ? resolvedRule.itemprop : path.concat('.', resolvedRule.itemprop),
                cb
            );
        }
    }
}

async function iterateIdObject(
    recipeValue: ObjectValue,
    objs: OneIdObjectTypes[],
    path: string,
    cb: Callbacks
): Promise<void> {
    for (const rule of recipeValue.rules) {
        const resolvedRule = resolveRuleInheritance(rule);

        if (resolvedRule.isId !== true) {
            continue;
        }

        const properties = objs.map(
            obj => obj && (obj as unknown as Record<string, unknown>)[resolvedRule.itemprop]
        );

        let iterate =
            cb.objectProperty &&
            cb.objectProperty(
                {
                    values: properties,
                    path:
                        path.length === 0
                            ? resolvedRule.itemprop
                            : path.concat('.', resolvedRule.itemprop)
                },
                resolvedRule.itemprop
            );

        if (iterate === undefined) {
            iterate = !properties.some(value => value === undefined);
        }

        if (iterate) {
            // eslint-disable-next-line no-await-in-loop
            await iterateRecipeValue(
                resolvedRule.itemtype || {type: 'string'},
                properties,
                path.length === 0 ? resolvedRule.itemprop : path.concat('.', resolvedRule.itemprop),
                cb
            );
        }
    }
}

async function iterateMap(
    recipeValue: MapValue,
    path: string,
    maps: Array<Map<string, unknown>>,
    cb: Callbacks
): Promise<void> {
    const keys = new Set<string>();

    // Get union of all keys of all maps
    for (const map of maps) {
        for (const [key] of map) {
            keys.add(key);
        }
    }

    for (const key of keys) {
        const values = [maps.map(m => m.get(key))];

        let iterate =
            cb.mapEntry &&
            cb.mapEntry(
                {
                    values,
                    path: path.length === 0 ? key : path.concat('.', key)
                },
                key
            );

        if (iterate === undefined) {
            iterate = !values.some(value => value === undefined);
        }

        if (iterate) {
            // eslint-disable-next-line no-await-in-loop
            await iterateRecipeValue(
                recipeValue.value,
                [maps.map(m => m.get(key))],
                path.length === 0 ? key : path.concat('.', key),
                cb
            );
        }
    }
}
