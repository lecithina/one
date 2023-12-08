import type {Transformation} from '../algos/CrdtAlgorithm.js';
import type {OneObjectTypes} from '../recipes.js';
import {iterateObjects} from './iterateObjects.js';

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

    if (obj1 === null) {
        await iterateObjects([obj2], {
            string(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.initialDiff(args.values[0])
                );
            },
            integer(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.initialDiff(args.values[0])
                );
            },
            number(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.initialDiff(args.values[0])
                );
            },
            boolean(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.initialDiff(args.values[0])
                );
            },
            referenceToObj(args, objs: OneObjectTypes[]): boolean {
                const transformations = args.crdtAlgorithm.diff(
                    {hash: args.values[0], obj: objs[0]},
                    {hash: args.values[1], obj: objs[1]}
                );
                appendDiff(args.path.concat('#', args.crdtAlgorithm.id), transformations);
                return transformations.length === 0;
            },
            referenceToId(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.initialDiff(args.values[0])
                );
            },
            referenceToClob(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.initialDiff(args.values[0])
                );
            },
            referenceToBlob(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.initialDiff(args.values[0])
                );
            },
            mapEntry(args, key): boolean {
                const transformations = args.crdtAlgorithm.initialDiff(args.values[0]);
                transformations.forEach(t => (t.key = key));
                appendDiff(args.path.concat('#', args.crdtAlgorithm.id), transformations);
                return transformations.length === 0;
            },
            bag(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.initialDiff(args.values[0])
                );
            },
            array(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.initialDiff(args.values[0])
                );
            },
            set(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.initialDiff(args.values[0])
                );
            },
            objectProperty(args, key): boolean {
                const transformations = args.crdtAlgorithm.initialDiff(args.values[0]);
                transformations.forEach(t => (t.key = key));
                appendDiff(args.path.concat('#', args.crdtAlgorithm.id), transformations);
                return transformations.length === 0;
            },
            stringifiable(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.initialDiff(args.values[0])
                );
            }
        });
    } else {
        await iterateObjects([obj1, obj2], {
            string(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.diff(args.values[0], args.values[1])
                );
            },
            integer(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.diff(args.values[0], args.values[1])
                );
            },
            number(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.diff(args.values[0], args.values[1])
                );
            },
            boolean(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.diff(args.values[0], args.values[1])
                );
            },
            referenceToObj(args, objs: OneObjectTypes[]): boolean {
                const transformations = args.crdtAlgorithm.diff(
                    {hash: args.values[0], obj: objs[0]},
                    {hash: args.values[1], obj: objs[1]}
                );
                appendDiff(args.path.concat('#', args.crdtAlgorithm.id), transformations);
                return transformations.length === 0;
            },
            referenceToId(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.diff(args.values[0], args.values[1])
                );
            },
            referenceToClob(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.diff(args.values[0], args.values[1])
                );
            },
            referenceToBlob(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.diff(args.values[0], args.values[1])
                );
            },
            mapEntry(args, key): boolean {
                const transformations = args.crdtAlgorithm.diff(args.values[0], args.values[1]);
                transformations.forEach(t => (t.key = key));
                appendDiff(args.path.concat('#', args.crdtAlgorithm.id), transformations);
                return transformations.length === 0;
            },
            bag(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.diff(args.values[0], args.values[1])
                );
            },
            array(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.diff(args.values[0], args.values[1])
                );
            },
            set(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.diff(args.values[0], args.values[1])
                );
            },
            objectProperty(args, key): boolean {
                const transformations = args.crdtAlgorithm.diff(args.values[0], args.values[1]);
                transformations.forEach(t => (t.key = key));
                appendDiff(args.path.concat('#', args.crdtAlgorithm.id), transformations);
                return transformations.length === 0;
            },
            stringifiable(args): void {
                appendDiff(
                    args.path.concat('#', args.crdtAlgorithm.id),
                    args.crdtAlgorithm.diff(args.values[0], args.values[1])
                );
            }
        });
    }

    return diffMap;
}
