import {
    isOptionalValueCrdtAlgorithm,
    isReferenceToObjectCrdtAlgorithm,
    isStandardCrdtAlgorithm
} from '../algos/CrdtAlgorithm.js';
import type {
    Transformation,
    CrdtAlgorithm,
    CrdtAlgorithmStandard,
    CrdtAlgorithmOptionalValue,
    CrdtAlgorithmReferenceToObject
} from '../algos/CrdtAlgorithm.js';
import type {OneObjectTypes} from '../recipes.js';
import {makeSparseArray, sparseMap} from './array.js';
import type {IterationStrategy} from './iterate-objects.js';
import {iterateObjects} from './iterate-objects.js';

/**
 * Calculates the difference of two objects expressed as transofrmations of children.
 *
 * @param {T} obj1
 * @param {T} obj2
 * @returns {Promise<Map<string, Transformation[]>>}
 */
export async function diffObjects<T extends OneObjectTypes>(
    obj1: T | null,
    obj2: T
): Promise<Map<string, Transformation[]>> {
    const diffMap = new Map<string, Transformation[]>();

    function appendDiff(k: string, v: Transformation[]): void {
        if (v.length === 0) {
            return;
        }

        const value = diffMap.get(k);

        if (value === undefined) {
            diffMap.set(k, [...v]);
        } else {
            value.push(...v);
        }
    }

    function diffStandard(
        crdtAlgorithm: CrdtAlgorithm,
        values: Array<Parameters<CrdtAlgorithmStandard['diff']>[0]>,
        path: string
    ): IterationStrategy {
        if (!isStandardCrdtAlgorithm(crdtAlgorithm)) {
            throw new Error(`Expected standard crdt algorithm, got ${crdtAlgorithm.algoType}`);
        }

        appendDiff(
            path.concat('#', crdtAlgorithm.id),
            0 in values
                ? crdtAlgorithm.diff(values[0], values[1])
                : crdtAlgorithm.initialDiff(values[1])
        );

        return 'off';
    }

    function diffOptionalValue(
        crdtAlgorithm: CrdtAlgorithm,
        values: Array<Parameters<CrdtAlgorithmOptionalValue['diff']>[1]>,
        path: string,
        key: string
    ): IterationStrategy {
        if (!isOptionalValueCrdtAlgorithm(crdtAlgorithm)) {
            throw new Error(
                `Expected optional value crdt algorithm, got ${crdtAlgorithm.algoType}`
            );
        }

        appendDiff(
            path.concat('#', crdtAlgorithm.id),
            0 in values
                ? crdtAlgorithm.diff(values[0], values[1], key)
                : crdtAlgorithm.initialDiff(values[1], key)
        );

        if (values[1] === undefined) {
            return 'off';
        } else {
            return 'parallel';
        }
    }

    function diffReference(
        crdtAlgorithm: CrdtAlgorithm,
        values: Array<Parameters<CrdtAlgorithmReferenceToObject['diff']>[0]>,
        path: string
    ): void {
        if (!isReferenceToObjectCrdtAlgorithm(crdtAlgorithm)) {
            throw new Error(`Expected reference crdt algorithm, got ${crdtAlgorithm.algoType}`);
        }

        appendDiff(
            path.concat('#', crdtAlgorithm.id),
            0 in values
                ? crdtAlgorithm.diff(values[0], values[1])
                : crdtAlgorithm.initialDiff(values[1])
        );
    }

    await iterateObjects(
        obj1 === null ? makeSparseArray([[1, obj2]]) : [obj1, obj2],
        {
            string(args) {
                diffStandard(args.crdtAlgorithm, args.values, args.path);
            },
            integer(args) {
                diffStandard(args.crdtAlgorithm, args.values, args.path);
            },
            number(args) {
                diffStandard(args.crdtAlgorithm, args.values, args.path);
            },
            boolean(args) {
                diffStandard(args.crdtAlgorithm, args.values, args.path);
            },
            referenceToObj(args) {
                if (args.crdtAlgorithm.algoType === 'Standard') {
                    diffStandard(args.crdtAlgorithm, args.values, args.path);
                } else if (args.crdtAlgorithm.algoType === 'ReferenceToObject') {
                    if (args.objs === undefined) {
                        throw new Error('Objs is undefined');
                    }

                    const o = args.objs;

                    diffReference(
                        args.crdtAlgorithm,
                        sparseMap(args.values, (hash, i) => ({hash, obj: o[i]})),
                        args.path
                    );
                } else {
                    throw new Error(
                        `Expected reference or standard crdt algorithm, got ${args.crdtAlgorithm.algoType}`
                    );
                }
            },
            referenceToId(args) {
                if (args.crdtAlgorithm.algoType === 'Standard') {
                    diffStandard(args.crdtAlgorithm, args.values, args.path);
                } else if (args.crdtAlgorithm.algoType === 'ReferenceToObject') {
                    if (args.objs === undefined) {
                        throw new Error('Objs is undefined');
                    }

                    const o = args.objs;

                    diffReference(
                        args.crdtAlgorithm,
                        sparseMap(args.values, (hash, i) => ({hash, obj: o[i]})),
                        args.path
                    );
                } else {
                    throw new Error(
                        `Expected reference or standard crdt algorithm, got ${args.crdtAlgorithm.algoType}`
                    );
                }
            },
            referenceToClob(args) {
                diffStandard(args.crdtAlgorithm, args.values, args.path);
            },
            referenceToBlob(args) {
                diffStandard(args.crdtAlgorithm, args.values, args.path);
            },
            mapEntry(args) {
                return diffOptionalValue(args.crdtAlgorithm, args.values, args.path, args.key);
            },
            bag(args) {
                diffStandard(args.crdtAlgorithm, args.values, args.path);
                return 'off';
            },
            array(args) {
                diffStandard(args.crdtAlgorithm, args.values, args.path);
                return 'off';
            },
            set(args) {
                diffStandard(args.crdtAlgorithm, args.values, args.path);
                return 'off';
            },
            objectProperty(args) {
                if (args.optional) {
                    return diffOptionalValue(
                        args.crdtAlgorithm,
                        args.values,
                        args.path,
                        args.propertyName
                    );
                } else {
                    return 'parallel';
                }
            },
            stringifiable(args): void {
                diffStandard(args.crdtAlgorithm, args.values, args.path);
            }
        },
        {iterateChildObjects: true, iterateChildIdObjects: false}
    );

    return diffMap;
}
