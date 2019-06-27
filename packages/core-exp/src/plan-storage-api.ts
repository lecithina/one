/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * This module creates the storage API object for Plans, whenever a new Plan is created.
 * @private
 * @module
 */

/**
 * This is a helper object to return two items from the function that creates the write API
 * object for every Plan.
 * @private
 * @typedef {object} PlanStorageApiAndWriters
 * @property {WriteStorageApi} api - The storage API with write methods
 * @property {PlanWritersPromises} writers - All collected storage writer promises created by the
 * Plan module using the write API object
 */
export interface PlanStorageApiAndWriters {
    api: WriteStorageApi;
    writers: PlanWritersPromises;
}

import {
    OneObjectTypes,
    OneUnversionedObjectTypes,
    OneVersionedObjectTypes,
    SHA256Hash
} from '@OneCoreTypes';
import {isVersionedObjectType} from './object-recipes';
import {PlanResult, PlanWritersPromises} from './plan';
import {
    AnyObjectCreation,
    FileCreation,
    PlanOptions,
    UnversionedObjectResult,
    VersionedObjectResult,
    VersionMapUpdatePolicy,
    WriteStorageApi
} from './storage';
import {SimpleWriteStream} from './storage-base-common';
import {storeUnversionedObject as internalStoreUnversionedObjectFn} from './storage-unversioned-objects';
import {storeVersionedObject as internalStoreVersionedObjectFn} from './storage-versioned-objects';
import {
    storeUnversionedObjects as internalStoreUnversionedObjectsFn,
    storeUTF8Clob
} from './system/storage-base';
import {createFileWriteStream, storeNodeJSReadStream} from './system/storage-streams';
import {isFunction} from './util/type-checks';

/**
 * Helper function for the plan module's internal function `createPlanResult()` that creates a
 * per-Plan write-storage API object for ONE object creating modules to use.
 * @static
 * @param {PlanOptions} planOptions
 * @param {SHA256Hash} planHash - The hash of the Plan creating the objects
 * @param {function(PlanOptions)} checkPlanParams
 * @param {function(PlanOptions,Array<*>):Promise<PlanResult>} createObjectsWithPurePlan
 * @param {function(PlanOptions,Array<*>):Promise<PlanResult>} createObjectsWithImpurePlan
 * @returns {PlanStorageApiAndWriters} A {@link PlanStorageApiAndWriters} object
 */
export function createPlanStorageAPI(
    {versionMapPolicy = {} as VersionMapUpdatePolicy}: PlanOptions,
    planHash: SHA256Hash,
    checkPlanParams: (opt: PlanOptions) => void,
    createObjectsWithPurePlan: (opt: PlanOptions, args: ReadonlyArray<any>) => Promise<PlanResult>,
    createObjectsWithImpurePlan: (opt: PlanOptions, args: ReadonlyArray<any>) => Promise<PlanResult>
): PlanStorageApiAndWriters {
    // Containers to collect all promises for the respective object type writers created by the
    // module. To be used when creating the Plan object at the end of the Plan.
    const writers: PlanWritersPromises = {
        objects: [],
        objectsBulk: [],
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

        writers.objects.push(writerPromise as Promise<AnyObjectCreation>);

        // The "await" allows a complete async. stacktrace (in V8 at least)
        return await writerPromise;
    }

    /**
     * @param {OneUnversionedObjectTypes} objs
     * @returns {Promise<UnversionedObjectResult[]>}
     */
    async function storeUnversionedObjects<T extends OneUnversionedObjectTypes>(
        objs: ReadonlyArray<T>
    ): Promise<Array<UnversionedObjectResult<T>>> {
        // Note: storeUnversionedObject() ensures the object is unversioned. Also, this
        // outside-facing API method does NOT allow the specification of a filename! This
        // is a feature reserved for writing certain internal ONE objects like system maps
        // or Plan objects that are stored under a fixed hash different from the one of
        // their actual content.
        const writerPromise = internalStoreUnversionedObjectsFn(objs);

        writers.objectsBulk.push(writerPromise as Promise<AnyObjectCreation[]>);

        // The "await" allows a complete async. stacktrace (in V8 at least)
        return await writerPromise;
    }

    /**
     * @param {OneVersionedObjectTypes} obj
     * @returns {Promise<VersionedObjectResult>}
     */
    async function storeVersionedObject<T extends OneVersionedObjectTypes>(
        obj: T
    ): Promise<VersionedObjectResult<T>> {
        const writerPromise = internalStoreVersionedObjectFn(
            obj,
            planHash,
            // If undefined defaults to always updating the version map
            versionMapPolicy[obj.type] || versionMapPolicy['*']
        );

        writers.objects.push(writerPromise);

        // The "await" allows a complete async. stacktrace (in V8 at least)
        return await writerPromise;
    }

    function createSingleObjectFn(
        pure: boolean
    ): (opt: PlanOptions, ...args: ReadonlyArray<any>) => Promise<any> {
        return async (planOptions: PlanOptions, ...args: ReadonlyArray<any>): Promise<any> => {
            checkPlanParams(planOptions);

            const plan = pure
                ? createObjectsWithPurePlan(planOptions, args)
                : createObjectsWithImpurePlan(planOptions, args);

            writers.subPlans.push(plan);

            const planResult = await plan;
            const nrResults = planResult.results.length;

            if (nrResults === 1) {
                return planResult.results[0];
            }

            throw Error(
                `Plan module ${planOptions.module} returned ${nrResults} objects instead of 1`
            );
        };
    }

    function createManyObjectsFn(
        pure: boolean
    ): (opt: PlanOptions, ...args: ReadonlyArray<any>) => Promise<any[]> {
        return async (planOptions: PlanOptions, ...args: ReadonlyArray<any>): Promise<any[]> => {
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
        storeUTF8Clob: function(str: string): Promise<FileCreation> {
            const writerPromise = storeUTF8Clob(str);
            writers.clobs.push(writerPromise);
            return writerPromise;
        },
        storeArrayBufferAsBlob: function(arrayBuffer: ArrayBuffer): Promise<FileCreation> {
            const stream = createFileWriteStream();
            writers.blobs.push(stream.promise);
            stream.write(arrayBuffer);
            return stream.end();
        },
        storeBase64StringAsBlob: function(base64Str: string): Promise<FileCreation> {
            const stream = createFileWriteStream('base64');
            writers.blobs.push(stream.promise);
            stream.write(base64Str);
            return stream.end();
        },
        createFileWriteStream: function<E extends undefined | 'base64' | 'utf8' = undefined>(
            encoding?: E
        ): SimpleWriteStream<E> {
            const stream = createFileWriteStream(encoding);
            writers.blobs.push(stream.promise);
            return stream;
        },
        storeNodeJSReadStream: isFunction(storeNodeJSReadStream)
            ? function(readStream: NodeJS.ReadStream): Promise<FileCreation> {
                  const stream = ((storeNodeJSReadStream as unknown) as Function)(readStream);
                  writers.blobs.push(stream);
                  return stream;
              }
            : undefined,
        storeUnversionedObject,
        storeUnversionedObjects,
        storeVersionedObject,
        storeObject: function<T extends OneObjectTypes>(obj: T): Promise<AnyObjectCreation> {
            return isVersionedObjectType(obj.type)
                ? storeVersionedObject(obj as OneVersionedObjectTypes)
                : storeUnversionedObject(obj as OneUnversionedObjectTypes);
        },
        createSingleObjectThroughPureSubPlan: createSingleObjectFn(true),
        createManyObjectsThroughPureSubPlan: createManyObjectsFn(true),
        createSingleObjectThroughImpureSubPlan: createSingleObjectFn(false),
        createManyObjectsThroughImpureSubPlan: createManyObjectsFn(false)
    };

    return {
        api,
        writers
    };
}
