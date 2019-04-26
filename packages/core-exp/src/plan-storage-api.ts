'use strict';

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

import {
    OneObjectTypes,
    OneUnversionedObjectTypes,
    OneVersionedObjectTypes, SHA256Hash, Void
} from './core-types.js';
import {PlanResult, PlanWritersPromises} from './plan.js';
import {SimpleWriteStream} from './storage-base-common.js';
import {
    AnyObjectCreation,
    FileCreation,
    PlanOptions,
    UnversionedObjectResult,
    VersionedObjectResult,
    WriteStorageApi
} from './storage.js';

import {isVersionedObjectType} from './object-recipes.js';
import {
    storeUnversionedObjects as internalStoreUnversionedObjectsFn,
    storeUTF8Clob
} from './system/storage-base.js';
import {createFileWriteStream, storeNodeJSReadStream} from './system/storage-streams.js';
import {storeUnversionedObject as internalStoreUnversionedObjectFn} from './storage-unversioned-objects.js';
import {storeVersionedObject as internalStoreVersionedObjectFn} from './storage-versioned-objects.js';
import {isFunction} from './util/type-checks.js';

/**
 * This is a helper object to return two items from the function that creates the write API
 * object for every Plan.
 * @private
 * @typedef {Object} PlanStorageApiAndWriters
 * @property {WriteStorageApi} api - The storage API with write methods
 * @property {PlanWritersPromises} writers - All collected storage writer promises created by the
 * Plan module using the write API object
 */
export interface PlanStorageApiAndWriters {
    api: WriteStorageApi;
    writers: PlanWritersPromises;
}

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
export function createPlanStorageAPI (
    {
        versionMapPolicy = {}
    }: PlanOptions,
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
    async function storeUnversionedObject<T extends OneUnversionedObjectTypes> (
        obj: T
    ): Promise<UnversionedObjectResult<T>> {
        // Note: storeUnversionedObject() ensures the object is unversioned. Also, this
        // outside-facing API method does NOT allow the specification of a filename! This
        // is a feature reserved for writing certain internal ONE objects like system maps
        // or Plan objects that are stored under a fixed hash different from the one of
        // their actual content.
        const writerPromise: Promise<UnversionedObjectResult<T>> = internalStoreUnversionedObjectFn(
            obj
        );

        writers.objects.push(writerPromise as Promise<AnyObjectCreation>);

        // The "await" (some day) allows a complete async. stacktrace
        return await writerPromise;
    }

    /**
     * @param {OneUnversionedObjectTypes} objs
     * @returns {Promise<Array<UnversionedObjectResult>>}
     */
    async function storeUnversionedObjects<T extends OneUnversionedObjectTypes> (
        objs: ReadonlyArray<T>
    ): Promise<Array<UnversionedObjectResult<T>>> {
        // Note: storeUnversionedObject() ensures the object is unversioned. Also, this
        // outside-facing API method does NOT allow the specification of a filename! This
        // is a feature reserved for writing certain internal ONE objects like system maps
        // or Plan objects that are stored under a fixed hash different from the one of
        // their actual content.
        const writerPromise: Promise<Array<UnversionedObjectResult<T>>> =
            internalStoreUnversionedObjectsFn(objs);

        writers.objectsBulk.push(writerPromise as Promise<Array<AnyObjectCreation>>);

        // The "await" (some day) allows a complete async. stacktrace
        return await writerPromise;
    }

    /**
     * @param {OneVersionedObjectTypes} obj
     * @returns {Promise<VersionedObjectResult>}
     */
    async function storeVersionedObject<T extends OneVersionedObjectTypes> (
        obj: T
    ): Promise<VersionedObjectResult<T>> {
        const writerPromise: Promise<VersionedObjectResult<T>> = internalStoreVersionedObjectFn(
            obj,
            planHash,
            // If undefined defaults to always updating the version map
            versionMapPolicy[obj.type] || versionMapPolicy['*']
        );

        writers.objects.push(writerPromise);

        // The "await" (some day) allows a complete async. stacktrace
        return await writerPromise;
    }

    const createSingleObjectFn = (
        pure: boolean
    ): (opt: PlanOptions, ...args: ReadonlyArray<any>) => Promise<any> => async function (
        planOptions: PlanOptions,
        ...args: ReadonlyArray<any>
    ): Promise<any> {
        checkPlanParams(planOptions);

        const plan: Promise<PlanResult> = pure ?
            createObjectsWithPurePlan(planOptions, args) :
            createObjectsWithImpurePlan(planOptions, args);

        writers.subPlans.push(plan);

        const planResult: PlanResult = await plan;
        const nrResults: number = planResult.results.length;

        if (nrResults === 1) {
            return planResult.results[0];
        }

        throw Error(
            `Plan module ${planOptions.module} returned ${nrResults} objects instead of 1`
        );
    };

    const createManyObjectsFn = (
        pure: boolean
    ): (opt: PlanOptions, ...args: ReadonlyArray<any>) => Promise<Array<any>> => async function (
        planOptions: PlanOptions,
        ...args: ReadonlyArray<any>
    ): Promise<Array<any>> {
        checkPlanParams(planOptions);

        const plan: Promise<PlanResult> = pure ?
            createObjectsWithPurePlan(planOptions, args) :
            createObjectsWithImpurePlan(planOptions, args);

        writers.subPlans.push(plan);

        const planResult: PlanResult = await plan;

        return planResult.results;
    };

    const api: WriteStorageApi = {
        storeUTF8Clob: async function (str: string): Promise<FileCreation> {
            const writerPromise: Promise<FileCreation> = storeUTF8Clob(str);

            writers.clobs.push(writerPromise);

            // The "await" (some day) allows a complete async. stacktrace
            return await writerPromise;
        },
        createFileWriteStream: function (encoding?: Void<'base64' | 'utf8'>): SimpleWriteStream {
            const stream: SimpleWriteStream = createFileWriteStream(encoding);

            writers.blobs.push(stream.promise);

            return stream;
        },
        storeNodeJSReadStream: isFunction(storeNodeJSReadStream) ?
            function (readStream: NodeJS.ReadStream): Promise<FileCreation> {
                // @ts-ignore - TS ignores the type refinement
                const stream: Promise<FileCreation> = storeNodeJSReadStream(readStream);
                writers.blobs.push(stream);
                return stream;
            } :
            undefined,
        storeUnversionedObject,
        storeUnversionedObjects,
        storeVersionedObject,
        storeObject: function <T extends OneObjectTypes> (obj: T): Promise<AnyObjectCreation> {
            return isVersionedObjectType(obj.type) ?
                storeVersionedObject(obj as OneVersionedObjectTypes) :
                storeUnversionedObject(obj as OneUnversionedObjectTypes);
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
