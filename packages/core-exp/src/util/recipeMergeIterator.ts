/* eslint-disable no-console */
import type {CrdtAlgorithm, Transformation} from '../algos/CrdtAlgorithm.js';
import {getCrdtAlgorithmOrDefault} from '../algos/CrdtAlgorithmRegistry.js';
import {getRecipe, isVersionedObject} from '../object-recipes.js';
import type {
    BLOB,
    CLOB,
    MapValue,
    ObjectValue,
    OneObjectTypes,
    OneVersionedObjectTypes,
    ReferenceToObjValue,
    ValueType
} from '../recipes.js';
import {getObject, storeUnversionedObject} from '../storage-unversioned-objects.js';
import {storeVersionedObject} from '../storage-versioned-objects.js';
import type {SHA256Hash, SHA256IdHash} from './type-checks.js';

/**
 * Arguments that all callbacks receive.
 */
export interface StdArgs<T> {
    values: T;
    path: string;
    tree: Map<string, Transformation[]>;
    crdtAlgorithm: CrdtAlgorithm;
}

/**
 * Interface that must be implemented by the caller of iterateObjectsMerge.
 */
export interface MergeCallbacks {
    string(args: StdArgs<string[]>): string;
    integer(args: StdArgs<number[]>): number;
    number(args: StdArgs<number[]>): number;
    boolean(args: StdArgs<boolean[]>): boolean;
    referenceToObj(args: StdArgs<SHA256Hash[]>, objs: OneObjectTypes[]): SHA256Hash | undefined;
    referenceToId(args: StdArgs<SHA256IdHash[]>): SHA256IdHash;
    referenceToClob(args: StdArgs<Array<SHA256Hash<CLOB>>>): SHA256Hash<CLOB>;
    referenceToBlob(args: StdArgs<Array<SHA256Hash<BLOB>>>): SHA256Hash<BLOB>;
    // map(args: StdArgs<Array<Map<string, unknown>>>): void;
    mapEntry(args: StdArgs<unknown[]>, key: string): unknown;
    bag(args: StdArgs<unknown[][]>): unknown[];
    array(args: StdArgs<unknown[][]>): unknown[];
    set(args: StdArgs<Array<Set<unknown>>>): Set<unknown>;
    // object(args: StdArgs<OneObjectTypes[]>): void;
    objectProperty(args: StdArgs<unknown[]>, propertyName: string): boolean;
    stringifiable(args: StdArgs<string[]>): string;
}

export async function iterateObjectsMerge<T extends OneVersionedObjectTypes>(
    objs: T[],
    tree: Map<string, Transformation[]>,
    cb: MergeCallbacks
): Promise<T> {
    for (const obj of objs) {
        if (obj.$type$ !== objs[0].$type$) {
            throw new Error('All objects passed to iterateRecipeAndObj need to be of same type');
        }
    }

    const recipe = getRecipe(objs[0].$type$);
    const newObj = {
        ...(await iterateObjectMerge(
            {type: 'object', rules: recipe.rule},
            objs as Array<Record<string, unknown>>,
            '',
            cb,
            {
                crdtConfig: recipe.crdtConfig || new Map(),
                tree
            }
        )),
        $type$: objs[0].$type$
    } as OneObjectTypes;

    console.log('NEWOBJ', newObj);

    if (isVersionedObject(newObj)) {
        // TODO: we should not write the version map.
        (await storeVersionedObject(newObj)).hash;
    } else {
        (await storeUnversionedObject(newObj)).hash;
    }

    return newObj as T;
}

// ######## Private API ########

interface Params {
    crdtConfig: Map<string, string>;
    tree: Map<string, Transformation[]>;
}

async function iterateRecipeValueMerge(
    recipeValue: ValueType,
    values: unknown[],
    path: string,
    cb: MergeCallbacks,
    params: Params
): Promise<unknown> {
    const cbArgs = {
        values: values,
        path,
        tree: params.tree,
        crdtAlgorithm: getCrdtAlgorithmOrDefault(params.crdtConfig.get(path), recipeValue.type)
    };

    switch (recipeValue.type) {
        case 'string':
            return cb.string(cbArgs as StdArgs<string[]>);
        case 'integer':
            return cb.integer(cbArgs as StdArgs<number[]>);
        case 'number':
            return cb.number(cbArgs as StdArgs<number[]>);
        case 'boolean':
            return cb.boolean(cbArgs as StdArgs<boolean[]>);
        case 'referenceToObj':
            return await iterateReferenceToObjectMerge(
                recipeValue,
                values as SHA256Hash[],
                path,
                cb,
                params
            );
        case 'referenceToId':
            return cb.referenceToId(cbArgs as StdArgs<SHA256IdHash[]>);
        case 'referenceToClob':
            return cb.referenceToClob(cbArgs as StdArgs<Array<SHA256Hash<CLOB>>>);
        case 'referenceToBlob':
            return cb.referenceToBlob(cbArgs as StdArgs<Array<SHA256Hash<BLOB>>>);
        case 'map':
            return iterateMapMerge(
                recipeValue,
                values as Array<Map<string, unknown>>,
                path,
                cb,
                params
            );
        case 'bag':
            return cb.bag(cbArgs as StdArgs<unknown[][]>);
        case 'array':
            return cb.array(cbArgs as StdArgs<unknown[][]>);
        case 'set':
            return cb.set(cbArgs as StdArgs<Array<Set<unknown>>>);
        case 'object':
            return iterateObjectMerge(
                recipeValue,
                values as Array<Record<string, unknown>>,
                path,
                cb,
                params
            );
        case 'stringifiable':
            return cb.stringifiable(cbArgs as StdArgs<string[]>);
        default:
            throw new Error('Found unexpected ValueType!');
    }
}

async function iterateReferenceToObjectMerge(
    _recipeValue: ReferenceToObjValue,
    hashes: SHA256Hash[],
    path: string,
    cb: MergeCallbacks,
    params: Params
): Promise<SHA256Hash> {
    const objs = await Promise.all(hashes.map(getObject));
    const recipes = objs.map(obj => obj && getRecipe(obj.$type$));

    const value = cb.referenceToObj(
        {
            values: hashes,
            path,
            tree: params.tree,
            crdtAlgorithm: getCrdtAlgorithmOrDefault(params.crdtConfig.get(path), 'referenceToObj')
        },
        objs
    );

    if (value) {
        return value;
    }

    const newObj = {
        ...(await iterateObjectMerge(
            {type: 'object', rules: recipes[0].rule},
            objs as unknown as Array<Record<string, unknown>>,
            path,
            cb,
            params
        )),
        $type$: objs[0].$type$
    } as OneObjectTypes;

    if (isVersionedObject(newObj)) {
        return (await storeVersionedObject(newObj)).hash;
    } else {
        return (await storeUnversionedObject(newObj)).hash;
    }
}

async function iterateObjectMerge(
    recipeValue: ObjectValue,
    objs: Array<Record<string, unknown>>,
    path: string,
    cb: MergeCallbacks,
    params: Params
): Promise<Record<string, unknown>> {
    const resultObj: Record<string, unknown> = {};

    for (const rule of recipeValue.rules) {
        const properties = objs.map(
            obj => obj && (obj as unknown as Record<string, unknown>)[rule.itemprop]
        );

        // if (rule.optional) {
        const iterate = cb.objectProperty(
            {
                values: properties,
                path,
                tree: params.tree,
                crdtAlgorithm: getCrdtAlgorithmOrDefault(params.crdtConfig.get(path), 'object')
            },
            rule.itemprop
        );

        if (iterate) {
            // eslint-disable-next-line no-await-in-loop
            resultObj[rule.itemprop] = await iterateRecipeValueMerge(
                rule.itemtype || {type: 'string'},
                properties,
                path.concat('.', rule.itemprop),
                cb,
                params
            );
        }
    }

    return resultObj;
}

async function iterateMapMerge(
    recipeValue: MapValue,
    maps: Array<Map<string, unknown>>,
    path: string,
    cb: MergeCallbacks,
    params: Params
): Promise<Map<string, unknown>> {
    const resultMap = new Map<string, unknown>();
    const keys = new Set<string>();

    // Get union of all keys of all maps
    for (const map of maps) {
        for (const [key] of map) {
            keys.add(key);
        }
    }

    for (const key of keys) {
        const values = [maps.map(m => m.get(key))];

        const iterate = cb.mapEntry(
            {
                values,
                path,
                tree: params.tree,
                crdtAlgorithm: getCrdtAlgorithmOrDefault(params.crdtConfig.get(path), 'map')
            },
            key
        );

        if (iterate) {
            // eslint-disable-next-line no-await-in-loop
            resultMap.set(
                key,
                // eslint-disable-next-line no-await-in-loop
                await iterateRecipeValueMerge(
                    recipeValue.value,
                    [maps.map(m => m.get(key))],
                    path.concat('.', key),
                    cb,
                    params
                )
            );
        }
    }

    return resultMap;
}

// callback(history, baum): value
