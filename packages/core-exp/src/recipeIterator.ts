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

type CBValueType =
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

type CBType = (path: string, ...data: CBValueType[]) => void;

export async function iterateReferenceToObject(
    _recipeValue: ReferenceToObjValue,
    path: string,
    hashes: Array<SHA256Hash | undefined>,
    cb: CBType
): Promise<void> {
    const objs = await Promise.all(
        hashes.map(hash => {
            return hash && getObject(hash);
        })
    );
    const recipes = objs.map(obj => obj && getRecipe(obj.$type$));

    const types = new Set();
    let isOneObjUndefined = false;

    for (const obj of objs) {
        if (obj === undefined) {
            isOneObjUndefined = true;
        } else {
            types.add(obj.$type$);
        }
    }

    if (!isOneObjUndefined && types.size === 1) {
        const recipe = recipes[0];

        if (recipe) {
            await iterateObject({type: 'object', rules: recipe.rule}, path, objs, cb);
        }
    }
}

export async function iterateObject(
    recipeValue: ObjectValue,
    path: string,
    objs: Array<OneObjectTypes | undefined>,
    cb: CBType
): Promise<void> {
    for (const rule of recipeValue.rules) {
        await iterateRecipeValue(
            rule.itemtype || {type: 'string'},
            path.concat('.', rule.itemprop),
            objs.map(obj => obj && (obj as unknown as Record<string, unknown>)[rule.itemprop]),
            cb
        );
    }
}

export async function iterateMap(
    recipeValue: MapValue,
    path: string,
    maps: Array<Map<string, unknown>>,
    cb: CBType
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
            path.concat('.', key),
            [maps.map(m => m.get(key))],
            cb
        );
    }
}

export async function iterateRecipeValue(
    recipeValue: ValueType,
    path: string,
    values: unknown[],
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
                path,
                values as Array<SHA256Hash | undefined>,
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
            await iterateObject(recipeValue, path, values as Array<OneObjectTypes | undefined>, cb);
            break;
        case 'stringifiable':
            cb(path, {type: 'stringifiable', values: values as Array<string | undefined>});
            break;
    }
}
