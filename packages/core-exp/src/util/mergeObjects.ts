import type {OneVersionedObjectInterfaces} from '@OneObjectInterfaces';
import {
    isOptionalValueCrdtAlgorithm,
    isReferenceToObjectCrdtAlgorithm,
    isStandardCrdtAlgorithm
} from '../algos/CrdtAlgorithm.js';
import {createMessageBus} from '../message-bus.js';
import type {BLOB, CLOB, OneVersionedObjectTypeNames, VersionNode} from '../recipes.js';
import type {VersionedObjectResult} from '../storage-versioned-objects.js';
import {iterateObjectsMerge} from './iterate-objects-merge.js';
import {calculateIdHashOfObj} from './object.js';
import type {SHA256Hash, SHA256IdHash} from './type-checks.js';
import {VersionTree} from './VersionTree.js';

const MessageBus = createMessageBus('mergeObjects');

export type MergeResult<T extends OneVersionedObjectTypeNames> =
    | {
          alreadyMerged: false;
          result: VersionedObjectResult<OneVersionedObjectInterfaces[T]>;
          tree: VersionTree;
      }
    | {
          alreadyMerged: true;
          result: VersionedObjectResult<OneVersionedObjectInterfaces[T]>;
          newHeadNodeHash: SHA256Hash<VersionNode>;
          tree: VersionTree;
      };

export async function mergeObjects<T extends OneVersionedObjectTypeNames>(
    firstNodeHash: SHA256Hash<VersionNode>,
    secondNodeHash: SHA256Hash<VersionNode>,
    type: T
): Promise<MergeResult<T>> {
    MessageBus.send(
        'log',
        `merge version nodes ${firstNodeHash} and ${secondNodeHash} of type ${type}`
    );

    const tree = await VersionTree.constructVersionTreeUntilCommonHistory(
        firstNodeHash,
        secondNodeHash
    );

    if (tree.firstMergeNode.hash === tree.secondMergeNode.hash) {
        const obj = tree.firstMergeNode.data as OneVersionedObjectInterfaces[T];
        const hash = tree.firstMergeNode.obj.data as SHA256Hash<OneVersionedObjectInterfaces[T]>;
        const idHash = (await calculateIdHashOfObj(obj)) as SHA256IdHash<
            OneVersionedObjectInterfaces[T]
        >;

        return {
            alreadyMerged: true,
            result: {
                obj,
                hash,
                idHash,
                status: 'exists',
                timestamp: 0
            },
            newHeadNodeHash: tree.firstMergeNode.hash,
            tree
        };
    }

    const result = await iterateObjectsMerge(type, tree, {
        string(args) {
            MessageBus.send(
                'debug',
                `merge ${args.path} [string] with algorithm ${args.crdtAlgorithm.id}`
            );

            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as string;
        },
        integer(args) {
            MessageBus.send(
                'debug',
                `merge ${args.path} [integer] with algorithm ${args.crdtAlgorithm.id}`
            );

            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as number;
        },
        number(args) {
            MessageBus.send(
                'debug',
                `merge ${args.path} [number] with algorithm ${args.crdtAlgorithm.id}`
            );

            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as number;
        },
        boolean(args) {
            MessageBus.send(
                'debug',
                `merge ${args.path} [boolean] with algorithm ${args.crdtAlgorithm.id}`
            );

            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as boolean;
        },
        referenceToObj(args) {
            MessageBus.send(
                'debug',
                `merge ${args.path} [referenceToObj] with algorithm ${args.crdtAlgorithm.id}`
            );

            if (!isReferenceToObjectCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree);
        },
        referenceToId(args) {
            MessageBus.send(
                'debug',
                `merge ${args.path} [referenceToId] with algorithm ${args.crdtAlgorithm.id}`
            );

            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as SHA256IdHash;
        },
        referenceToClob(args) {
            MessageBus.send(
                'debug',
                `merge ${args.path} [referenceToClob] with algorithm ${args.crdtAlgorithm.id}`
            );

            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as SHA256Hash<CLOB>;
        },
        referenceToBlob(args) {
            MessageBus.send(
                'debug',
                `merge ${args.path} [referenceToBlob] with algorithm ${args.crdtAlgorithm.id}`
            );

            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as SHA256Hash<BLOB>;
        },
        mapEntry(args) {
            MessageBus.send(
                'debug',
                `merge ${args.path} [mapEntry] with algorithm ${args.crdtAlgorithm.id}`
            );

            if (!isOptionalValueCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree);
        },
        bag(args) {
            MessageBus.send(
                'debug',
                `merge ${args.path} [bag] with algorithm ${args.crdtAlgorithm.id}`
            );

            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as unknown[];
        },
        array(args) {
            MessageBus.send(
                'debug',
                `merge ${args.path} [array] with algorithm ${args.crdtAlgorithm.id}`
            );

            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as unknown[];
        },
        set(args) {
            MessageBus.send(
                'debug',
                `merge ${args.path} [set] with algorithm ${args.crdtAlgorithm.id}`
            );

            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as Set<unknown>;
        },
        objectProperty(args) {
            MessageBus.send(
                'debug',
                `merge ${args.path} [objectProperty] with algorithm ${args.crdtAlgorithm.id}`
            );

            if (!isOptionalValueCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree);
        },
        stringifiable(args) {
            MessageBus.send(
                'debug',
                `merge ${args.path} [stringifiable] with algorithm ${args.crdtAlgorithm.id}`
            );

            if (!isStandardCrdtAlgorithm(args.crdtAlgorithm)) {
                throw new Error('Algorithm of incorrect type');
            }

            return args.crdtAlgorithm.merge(args.tree) as string;
        }
    });

    MessageBus.send(
        'log',
        `merge version nodes ${firstNodeHash} and ${secondNodeHash} of type ${type} done`
    );

    return {
        alreadyMerged: false,
        result,
        tree
    };
}
