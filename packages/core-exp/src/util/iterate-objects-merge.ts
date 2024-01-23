/* eslint-disable no-console,no-await-in-loop */
import type {OneVersionedObjectInterfaces} from '@OneObjectInterfaces';
import type {CrdtAlgorithm, Transformation} from '../algos/CrdtAlgorithm.js';
import {getCrdtAlgorithmOrDefault} from '../algos/CrdtAlgorithmRegistry.js';
import {getRecipe, isVersionedObject, resolveRuleInheritance} from '../object-recipes.js';
import type {
    BLOB,
    CLOB,
    MapValue,
    ObjectValue,
    OneObjectTypeNames,
    OneObjectTypes,
    OneVersionedObjectTypeNames,
    ReferenceToObjValue,
    ValueType
} from '../recipes.js';
import {storeUnversionedObject} from '../storage-unversioned-objects.js';
import type {VersionedObjectResult} from '../storage-versioned-objects.js';
import {storeVersionedObject} from '../storage-versioned-objects.js';
import type {SHA256Hash, SHA256IdHash} from './type-checks.js';
import type {ChildVersionTree} from './VersionTree.js';
import type {VersionTree} from './VersionTree.js';

/**
 * Arguments that all callbacks receive.
 */
export interface StdArgs<T> {
    path: string;
    tree: ChildVersionTree<T, Transformation[]>;
    crdtAlgorithm: CrdtAlgorithm;
}

export type ReferenceToObjectMergeResult =
    | {action: 'set'; value: SHA256Hash}
    | {action: 'iterate'; tree: VersionTree; type: OneObjectTypeNames};

export type OptionalValueMergeResult =
    | {action: 'set'; value: unknown}
    | {action: 'delete'}
    | {action: 'iterate'; tree: VersionTree};

/**
 * Interface that must be implemented by the caller of iterateObjectsMerge.
 */
export interface MergeCallbacks {
    string(args: StdArgs<string>): string;
    integer(args: StdArgs<number>): number;
    number(args: StdArgs<number>): number;
    boolean(args: StdArgs<boolean>): boolean;
    referenceToObj(args: StdArgs<SHA256Hash>): ReferenceToObjectMergeResult;
    referenceToId(args: StdArgs<SHA256IdHash>): SHA256IdHash;
    referenceToClob(args: StdArgs<SHA256Hash<CLOB>>): SHA256Hash<CLOB>;
    referenceToBlob(args: StdArgs<SHA256Hash<BLOB>>): SHA256Hash<BLOB>;
    mapEntry(args: StdArgs<unknown>): OptionalValueMergeResult;
    bag(args: StdArgs<unknown[]>): unknown[];
    array(args: StdArgs<unknown[]>): unknown[];
    set(args: StdArgs<Set<unknown>>): Set<unknown>;
    objectProperty(args: StdArgs<unknown>): OptionalValueMergeResult;
    stringifiable(args: StdArgs<string>): string;
}

export async function iterateObjectsMerge<T extends OneVersionedObjectTypeNames>(
    type: T,
    tree: VersionTree,
    cb: MergeCallbacks
): Promise<VersionedObjectResult<OneVersionedObjectInterfaces[T]>> {
    const recipe = getRecipe(type);
    const newObj = {
        ...(await iterateObjectMerge({type: 'object', rules: recipe.rule}, '', cb, {
            crdtConfig: recipe.crdtConfig || new Map(),
            tree
        })),
        $type$: type
    } as OneVersionedObjectInterfaces[T];

    // console.log('MERGERESULT', newObj);

    // TODO: we should not write the version map.
    return storeVersionedObject(newObj);
}

// ######## Private API ########

interface Params {
    crdtConfig: Map<string, string>;
    tree: VersionTree;
}

async function iterateRecipeValueMerge(
    recipeValue: ValueType,
    path: string,
    cb: MergeCallbacks,
    params: Params
): Promise<unknown> {
    const crdtAlgorithm = getCrdtAlgorithmOrDefault(params.crdtConfig.get(path), recipeValue.type);

    const cbArgs = {
        path,
        tree: await params.tree.createTreeForSubPath(`${path}#${crdtAlgorithm.id}`),
        crdtAlgorithm
    };

    switch (recipeValue.type) {
        case 'string':
            return cb.string(cbArgs as StdArgs<string>);
        case 'integer':
            return cb.integer(cbArgs as StdArgs<number>);
        case 'number':
            return cb.number(cbArgs as StdArgs<number>);
        case 'boolean':
            return cb.boolean(cbArgs as StdArgs<boolean>);
        case 'referenceToObj':
            return iterateReferenceToObjectMerge(recipeValue, path, cb, params);
        case 'referenceToId':
            return cb.referenceToId(cbArgs as StdArgs<SHA256IdHash>);
        case 'referenceToClob':
            return cb.referenceToClob(cbArgs as StdArgs<SHA256Hash<CLOB>>);
        case 'referenceToBlob':
            return cb.referenceToBlob(cbArgs as StdArgs<SHA256Hash<BLOB>>);
        case 'map':
            return iterateMapMerge(recipeValue, path, cb, params);
        case 'bag':
            return cb.bag(cbArgs as StdArgs<unknown[]>);
        case 'array':
            return cb.array(cbArgs as StdArgs<unknown[]>);
        case 'set':
            return cb.set(cbArgs as StdArgs<Set<unknown>>);
        case 'object':
            return iterateObjectMerge(recipeValue, path, cb, params);
        case 'stringifiable':
            return cb.stringifiable(cbArgs as StdArgs<string>);
        default:
            throw new Error('Found unexpected ValueType!');
    }
}

async function iterateReferenceToObjectMerge(
    _recipeValue: ReferenceToObjValue,
    path: string,
    cb: MergeCallbacks,
    params: Params
): Promise<SHA256Hash> {
    const crdtAlgorithm = getCrdtAlgorithmOrDefault(params.crdtConfig.get(path), 'referenceToObj');

    const result = cb.referenceToObj({
        path,
        tree: await params.tree.createTreeForSubPath(`${path}#${crdtAlgorithm.id}`, false),
        crdtAlgorithm
    });

    if (result.action === 'set') {
        return result.value;
    } else {
        const newObj = {
            ...(await iterateObjectMerge(
                {type: 'object', rules: getRecipe(result.type).rule},
                path,
                cb,
                {
                    crdtConfig: params.crdtConfig,
                    tree: result.tree
                }
            )),
            $type$: result.type
        } as OneObjectTypes;

        if (isVersionedObject(newObj)) {
            // TODO: This should not write to the version map
            return (await storeVersionedObject(newObj)).hash;
        } else {
            return (await storeUnversionedObject(newObj)).hash;
        }
    }
}

async function iterateObjectMerge(
    recipeValue: ObjectValue,
    path: string,
    cb: MergeCallbacks,
    params: Params
): Promise<Record<string, unknown>> {
    const crdtAlgorithm = getCrdtAlgorithmOrDefault(params.crdtConfig.get(path), 'object');
    const childTree = await params.tree.createTreeForSubPath<Record<string, unknown>>(
        `${path}#${crdtAlgorithm.id}`
    );
    const resultObj: Record<string, unknown> = {
        ...(childTree.commonHistoryNode.type === 'empty' ? {} : childTree.commonHistoryNode.data)
    };
    const changedProps = new Set<string>(
        params.tree.getChangedSubPaths(path, true).map(p => p.split('.')[0])
    );

    for (const rawRule of recipeValue.rules) {
        const rule = resolveRuleInheritance(rawRule);

        // Skip children that have no changes
        if (!changedProps.has(rule.itemprop)) {
            continue;
        }

        const subPath = path === '' ? rule.itemprop : path.concat('.', rule.itemprop);

        const crdtAlgorithmProp = getCrdtAlgorithmOrDefault(
            params.crdtConfig.get(subPath),
            'objectProperty'
        );

        const result: OptionalValueMergeResult = rule.optional
            ? cb.objectProperty({
                  path: subPath,
                  tree: await params.tree.createTreeForSubPath(
                      `${subPath}#${crdtAlgorithmProp.id}`,
                      false
                  ),
                  crdtAlgorithm: crdtAlgorithmProp
              })
            : {
                  action: 'iterate',
                  tree: params.tree
              };

        if (result.action === 'set') {
            resultObj[rule.itemprop] = result.value;
        } else if (result.action === 'delete') {
            delete resultObj[rule.itemprop];
        } else {
            resultObj[rule.itemprop] = await iterateRecipeValueMerge(
                rule.itemtype || {type: 'string'},
                subPath,
                cb,
                {
                    crdtConfig: params.crdtConfig,
                    tree: result.tree
                }
            );
        }
    }

    return resultObj;
}

async function iterateMapMerge(
    recipeValue: MapValue,
    path: string,
    cb: MergeCallbacks,
    params: Params
): Promise<Map<string, unknown>> {
    const crdtAlgorithm = getCrdtAlgorithmOrDefault(params.crdtConfig.get(path), 'map');
    const childTree = await params.tree.createTreeForSubPath<Map<string, unknown>>(
        `${path}#${crdtAlgorithm.id}`
    );
    const resultMap =
        childTree.commonHistoryNode.type === 'empty'
            ? new Map<string, unknown>()
            : new Map(childTree.commonHistoryNode.data);
    const changedKeys = new Set<string>(
        params.tree.getChangedSubPaths(path, true).map(p => p.split('.')[0])
    );

    for (const key of changedKeys) {
        // Skip children that have no changes
        if (!changedKeys.has(key)) {
            continue;
        }

        const subPath = path === '' ? key : path.concat('.', key);

        const crdtAlgorithmElem = getCrdtAlgorithmOrDefault(
            params.crdtConfig.get(subPath),
            'mapEntry'
        );

        const result = cb.mapEntry({
            path: subPath,
            tree: await params.tree.createTreeForSubPath(`${subPath}#${crdtAlgorithmElem.id}`),
            crdtAlgorithm: crdtAlgorithmElem
        });

        if (result.action === 'set') {
            resultMap.set(key, result.value);
        } else if (result.action === 'delete') {
            resultMap.delete(key);
        } else {
            resultMap.set(
                key,
                await iterateRecipeValueMerge(recipeValue.value, subPath, cb, {
                    crdtConfig: params.crdtConfig,
                    tree: result.tree
                })
            );
        }
    }

    return resultMap;
}

// callback(history, baum): value
