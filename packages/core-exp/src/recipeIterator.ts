import {getRecipe} from './object-recipes.js';
import type {
    BLOB,
    CLOB,
    MapValue,
    ObjectValue,
    OneObjectTypes,
    ReferenceToObjValue,
    ValueType
} from './recipes.js';
import {getObject} from './storage-unversioned-objects.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';

export interface Callbacks {
    objectProperty(values: unknown[], path: string, propertyName: string): void;
    string(values: string[], path: string): void;
    integer(values: number[], path: string): void;
    number(values: number[], path: string): void;
    boolean(values: boolean[], path: string): void;
    referenceToObj(values: SHA256Hash[], path: string, objs: OneObjectTypes[]): void;
    referenceToId(values: SHA256IdHash[], path: string): void;
    referenceToClob(values: Array<SHA256Hash<CLOB>>, path: string): void;
    referenceToBlob(values: Array<SHA256Hash<BLOB>>, path: string): void;
    map(values: Array<Map<string, unknown>>, path: string): void;
    bag(values: unknown[][], path: string): void;
    array(values: unknown[][], path: string): void;
    set(values: Array<Set<unknown>>, path: string): void;
    object(values: OneObjectTypes[], path: string): void;
    stringifiable(values: string[], path: string): void;
}

/* export type CBValueType =
    | {type: 'string'; values: Array<string | undefined>}
    | {type: 'integer'; values: Array<number | undefined>}
    | {type: 'number'; values: Array<number | undefined>}
    | {type: 'boolean'; values: Array<boolean | undefined>}
    | {type: 'referenceToObj'; values: Array<SHA256Hash | undefined>}
    | {type: 'referenceToId'; values: Array<SHA256IdHash | undefined>}
    | {type: 'referenceToClob'; values: Array<SHA256Hash<CLOB> | undefined>}
    | {type: 'referenceToBlob'; values: Array<SHA256Hash<BLOB> | undefined>}
    | {type: 'map'; values: Array<Map<string, unknown> | undefined>}
    | {type: 'bag'; values: Array<unknown[] | undefined>}
    | {type: 'array'; values: Array<unknown[] | undefined>}
    | {type: 'set'; values: Array<Set<unknown> | undefined>}
    | {type: 'object'; values: Array<Record<string, unknown> | undefined>}
    | {type: 'stringifiable'; values: Array<string | undefined>};

type CBType = (path: string, ...data: CBValueType[]) => void;*/

export async function iterateReferenceToObject(
    _recipeValue: ReferenceToObjValue,
    hashes: SHA256Hash[],
    path: string,
    cb: Callbacks
): Promise<void> {
    const objs = await Promise.all(hashes.map(getObject));
    const recipes = objs.map(obj => obj && getRecipe(obj.$type$));
    const types = new Set(objs.map(obj => obj.$type$));

    cb.referenceToObj(hashes, path, objs);

    if (types.size === 1) {
        await iterateObject({type: 'object', rules: recipes[0].rule}, objs, path, cb);
    }
}

export async function iterateObject(
    recipeValue: ObjectValue,
    objs: OneObjectTypes[],
    path: string,
    cb: Callbacks
): Promise<void> {
    for (const rule of recipeValue.rules) {
        const properties = objs.map(
            obj => obj && (obj as unknown as Record<string, unknown>)[rule.itemprop]
        );
        const newPath = path.concat('.', rule.itemprop);
        cb.objectProperty(properties, newPath, rule.itemprop);
        await iterateRecipeValue(rule.itemtype || {type: 'string'}, properties, newPath, cb);
    }
}

export async function iterateMap(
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
        // iterateRecipeValue(recipeValue.key, key); // Should we iterate the key?
        await iterateRecipeValue(
            recipeValue.value,
            [maps.map(m => m.get(key))],
            path.concat('.', key),
            cb
        );
    }
}

export async function iterateRecipeAndObj<T extends OneObjectTypes>(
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

export async function iterateRecipeValue(
    recipeValue: ValueType,
    values: unknown[],
    path: string,
    cb: Callbacks
): Promise<void> {
    switch (recipeValue.type) {
        case 'string':
            cb.string(values as string[], path);
            break;
        case 'integer':
            cb.integer(values as number[], path);
            break;
        case 'number':
            cb.number(values as number[], path);
            break;
        case 'boolean':
            cb.boolean(values as boolean[], path);
            break;
        case 'referenceToObj':
            await iterateReferenceToObject(recipeValue, values as SHA256Hash[], path, cb);
            break;
        case 'referenceToId':
            cb.referenceToId(values as SHA256IdHash[], path);
            break;
        case 'referenceToClob':
            cb.referenceToClob(values as Array<SHA256Hash<CLOB>>, path);
            break;
        case 'referenceToBlob':
            cb.referenceToBlob(values as Array<SHA256Hash<BLOB>>, path);
            break;
        case 'map':
            cb.map(values as Array<Map<string, unknown>>, path);
            await iterateMap(recipeValue, path, values as Array<Map<string, unknown>>, cb);
            break;
        case 'bag':
            cb.bag(values as unknown[][], path);
            break;
        case 'array':
            cb.array(values as unknown[][], path);
            break;
        case 'set':
            cb.set(values as Array<Set<unknown>>, path);
            break;
        case 'object':
            cb.object(values as OneObjectTypes[], path);
            await iterateObject(recipeValue, values as OneObjectTypes[], path, cb);
            break;
        case 'stringifiable':
            cb.stringifiable(values as string[], path);
            break;
    }
}

/* export async function iterateRecipeValueOld(
    recipeValue: ValueType,
    values: unknown[],
    path: string,
    cb: CBType
): Promise<void> {
    switch (recipeValue.type) {
        case 'string':
            cb(path, {type: 'string', values: values as Array<string | undefined>});
            break;
        case 'integer':
            cb(path, {type: 'integer', values: values as Array<number | undefined>});
            break;
        case 'number':
            cb(path, {type: 'number', values: values as Array<number | undefined>});
            break;
        case 'boolean':
            cb(path, {type: 'boolean', values: values as Array<boolean | undefined>});
            break;
        case 'referenceToObj':
            cb(path, {type: 'referenceToObj', values: values as Array<SHA256Hash | undefined>});
            await iterateReferenceToObject(
                recipeValue,
                values as Array<SHA256Hash | undefined>,
                path,
                cb
            );
            break;
        case 'referenceToId':
            cb(path, {type: 'referenceToId', values: values as Array<SHA256IdHash | undefined>});
            break;
        case 'referenceToClob':
            cb(path, {
                type: 'referenceToClob',
                values: values as Array<SHA256Hash<CLOB> | undefined>
            });
            break;
        case 'referenceToBlob':
            cb(path, {
                type: 'referenceToBlob',
                values: values as Array<SHA256Hash<BLOB> | undefined>
            });
            break;
        case 'map':
            cb(path, {type: 'map', values: values as Array<Map<string, unknown> | undefined>});
            await iterateMap(recipeValue, path, values as Array<Map<string, unknown>>, cb);
            break;
        case 'bag':
            cb(path, {type: 'bag', values: values as Array<unknown[] | undefined>});
            break;
        case 'array':
            cb(path, {type: 'array', values: values as Array<unknown[] | undefined>});
            break;
        case 'set':
            cb(path, {type: 'set', values: values as Array<Set<unknown> | undefined>});
            break;
        case 'object':
            cb(path, {
                type: 'object',
                values: values as Array<Record<string, unknown> | undefined>
            });
            await iterateObject(recipeValue, values as Array<OneObjectTypes | undefined>, path, cb);
            break;
        case 'stringifiable':
            cb(path, {type: 'stringifiable', values: values as Array<string | undefined>});
            break;
    }
}*/
