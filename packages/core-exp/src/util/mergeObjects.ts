import type {OneVersionedObjectInterfaces} from '@OneObjectInterfaces';
import type {
    BLOB,
    CLOB,
    OneObjectTypeNames,
    OneVersionedObjectTypeNames,
    VersionNode
} from '../recipes.js';
import type {VersionedObjectResult} from '../storage-versioned-objects.js';
import {iterateObjectsMerge} from './iterate-objects-merge.js';
import type {SHA256Hash, SHA256IdHash} from './type-checks.js';
import {VersionTree} from './VersionTree.js';

export async function mergeObjects<T extends OneVersionedObjectTypeNames>(
    firstNodeHash: SHA256Hash<VersionNode>,
    secondNodeHash: SHA256Hash<VersionNode>,
    type: T
): Promise<VersionedObjectResult<OneVersionedObjectInterfaces[T]>> {
    const tree = await VersionTree.constructVersionTreeUntilCommonHistory(
        firstNodeHash,
        secondNodeHash
    );

    return iterateObjectsMerge(type, tree, {
        string(args): string {
            return args.crdtAlgorithm.merge(args.tree) as string;
        },
        integer(args): number {
            return args.crdtAlgorithm.merge(args.tree) as number;
        },
        number(args): number {
            return args.crdtAlgorithm.merge(args.tree) as number;
        },
        boolean(args): boolean {
            return args.crdtAlgorithm.merge(args.tree) as boolean;
        },
        referenceToObj(
            args
        ):
            | {action: 'setValue'; value: SHA256Hash}
            | {action: 'iterate'; tree: VersionTree; type: OneObjectTypeNames} {
            // console.log('referenceToObj CB', args, args.tree.firstMergeNode.data);
            return args.crdtAlgorithm.merge(args.tree) as
                | {action: 'setValue'; value: SHA256Hash}
                | {action: 'iterate'; tree: VersionTree; type: OneObjectTypeNames};
        },
        referenceToId(args): SHA256IdHash {
            return args.crdtAlgorithm.merge(args.tree) as SHA256IdHash;
        },
        referenceToClob(args): SHA256Hash<CLOB> {
            return args.crdtAlgorithm.merge(args.tree) as SHA256Hash<CLOB>;
        },
        referenceToBlob(args): SHA256Hash<BLOB> {
            return args.crdtAlgorithm.merge(args.tree) as SHA256Hash<BLOB>;
        },
        mapEntry(
            args
        ):
            | {action: 'setValue'; value: unknown}
            | {action: 'deleteValue'}
            | {action: 'iterate'; tree: VersionTree; type: OneObjectTypeNames} {
            return args.crdtAlgorithm.merge(args.tree) as
                | {action: 'setValue'; value: SHA256Hash}
                | {action: 'deleteValue'}
                | {action: 'iterate'; tree: VersionTree; type: OneObjectTypeNames};
        },
        bag(args): unknown[] {
            return args.crdtAlgorithm.merge(args.tree) as unknown[];
        },
        array(args): unknown[] {
            return args.crdtAlgorithm.merge(args.tree) as unknown[];
        },
        set(args): Set<unknown> {
            return args.crdtAlgorithm.merge(args.tree) as Set<unknown>;
        },
        objectProperty(
            args
        ):
            | {action: 'setValue'; value: unknown}
            | {action: 'deleteValue'}
            | {action: 'iterate'; tree: VersionTree; type: OneObjectTypeNames} {
            return args.crdtAlgorithm.merge(args.tree) as
                | {action: 'setValue'; value: SHA256Hash}
                | {action: 'deleteValue'}
                | {action: 'iterate'; tree: VersionTree; type: OneObjectTypeNames};
        },
        stringifiable(args): string {
            return args.crdtAlgorithm.merge(args.tree) as string;
        }
    });
}
