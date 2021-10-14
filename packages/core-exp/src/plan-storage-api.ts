/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * This module creates the storage API-object for Plans, whenever a new Plan is created.
 * @private
 * @module
 */

/**
 * @typedef {Function} SingleObjectFn
 */
type SingleObjectFn<M extends string> = (
    opt: PlanOptions<M>,
    ...args: readonly any[]
) => Promise<PlanReturnTypeSingle<M>>;

/**
 * This is a helper object to return two items from the function that creates the write-API
 * object for every Plan.
 * @private
 * @typedef {object} PlanStorageApiAndWriters
 * @property {WriteStorageApi} api - The storage API with write methods
 * @property {PlanWritersPromises} writers - All collected storage writer promises created by the
 * Plan module using the write-API object
 */
export interface PlanStorageApiAndWriters {
    api: WriteStorageApi;
    writers: PlanWritersPromises;
}

import {
    storeVersionedObjectCRDT as internalStoreVersionedObjectCRDTFn,
    storeVersionedObjectCRDTMergeOnly as internalStoreVersionedObjectCRDTMergeOnlyFn
} from './crdt';
import {isCrdtObject} from './crdt-recipes';
import {createError} from './errors';
import {isVersionedObject} from './object-recipes';
import type {
    PlanResult,
    PlanReturnTypeMany,
    PlanReturnTypeSingle,
    PlanWritersPromises
} from './plan';
import type {
    BLOB,
    CLOB,
    CRDTMetaData,
    OneCrdtObjectTypes,
    OneIdObjectTypes,
    OneObjectTypes,
    OneUnversionedObjectTypes,
    OneVersionedObjectTypes,
    Plan
} from './recipes';
import type {
    AnyObjectCreation,
    FileCreation,
    IdFileCreation,
    PlanOptions,
    UnversionedObjectResult,
    VersionedObjectOmitVersionmapResult,
    VersionedObjectResult,
    VersionMapUpdatePolicy,
    WriteStorageApi
} from './storage';
import type {SimpleWriteStream} from './storage-base-common';
import {storeUnversionedObject as internalStoreUnversionedObjectFn} from './storage-unversioned-objects';
import {
    storeIdObject as internalStoreIdObjectFn,
    storeVersionedObject as internalStoreVersionedObjectFn,
    storeVersionedObjectOmitVersionmap as internalStoreVersionedObjectOmitVersionmapFn
} from './storage-versioned-objects';
import {storeUTF8Clob} from './system/storage-base';
import {createFileWriteStream, storeNodeJSReadStream} from './system/storage-streams';
import type {AnyFunction} from './util/function';
import type {SHA256Hash} from './util/type-checks';
import {isFunction} from './util/type-checks-basic';

/**
 * Helper function for the plan module's internal function `createPlanResult()` that creates a
 * per-Plan write-storage API-object for ONE object creating modules to use.
 * @static
 * @param {PlanOptions} planOptions
 * @param {SHA256Hash} planHash - The hash of the Plan creating the objects
 * @param {function(PlanOptions):void} checkPlanParams
 * @param {function(PlanOptions,Array<*>):Promise<PlanResult>} createObjectsWithPurePlan
 * @param {function(PlanOptions,Array<*>):Promise<PlanResult>} createObjectsWithImpurePlan
 * @returns {PlanStorageApiAndWriters} A {@link PlanStorageApiAndWriters} object
 */
export function createPlanStorageAPI(
    {versionMapPolicy = {} as VersionMapUpdatePolicy}: PlanOptions,
    planHash: SHA256Hash<Plan>,
    checkPlanParams: (opt: PlanOptions) => void,
    createObjectsWithPurePlan: <M extends string>(
        opt: PlanOptions<M>,
        args: readonly any[]
    ) => Promise<PlanResult<M>>,
    createObjectsWithImpurePlan: <M extends string>(
        opt: PlanOptions<M>,
        args: readonly any[]
    ) => Promise<PlanResult<M>>
): PlanStorageApiAndWriters {
    // Containers to collect all promises for the respective object type-writers created by the
    // module. To be used when creating the Plan object at the end of the Plan.
    const writers: PlanWritersPromises = {
        objects: [],
        clobs: [],
        blobs: [],
        subPlans: []
    };

    /**
     * @param {OneUnversionedObjectTypes} obj
     * @returns {Promise<UnversionedObjectResult>}
     */
    async function storeUnversionedObject<T extends OneUnversionedObjectTypes>(
        obj: T
    ): Promise<UnversionedObjectResult<T>> {
        // Note: storeUnversionedObject() ensures the object is unversioned. Also, this
        // outside-facing API method does NOT allow the specification of a filename! This
        // is a feature reserved for writing certain internal ONE objects like system maps
        // or Plan objects that are stored under a fixed hash different from the one of
        // their actual content.
        const writerPromise = internalStoreUnversionedObjectFn(obj);

        writers.objects.push(writerPromise);

        return await writerPromise;
    }

    /**
     * @async
     * @param {OneVersionedObjectTypes} obj
     * @returns {Promise<FileCreationStatus>}
     */
    async function storeIdObject<T extends OneVersionedObjectTypes | OneIdObjectTypes>(
        obj: T
    ): Promise<IdFileCreation<T>> {
        return await internalStoreIdObjectFn(obj);
    }

    /**
     * @async
     * @param {OneVersionedObjectTypes} obj
     * @returns {Promise<VersionedObjectResult>}
     */
    async function storeVersionedObject<T extends OneVersionedObjectTypes>(
        obj: T
    ): Promise<VersionedObjectResult<T>> {
        if (isCrdtObject(obj)) {
            return Promise.reject(createError('PSA-SO2'));
        }

        const writerPromise = internalStoreVersionedObjectFn(
            obj,
            planHash,
            // If undefined defaults to always updating the version map
            versionMapPolicy[obj.$type$] || versionMapPolicy['*']
        );

        writers.objects.push(writerPromise);

        return await writerPromise;
    }

    async function storeVersionedObjectOmitVersionmap<T extends OneVersionedObjectTypes>(
        obj: T
    ): Promise<VersionedObjectOmitVersionmapResult<T>> {
        const writerPromise = internalStoreVersionedObjectOmitVersionmapFn(obj);

        writers.objects.push(writerPromise);

        return await writerPromise;
    }

    async function storeVersionedObjectCRDT<T extends OneCrdtObjectTypes>(
        obj: T,
        objBase?: SHA256Hash<T>
    ): Promise<VersionedObjectResult<T>> {
        const writerPromise = internalStoreVersionedObjectCRDTFn(obj, objBase, planHash);

        writers.objects.push(writerPromise);

        return await writerPromise;
    }

    async function storeVersionedObjectCRDTMergeOnly<T extends OneCrdtObjectTypes>(
        metadata: CRDTMetaData<T['$type$']>
    ): Promise<VersionedObjectResult<T>> {
        const writerPromise = internalStoreVersionedObjectCRDTMergeOnlyFn(metadata, planHash);

        writers.objects.push(writerPromise);

        return await writerPromise;
    }

    function createSingleObjectFn<M extends string>(pure: boolean): SingleObjectFn<M> {
        return async function createSingleObject(planOptions, ...args) {
            checkPlanParams(planOptions);

            const plan = pure
                ? createObjectsWithPurePlan(planOptions, args)
                : createObjectsWithImpurePlan(planOptions, args);

            writers.subPlans.push(plan);

            const planResult = await plan;
            const nrResults = planResult.results.length;

            if (nrResults === 1) {
                return planResult.results[0] as PlanReturnTypeSingle<M>;
            }

            throw createError('PSA-SO1', {module: planOptions.module, nrResults});
        };
    }

    function createManyObjectsFn<M extends string>(
        pure: boolean
    ): (opt: PlanOptions<M>, ...args: readonly any[]) => Promise<PlanReturnTypeMany<M>> {
        return async (
            planOptions: PlanOptions<M>,
            ...args: readonly any[]
        ): Promise<PlanReturnTypeMany<M>> => {
            checkPlanParams(planOptions);

            const plan = pure
                ? createObjectsWithPurePlan(planOptions, args)
                : createObjectsWithImpurePlan(planOptions, args);

            writers.subPlans.push(plan);

            const planResult = await plan;

            return planResult.results;
        };
    }

    const api: WriteStorageApi = {
        storeUTF8Clob(str: string): Promise<FileCreation<CLOB>> {
            const writerPromise = storeUTF8Clob(str);
            writers.clobs.push(writerPromise);
            return writerPromise;
        },
        storeArrayBufferAsBlob(arrayBuffer: ArrayBuffer): Promise<FileCreation<BLOB>> {
            const stream = createFileWriteStream();
            writers.blobs.push(stream.promise);
            stream.write(arrayBuffer);
            return stream.end();
        },
        storeBase64StringAsBlob(base64Str: string): Promise<FileCreation<BLOB>> {
            const stream = createFileWriteStream('base64');
            writers.blobs.push(stream.promise);
            stream.write(base64Str);
            return stream.end();
        },
        createFileWriteStream<E extends undefined | 'base64' | 'utf8'>(
            encoding?: E
        ): SimpleWriteStream<E> {
            const stream = createFileWriteStream(encoding);
            writers.blobs.push(stream.promise as Promise<FileCreation<BLOB>>);
            return stream;
        },

        storeUnversionedObject,
        storeIdObject,
        storeVersionedObject,
        storeVersionedObjectOmitVersionmap,
        storeVersionedObjectCRDT,
        storeVersionedObjectCRDTMergeOnly,

        storeObject<T extends OneObjectTypes>(obj: T): Promise<AnyObjectCreation<T>> {
            // Type cast because of TS issue https://github.com/Microsoft/TypeScript/issues/13995
            if (isCrdtObject(obj)) {
                return storeVersionedObjectCRDT(obj) as Promise<AnyObjectCreation<T>>;
            } else if (isVersionedObject(obj)) {
                return storeVersionedObject(obj) as Promise<AnyObjectCreation<T>>;
            } else {
                return storeUnversionedObject(obj as any) as Promise<AnyObjectCreation<T>>;
            }
        },

        createSingleObjectThroughPureSubPlan: createSingleObjectFn(true),
        createManyObjectsThroughPureSubPlan: createManyObjectsFn(true),
        createSingleObjectThroughImpureSubPlan: createSingleObjectFn(false),
        createManyObjectsThroughImpureSubPlan: createManyObjectsFn(false),

        storeNodeJSReadStream: isFunction(storeNodeJSReadStream)
            ? function wrappedStoreNodeJSReadStream(
                  readStream: NodeJS.ReadStream
              ): Promise<FileCreation<BLOB>> {
                  const stream = (storeNodeJSReadStream as unknown as AnyFunction)(readStream);
                  writers.blobs.push(stream);
                  return stream;
              }
            : undefined
    };

    return {
        api,
        writers
    };
}
