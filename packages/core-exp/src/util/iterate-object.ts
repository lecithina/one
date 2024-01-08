/* eslint-disable no-await-in-loop */
import {getRecipe, resolveRuleInheritance} from '../object-recipes.js';
import type {
    ArrayValue,
    BagValue,
    BLOB,
    CLOB,
    MapValue,
    ObjectValue,
    OneIdObjectTypes,
    OneObjectTypes,
    ReferenceToIdValue,
    ReferenceToObjValue,
    SetValue,
    ValueType
} from '../recipes.js';
import {getObject} from '../storage-unversioned-objects.js';
import {getIdObject} from '../storage-versioned-objects.js';
import type {SHA256Hash, SHA256IdHash} from './type-checks.js';

/**
 * Arguments that all callbacks receive.
 */
export interface StdArgs<T> {
    value: T;
    path: string;
}

/**
 * Options for the iteration.
 */
export interface IterateOptions {
    /**
     * If true, then iterate into child objects (referenceToObj, referenceToId)
     * If false, then do not iterate child objects. In theory the whole iteration is
     * then synchronous, but I do not know how to make functions sync/async based on a boolean
     * flag, so for now everything is async.
     */
    iterateChildObjects: boolean;
}

/**
 * Interface that must be implemented by the caller of iterateObjects or iterateIdObjects.
 *
 * The callback is called for each value of the referenced object. The name of the callback
 * corresponds to the type of the element that is currently iterated.
 * The two callbacks referenceToObj and refrenceToId have an additional parameter that is only
 * set, if the option 'iterateChildObjects' is set to true. It is the referenced object.
 *
 * The iteration order is depth first. The callbacks are called top-down.
 */
export interface Callbacks {
    string?(args: StdArgs<string>): void;
    integer?(args: StdArgs<number>): void;
    number?(args: StdArgs<number>): void;
    boolean?(args: StdArgs<boolean>): void;
    referenceToObj?(args: StdArgs<SHA256Hash>, obj?: OneObjectTypes): void;
    referenceToId?(args: StdArgs<SHA256IdHash>, obj?: OneIdObjectTypes): void;
    referenceToClob?(args: StdArgs<SHA256Hash<CLOB>>): void;
    referenceToBlob?(args: StdArgs<SHA256Hash<BLOB>>): void;
    map?(args: StdArgs<Map<unknown, unknown>>): boolean;
    bag?(args: StdArgs<unknown[]>): void;
    array?(args: StdArgs<unknown[]>): void;
    set?(args: StdArgs<Set<unknown>>): void;
    object?(args: StdArgs<Record<string, unknown>>): boolean;
    stringifiable?(args: StdArgs<string>): void;
}

/**
 * Iterate over a single object and call the specified callbacks
 *
 * Note:
 * - No type checks are performed. The whole iteration assumes it got an object that is
 *   well-formed according to the matching recipe
 * - We could make the iteration faster when only a subset of callbacks are specified: We could
 *   filter branches of the recipe that do not contain children of the specified type. For example
 *   if you only want to find the referenced objects, but there is also a very large array of
 *   strings, you would avoid to iterate the array.
 *
 * @param {T} obj
 * @param {Callbacks} cb
 * @param {IterateOptions} options
 * @returns {Promise<void>}
 */
export async function iterateObject<T extends OneObjectTypes>(
    obj: T,
    cb: Callbacks,
    options?: IterateOptions
): Promise<void> {
    const recipe = getRecipe(obj.$type$);
    await iterateObjectValue(
        {type: 'object', rules: recipe.rule},
        obj as unknown as Record<string, unknown>,
        '',
        cb,
        options || {iterateChildObjects: true}
    );
}

/**
 * Iterate over a single id-object and call the specified callbacks
 *
 * @param {T} obj
 * @param {Callbacks} cb
 * @param {IterateOptions} options
 * @returns {Promise<void>}
 */
export async function iterateIdObject<T extends OneIdObjectTypes>(
    obj: T,
    cb: Callbacks,
    options?: IterateOptions
): Promise<void> {
    const recipe = getRecipe(obj.$type$);
    await iterateObjectValue(
        {type: 'object', rules: recipe.rule},
        obj as unknown as Record<string, unknown>,
        '',
        cb,
        options || {iterateChildObjects: true}
    );
}

// ######## Private API ########

/**
 * Iteratre value based on recipe value
 *
 * Calls callbacks for primitive types (string, integer, number, boolean, referenceToClob,
 * referenceToBlob, stringifiable) and iterate functions for container types (referenceToObj,
 * referenceToId, map, bag, array, set, object)
 *
 * @param {ValueType} recipeValue
 * @param {unknown} value
 * @param {string} path
 * @param {Callbacks} cb
 * @param {IterateOptions} options
 * @returns {Promise<void>}
 */
async function iterateRecipeValue(
    recipeValue: ValueType,
    value: unknown,
    path: string,
    cb: Callbacks,
    options: IterateOptions
): Promise<void> {
    const cbArgs = {value, path};

    switch (recipeValue.type) {
        case 'string':
            cb.string && cb.string(cbArgs as StdArgs<string>);
            break;
        case 'integer':
            cb.integer && cb.integer(cbArgs as StdArgs<number>);
            break;
        case 'number':
            cb.number && cb.number(cbArgs as StdArgs<number>);
            break;
        case 'boolean':
            cb.boolean && cb.boolean(cbArgs as StdArgs<boolean>);
            break;
        case 'referenceToObj':
            await iterateReferenceToObject(recipeValue, value as SHA256Hash, path, cb, options);
            break;
        case 'referenceToId':
            await iterateReferenceToId(recipeValue, value as SHA256IdHash, path, cb, options);
            break;
        case 'referenceToClob':
            cb.referenceToClob && cb.referenceToClob(cbArgs as StdArgs<SHA256Hash<CLOB>>);
            break;
        case 'referenceToBlob':
            cb.referenceToBlob && cb.referenceToBlob(cbArgs as StdArgs<SHA256Hash<BLOB>>);
            break;
        case 'map':
            await iterateMapValue(recipeValue, value as Map<string, unknown>, path, cb, options);
            break;
        case 'bag':
            await iterateBagValue(recipeValue, value as unknown[], path, cb, options);
            break;
        case 'array':
            await iterateArrayValue(recipeValue, value as unknown[], path, cb, options);
            break;
        case 'set':
            await iterateSetValue(recipeValue, value as Set<unknown>, path, cb, options);
            break;
        case 'object':
            await iterateObjectValue(
                recipeValue,
                value as Record<string, unknown>,
                path,
                cb,
                options
            );
            break;
        case 'stringifiable':
            cb.stringifiable && cb.stringifiable(cbArgs as StdArgs<string>);
            break;
    }
}

/**
 * Iterate referenceToObj value
 *
 * @param {ReferenceToObjValue} _recipeValue
 * @param {SHA256Hash} hash
 * @param {string} path
 * @param {Callbacks} cb
 * @param {IterateOptions} options
 * @returns {Promise<void>}
 */
async function iterateReferenceToObject(
    _recipeValue: ReferenceToObjValue,
    hash: SHA256Hash,
    path: string,
    cb: Callbacks,
    options: IterateOptions
): Promise<void> {
    if (options.iterateChildObjects) {
        const obj = await getObject(hash);
        const recipe = getRecipe(obj.$type$);

        cb.referenceToObj && cb.referenceToObj({value: hash, path}, obj);

        await iterateObjectValue(
            {type: 'object', rules: recipe.rule},
            obj as unknown as Record<string, unknown>,
            path,
            cb,
            options
        );
    } else {
        cb.referenceToObj && cb.referenceToObj({value: hash, path});
    }
}

/**
 * Iterate referenceToId value
 *
 * @param {ReferenceToIdValue} _recipeValue
 * @param {SHA256IdHash} idHash
 * @param {string} path
 * @param {Callbacks} cb
 * @param {IterateOptions} options
 * @returns {Promise<void>}
 */
async function iterateReferenceToId(
    _recipeValue: ReferenceToIdValue,
    idHash: SHA256IdHash,
    path: string,
    cb: Callbacks,
    options: IterateOptions
): Promise<void> {
    if (options.iterateChildObjects) {
        const obj = await getIdObject(idHash);
        const recipe = getRecipe(obj.$type$);

        cb.referenceToId && cb.referenceToId({value: idHash, path}, obj);

        await iterateObjectValue(
            {type: 'object', rules: recipe.rule},
            obj as unknown as Record<string, unknown>,
            path,
            cb,
            options,
            true
        );
    } else {
        cb.referenceToId && cb.referenceToId({value: idHash, path});
    }
}

/**
 * Iterate map value
 *
 * @param {MapValue} recipeValue
 * @param {Map<unknown, unknown>} map
 * @param {string} path
 * @param {Callbacks} cb
 * @param {IterateOptions} options
 * @returns {Promise<void>}
 */
async function iterateMapValue(
    recipeValue: MapValue,
    map: Map<unknown, unknown>,
    path: string,
    cb: Callbacks,
    options: IterateOptions
): Promise<void> {
    cb.map && cb.map({value: map, path});

    for (const [key, value] of map) {
        await iterateRecipeValue(
            recipeValue.value,
            value,
            path.concat('.', String(key)),
            cb,
            options
        );
    }
}

/**
 * Iterate bag value
 *
 * @param {BagValue} recipeValue
 * @param {unknown[]} bag
 * @param {string} path
 * @param {Callbacks} cb
 * @param {IterateOptions} options
 * @returns {Promise<void>}
 */
async function iterateBagValue(
    recipeValue: BagValue,
    bag: unknown[],
    path: string,
    cb: Callbacks,
    options: IterateOptions
): Promise<void> {
    cb.bag && cb.bag({value: bag, path});

    // Note: An integer for representing an element in the path is bad, because the index might
    // change when the bag is reordered (bag is unordered)

    for (let i = 0; i < bag.length; ++i) {
        await iterateRecipeValue(recipeValue.item, bag[i], path.concat('.', `[${i}]`), cb, options);
    }
}

/**
 * Iterate array value
 *
 * @param {ArrayValue} recipeValue
 * @param {unknown[]} array
 * @param {string} path
 * @param {Callbacks} cb
 * @param {IterateOptions} options
 * @returns {Promise<void>}
 */
async function iterateArrayValue(
    recipeValue: ArrayValue,
    array: unknown[],
    path: string,
    cb: Callbacks,
    options: IterateOptions
): Promise<void> {
    cb.array && cb.array({value: array, path});

    for (let i = 0; i < array.length; ++i) {
        await iterateRecipeValue(
            recipeValue.item,
            array[i],
            path.concat('.', `[${i}]`),
            cb,
            options
        );
    }
}

/**
 * Iterate set value
 *
 * @param {SetValue} recipeValue
 * @param {Set<unknown>} set
 * @param {string} path
 * @param {Callbacks} cb
 * @param {IterateOptions} options
 * @returns {Promise<void>}
 */
async function iterateSetValue(
    recipeValue: SetValue,
    set: Set<unknown>,
    path: string,
    cb: Callbacks,
    options: IterateOptions
): Promise<void> {
    cb.set && cb.set({value: set, path});

    // Note: An integer for representing an element in the path is bad, because the index might
    // change when the set is reordered (set is unordered in one, but ordered in javascript)
    let i = 0;

    for (const elem of set) {
        await iterateRecipeValue(recipeValue.item, elem, path.concat('.', `[${i++}]`), cb, options);
    }
}

/**
 * Iterate object value
 *
 * @param {ObjectValue} recipeValue
 * @param {Record<string, unknown>} obj
 * @param {string} path
 * @param {Callbacks} cb
 * @param {IterateOptions} options
 * @param {boolean} idObject
 * @returns {Promise<void>}
 */
async function iterateObjectValue(
    recipeValue: ObjectValue,
    obj: Record<string, unknown>,
    path: string,
    cb: Callbacks,
    options: IterateOptions,
    idObject = false
): Promise<void> {
    cb.object && cb.object({value: obj, path});

    for (const rule of recipeValue.rules) {
        const resolvedRule = resolveRuleInheritance(rule);
        const property = obj[resolvedRule.itemprop];

        if (idObject && resolvedRule.isId !== true) {
            continue;
        }

        if (property === undefined) {
            continue;
        }

        await iterateRecipeValue(
            resolvedRule.itemtype || {type: 'string'},
            property,
            path.length === 0 ? resolvedRule.itemprop : path.concat('.', resolvedRule.itemprop),
            cb,
            options
        );
    }
}
