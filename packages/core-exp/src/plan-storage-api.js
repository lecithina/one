// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {
    OneObjectTypes,
    OneUnversionedObjectTypes,
    OneVersionedObjectTypes
} from './core-types.js';
import type {PlanResult, PlanWritersPromises} from './plan.js';
import type {SimpleWriteStream} from './storage-base-common.js';
import type {
    AnyObjectCreation,
    FileCreation,
    PlanOptions,
    UnversionedObjectResult,
    VersionedObjectResult,
    WriteStorageApi
} from './storage.js';

/**
 * This is a helper object to return two items from the function that creates the write API
 * object for every Plan.
 * @typedef {Object} PlanStorageApiAndWriters
 * @property {WriteStorageApi} api The storage API with write methods
 * @property {PlanWritersPromises} writers All collected storage writer promises created by the
 * Plan module using the write API object
 */
export type PlanStorageApiAndWriters = {|
    api: WriteStorageApi,
    writers: PlanWritersPromises
|};

import * as ObjectRecipes from './object-recipes.js';
import * as StorageBase from './system/storage-base.js';
import * as StorageStreams from './system/storage-streams.js';
import * as StorageUnversionedObjects from './storage-unversioned-objects.js';
import * as StorageVersionedObjects from './storage-versioned-objects.js';

/**
 * Helper function for the plan module's internal function `createPlanResult()` that creates a
 * per-Plan write-storage API object for ONE object creating modules to use.
 * @param {PlanOptions} planOptions
 * @param {SHA256Hash} planHash The hash of the Plan creating the objects
 * @param {function(PlanOptions,Array<*>):Promise<PlanResult>} callPlan
 * @returns {PlanStorageApiAndWriters} A {@link PlanStorageApiAndWriters} object
 */
export function create (
    {
        versionMapPolicy = {}
    }: PlanOptions,
    planHash: SHA256Hash,
    callPlan: (PlanOptions, boolean, $ReadOnlyArray<any>) => Promise<PlanResult>
): PlanStorageApiAndWriters {
    // Containers to collect all promises for the respective object type writers created by the
    // module. To be used when creating the PlanEnd object at the end of the Plan.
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
    async function storeUnversionedObject<T: OneUnversionedObjectTypes> (
        obj: T
    ): Promise<UnversionedObjectResult<T>> {
        // Note: storeUnversionedObject() ensures the object is unversioned. Also, this
        // outside-facing API method does NOT allow the specification of a filename! This
        // is a feature reserved for writing certain internal ONE objects like system maps
        // or PlanEnd objects that are stored under a fixed hash different from the one of
        // their actual content.
        const writerPromise: Promise<UnversionedObjectResult<T>> =
            StorageUnversionedObjects.storeUnversionedObject(obj);

        writers.objects.push(((writerPromise: any): Promise<AnyObjectCreation>));

        try {
            // The "await" enables the try/catch for this promise.
            return await writerPromise;
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    /**
     * @param {OneUnversionedObjectTypes} objs
     * @returns {Promise<Array<UnversionedObjectResult>>}
     */
    async function storeUnversionedObjects<T: OneUnversionedObjectTypes> (
        objs: $ReadOnlyArray<T>
    ): Promise<Array<UnversionedObjectResult<T>>> {
        // Note: storeUnversionedObject() ensures the object is unversioned. Also, this
        // outside-facing API method does NOT allow the specification of a filename! This
        // is a feature reserved for writing certain internal ONE objects like system maps
        // or PlanEnd objects that are stored under a fixed hash different from the one of
        // their actual content.
        const writerPromise: Promise<Array<UnversionedObjectResult<T>>> =
            StorageBase.storeUnversionedObjects(objs);

        writers.objectsBulk.push(((writerPromise: any): Promise<Array<AnyObjectCreation>>));

        try {
            // The "await" enables the try/catch for this promise.
            return await writerPromise;
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    /**
     * @param {OneVersionedObjectTypes} obj
     * @returns {Promise<VersionedObjectResult>}
     */
    async function storeVersionedObject<T: OneVersionedObjectTypes> (
        obj: T
    ): Promise<VersionedObjectResult<T>> {
        const writerPromise: Promise<VersionedObjectResult<T>> = StorageVersionedObjects.storeVersionedObject(
            obj,
            planHash,
            // If undefined defaults to always updating the version map
            versionMapPolicy[obj.type] || versionMapPolicy['*']
        );

        writers.objects.push(writerPromise);

        try {
            // The "await" enables the try/catch for this promise.
            return await writerPromise;
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    const createSingleObjectFn = (
        pure: boolean
    ) => async function (
        planOptions: PlanOptions,
        ...args: $ReadOnlyArray<any>
    ): Promise<any> {
        const plan: Promise<PlanResult> = callPlan(planOptions, pure, args);

        writers.subPlans.push(plan);

        let planResult: PlanResult;

        try {
            planResult = await plan;
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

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
    ) => async function (
        planOptions: PlanOptions,
        ...args: $ReadOnlyArray<any>
    ): Promise<Array<any>> {
        const plan: Promise<PlanResult> = callPlan(planOptions, pure, args);

        writers.subPlans.push(plan);

        let planResult: PlanResult;

        try {
            planResult = await plan;
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        return planResult.results;
    };

    // To satisfy Flow which does not accept type refinement checks for an object property in the
    // outer scope because it does not/cannot check if the object is mutated between property
    // check and property use
    const storeNodeJSReadStream = StorageStreams.storeNodeJSReadStream;

    const api: WriteStorageApi = {
        storeUTF8Clob: async function (str: string): Promise<FileCreation> {
            const writerPromise: Promise<FileCreation> = StorageBase.storeUTF8Clob(str);

            writers.clobs.push(writerPromise);

            try {
                // The "await" enables the try/catch for this promise.
                return await writerPromise;
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }
        },
        createFileWriteStream: function (encoding?: 'base64' | 'utf8'): SimpleWriteStream {
            const stream: SimpleWriteStream = StorageStreams.createFileWriteStream(encoding);

            writers.blobs.push(stream.promise);

            return stream;
        },
        storeNodeJSReadStream: typeof storeNodeJSReadStream === 'function' ?
            function (readStream: Object): Promise<FileCreation> {
                const stream: Promise<FileCreation> = storeNodeJSReadStream(
                    readStream
                );

                writers.blobs.push(stream);

                return stream;
            } :
            undefined,
        storeUnversionedObject,
        storeUnversionedObjects,
        storeVersionedObject,
        storeObject: function <T: OneObjectTypes> (obj: T): Promise<AnyObjectCreation> {
            return ObjectRecipes.isVersionedObjectType(obj.type) ?
                storeVersionedObject((obj: any)) :
                storeUnversionedObject((obj: any));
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
