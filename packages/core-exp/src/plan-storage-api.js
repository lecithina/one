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
    AnyObjectCreation, FileCreation,
    PlanOptions,
    UnversionedObjectCreation, VersionedObjectCreation,
    WriteStorageApi
} from './storage.js';

const ObjectRecipes = require('./object-recipes.js');
const StorageBase = require('./system/storage-base.js');
const StorageStreams = require('./system/storage-streams.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');

/**
 * Helper function for the plan module's internal function `createPlanResult()` that creates a
 * per-Plan write-storage API object for ONE object creating modules to use.
 * @param {PlanOptions} planOptions
 * @param {PlanWritersPromises} writers
 * @param {SHA256Hash} planHash The hash of the Plan creating the objects
 * @param {function(PlanOptions,Array<*>):Promise<PlanResult>} callPlan
 * @returns {WriteStorageApi} A write storage API object with functions to write ONE objects
 * as part of a Plan
 */
module.exports.create = function (
    {
        versionMapPolicy = {}
    }: PlanOptions,
    writers: PlanWritersPromises,
    planHash: SHA256Hash,
    callPlan: (PlanOptions, $ReadOnlyArray<any>) => Promise<PlanResult>
): WriteStorageApi {
    const storeUnversionedObject = async function <T: OneUnversionedObjectTypes> (
        obj: T
    ): Promise<UnversionedObjectCreation<T>> {
        // Note: storeUnversionedObject() ensures the object is unversioned. Also, this
        // outside-facing API method does NOT allow the specification of a filename! This
        // is a feature reserved for writing certain internal ONE objects like system maps
        // or PlanEnd objects that are stored under a fixed hash different from the one of
        // their actual content.
        const writerPromise: Promise<UnversionedObjectCreation<T>> =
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
    ): Promise<Array<UnversionedObjectCreation<T>>> {
        // Note: storeUnversionedObject() ensures the object is unversioned. Also, this
        // outside-facing API method does NOT allow the specification of a filename! This
        // is a feature reserved for writing certain internal ONE objects like system maps
        // or PlanEnd objects that are stored under a fixed hash different from the one of
        // their actual content.
        const writerPromise: Promise<Array<UnversionedObjectCreation<T>>> =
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
    ): Promise<VersionedObjectCreation<T>> {
        const writerPromise: Promise<VersionedObjectCreation<T>> = StorageVersionedObjects.storeVersionedObject(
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

    return {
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
        createSingleObjectThroughSubPlan: async function (
            planOptions: PlanOptions,
            ...args: $ReadOnlyArray<any>
        ): Promise<any> {
            const plan: Promise<PlanResult> = callPlan(planOptions, args);

            writers.subPlans.push(plan);

            let planResult: PlanResult;

            try {
                planResult = await plan;
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }

            if (planResult.results.length === 1) {
                return planResult.results[0];
            } else {
                throw Error(
                    `The Plan returned ${planResult.results.length} objects instead of 1`
                );
            }
        },
        createManyObjectsThroughSubPlan: async function (
            planOptions: PlanOptions,
            ...args: $ReadOnlyArray<any>
        ): Promise<Array<any>> {
            const plan: Promise<PlanResult> = callPlan(planOptions, args);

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
};
