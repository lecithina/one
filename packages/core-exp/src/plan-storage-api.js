// @flow
'use strict';

/**
 * @module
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

const ObjectRecipes = require('./object-recipes.js');
const StorageBase = require('./system/storage-base.js');
const StorageStreams = require('./system/storage-streams.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');

/**
 * Helper function for the plan module's internal function `createPlanResult()` that creates a
 * per-Plan write-storage API object for ONE object creating modules to use.
 * @param {PlanOptions} planOptions
 * @param {SHA256Hash} planHash The hash of the Plan creating the objects
 * @param {function(PlanOptions,Array<*>):Promise<PlanResult>} callPlan
 * @returns {PlanStorageApiAndWriters} A {@link PlanStorageApiAndWriters} object
 */
module.exports.create = function (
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

    const storeUnversionedObject = async function <T: OneUnversionedObjectTypes> (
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
    };

    const storeUnversionedObjects = async function <T: OneUnversionedObjectTypes> (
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
    };

    const storeVersionedObject = async function <T: OneVersionedObjectTypes> (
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
    };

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
        storeNodeJSReadStream: typeof StorageStreams.storeNodeJSReadStream === 'function' ?
            function (readStream: Object): Promise<FileCreation> {
                // $FlowIssue - Flow ignores the type check because it is outside this function
                const stream: Promise<FileCreation> = StorageStreams.storeNodeJSReadStream(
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
        createSingleObjectThroughPureSubPlan: async function (
            planOptions: PlanOptions,
            ...args: $ReadOnlyArray<any>
        ): Promise<any> {
            const plan: Promise<PlanResult> = callPlan(planOptions, true, args);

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
        },
        createManyObjectsThroughPureSubPlan: async function (
            planOptions: PlanOptions,
            ...args: $ReadOnlyArray<any>
        ): Promise<Array<any>> {
            const plan: Promise<PlanResult> = callPlan(planOptions, true, args);

            writers.subPlans.push(plan);

            let planResult: PlanResult;

            try {
                planResult = await plan;
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }

            return planResult.results;
        },
        createSingleObjectThroughImpureSubPlan: async function (
            planOptions: PlanOptions,
            ...args: $ReadOnlyArray<any>
        ): Promise<any> {
            const plan: Promise<PlanResult> = callPlan(planOptions, false, args);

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
        },
        createManyObjectsThroughImpureSubPlan: async function (
            planOptions: PlanOptions,
            ...args: $ReadOnlyArray<any>
        ): Promise<Array<any>> {
            const plan: Promise<PlanResult> = callPlan(planOptions, false, args);

            writers.subPlans.push(plan);

            let planResult: PlanResult;

            try {
                planResult = await plan;
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }

            return planResult.results;
        }
    };

    return {
        api,
        writers
    };
};
