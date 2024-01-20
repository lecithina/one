import type {OneVersionedObjectInterfaces} from '@OneObjectInterfaces';
import {
    isOptionalValueCrdtAlgorithm,
    isReferenceToObjectCrdtAlgorithm,
    isStandardCrdtAlgorithm
} from '../algos/CrdtAlgorithm.js';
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

    console.log('MERGE', tree);

    const v = await iterateObjectsMerge(type, tree, {
        string(args) {
            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as string;
        },
        integer(args) {
            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as number;
        },
        number(args) {
            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as number;
        },
        boolean(args) {
            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as boolean;
        },
        referenceToObj(args) {
            if (!isReferenceToObjectCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree);
        },
        referenceToId(args) {
            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as SHA256IdHash;
        },
        referenceToClob(args) {
            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as SHA256Hash<CLOB>;
        },
        referenceToBlob(args) {
            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as SHA256Hash<BLOB>;
        },
        mapEntry(args) {
            if (!isOptionalValueCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree);
        },
        bag(args) {
            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as unknown[];
        },
        array(args) {
            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as unknown[];
        },
        set(args) {
            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as Set<unknown>;
        },
        objectProperty(args) {
            if (!isOptionalValueCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree);
        },
        stringifiable(args) {
            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as string;
        }
    });

    console.log('MERGE DONE', v);
    return v;
}
