/* eslint-disable no-console */
import {getRecipe, isVersionedObject} from '../object-recipes.js';
import type {
    BLOB,
    CLOB,
    MapValue,
    ObjectValue,
    OneObjectTypes,
    ReferenceToObjValue,
    ValueType
} from '../recipes.js';
import {getObject, storeUnversionedObject} from '../storage-unversioned-objects.js';
import {storeVersionedObject} from '../storage-versioned-objects.js';
import type {SHA256Hash, SHA256IdHash} from './type-checks.js';

export interface MergeCallbacks {
    optionalProperty(
        value: unknown,
        path: string,
        tree: number
    ): Promise<{
        clearValue: boolean;
        newTree: number;
    }>;
}

export type CBValueType2 = {tree: number} & (
    | {type: 'string'; value: string}
    | {type: 'integer'; value: number}
    | {type: 'number'; value: number}
    | {type: 'boolean'; value: boolean}
    | {type: 'referenceToObj'; value: SHA256Hash}
    | {type: 'referenceToId'; value: SHA256IdHash}
    | {type: 'referenceToClob'; value: SHA256Hash<CLOB>}
    | {type: 'referenceToBlob'; value: SHA256Hash<BLOB>}
    | {type: 'map'; value: Map<string, unknown>}
    | {type: 'bag'; value: unknown[]}
    | {type: 'array'; value: unknown[]}
    | {type: 'set'; value: Set<unknown>}
    | {type: 'object'; value: Record<string, unknown>}
    | {type: 'optionalProperty'; value: unknown}
    | {type: 'stringifiable'; value: string}
);

export interface ValueTypeMap {
    string: string;
    integer: number;
    number: number;
    boolean: boolean;
    referenceToObj: SHA256Hash;
    referenceToId: SHA256IdHash;
    referenceToClob: SHA256Hash<CLOB>;
    referenceToBlob: SHA256Hash<BLOB>;
    map: Map<string, unknown>;
    bag: unknown[];
    array: unknown[];
    set: Set<unknown>;
    object: Record<string, unknown>;
    optionalProperty: unknown;
    stringifiable: string;
}

export type ReturnValueTypeMap = Omit<
    {
        [key in keyof ValueTypeMap]: ValueTypeMap[key];
    },
    'optionalProperty'
> & {
    optionalProperty: {
        clearValue: boolean;
        newTree: number;
    };
};

export type ValueOf<T> = T[keyof T];

export type CBValueTypes = {
    [key in keyof ValueTypeMap]: {
        type: key;
        value: ValueTypeMap[key];
        path: string;
        tree: number;
    };
};

export type CBValueType = ValueOf<CBValueTypes>;

export type CBType<T extends keyof ValueTypeMap = keyof ValueTypeMap> = (
    arg: CBValueTypes[T]
) => Promise<ReturnValueTypeMap[T]>;
export type CBType2<T extends CBValueType> = (arg: T) => Promise<ReturnValueTypeMap[T['type']]>;

export async function iterateReferenceToObjectMerge(
    _recipeValue: ReferenceToObjValue,
    hash: SHA256Hash,
    path: string,
    tree: number,
    cb: MergeCallbacks
): Promise<SHA256Hash> {
    const obj = await getObject(hash);
    const recipe = getRecipe(obj.$type$);
    const newObj = {
        ...(await iterateObjectMerge({type: 'object', rules: recipe.rule}, obj, path, tree, cb)),
        $type$: obj.$type$
    } as OneObjectTypes;

    if (isVersionedObject(newObj)) {
        return (await storeVersionedObject(newObj)).hash;
    } else {
        return (await storeUnversionedObject(newObj)).hash;
    }
}

export async function iterateObjectMerge(
    recipeValue: ObjectValue,
    obj: OneObjectTypes,
    path: string,
    tree: number,
    cb: MergeCallbacks
): Promise<OneObjectTypes> {
    const object = obj as unknown as Record<string, unknown>;
    const resultObj: Record<string, unknown> = {};

    for (const rule of recipeValue.rules) {
        const subpath = path.concat('.', rule.itemprop);

        console.log('RULE', subpath, rule);

        if (rule.optional) {
            // eslint-disable-next-line no-await-in-loop
            const value = await cb.optionalProperty(object[rule.itemprop], subpath, tree);
            console.log('RULE', subpath, 'CLEAR', value);

            if (value.clearValue) {
                continue;
            }
        }

        // eslint-disable-next-line no-await-in-loop
        resultObj[rule.itemprop] = await iterateRecipeValueMerge(
            rule.itemtype || {type: 'string'},
            object[rule.itemprop],
            subpath,
            tree,
            cb
        );
    }

    return resultObj as unknown as OneObjectTypes;
}

export async function iterateMapMerge(
    recipeValue: MapValue,
    map: Map<string, unknown>,
    path: string,
    tree: number,
    cb: MergeCallbacks
): Promise<Map<string, unknown>> {
    const resultMap = new Map<string, unknown>();

    for (const [key, value] of map.entries()) {
        const subpath = path.concat('.', key);

        // eslint-disable-next-line no-await-in-loop
        const v = await cb.optionalProperty(value, subpath, tree);

        if (!v.clearValue) {
            resultMap.set(key, value);
            continue;
        }

        // iterateRecipeValue(recipeValue.key, key); // Should we iterate the key?
        // eslint-disable-next-line no-await-in-loop
        await iterateRecipeValueMerge(recipeValue.value, value, subpath, tree, cb);
    }

    return resultMap;
}

export async function iterateRecipeAndObjMerge<T extends OneObjectTypes>(
    obj: T,
    cb: MergeCallbacks
): Promise<T> {
    const recipe = getRecipe(obj.$type$);
    const newObj = {
        ...(await iterateObjectMerge({type: 'object', rules: recipe.rule}, obj, '', 0, cb)),
        $type$: obj.$type$
    } as OneObjectTypes;

    console.log('NEWOBJ', newObj);

    if (isVersionedObject(newObj)) {
        (await storeVersionedObject(newObj)).hash;
    } else {
        (await storeUnversionedObject(newObj)).hash;
    }

    return newObj as T;
}

export async function iterateRecipeValueMerge<ValueT extends ValueType>(
    recipeValue: ValueT,
    value: unknown,
    path: string,
    tree: number,
    cb: MergeCallbacks
): Promise<ValueT['type']> {
    switch (recipeValue.type) {
        case 'string':
            // await cb({type: 'string', value: value as string, path, tree: 0});
            break;
        case 'integer':
            // await cb({type: 'integer', value: value as number, path, tree: 0});
            break;
        case 'number':
            // await cb({type: 'number', value: value as number, path, tree: 0});
            break;
        case 'boolean':
            // await cb({type: 'boolean', value: value as boolean, path, tree: 0});
            break;
        case 'referenceToObj':
            // await cb({type: 'referenceToObj', value: value as SHA256Hash, path, tree: 0});
            await iterateReferenceToObjectMerge(recipeValue, value as SHA256Hash, path, tree, cb);
            break;
        case 'referenceToId':
            // await cb({type: 'referenceToId', value: value as SHA256IdHash, path, tree: 0});
            break;
        case 'referenceToClob':
            // await cb({type: 'referenceToClob', value: value as SHA256Hash<CLOB>, path, tree: 0});
            break;
        case 'referenceToBlob':
            // await cb({type: 'referenceToBlob', value: value as SHA256Hash<BLOB>, path, tree: 0});
            break;
        case 'map':
            // await cb({type: 'map', value: value as Map<string, unknown>, path, tree: 0});
            return iterateMapMerge(
                recipeValue,
                value as Map<string, unknown>,
                path,
                tree,
                cb
            ) as unknown as ValueT['type'];
        case 'bag':
            // await cb({type: 'bag', value: value as unknown[], path, tree: 0});
            break;
        case 'array':
            // await cb({type: 'array', value: value as unknown[], path, tree: 0});
            break;
        case 'set':
            // await cb({type: 'set', value: value as Set<unknown>, path, tree: 0});
            break;
        case 'object':
            // await cb({type: 'object', value: value as Record<string, unknown>, path, tree: 0});
            return iterateObjectMerge(
                recipeValue,
                value as OneObjectTypes,
                path,
                tree,
                cb
            ) as unknown as ValueT['type'];
        case 'stringifiable':
            // await cb({type: 'stringifiable', value: value as string, path, tree: 0});
            break;
    }

    return value as ValueT['type'];
}

// callback(history, baum): value
