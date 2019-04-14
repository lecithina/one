// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2019
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * The Plan module's API functions are re-exported for application use by module storage.js.
 * @private
 * @module
 */

import type {MessageBusObj} from './message-bus.js';
import type {LoadModule} from './module-loader.js';
import type {AnyObject, ObjectCreationResult, PlanObj, ReferenceObj, Void} from './core-types.js';
import type {PlanStorageApiAndWriters} from './plan-storage-api.js';
import {getObjectWithType} from './storage.js';
import type {
    AnyObjectCreation,
    FileCreation,
    FileCreationStatus,
    ObjectCreationStatus,
    PlanOptions
} from './storage.js';

/**
 * The result of a "Plan" is returned in this form from the helper methods so that the Plan
 * object can be included. The public API only gets to see the VersionedObjectResult array.
 * @private
 * @typedef {Object} PlanResult
 * @property {PlanObj} plan - A Plan object containing the results
 * @property {SHA256Hash} planHash - The hash of the final Plan object
 * @property {Array<AnyObjectCreation>} results
 */
export type PlanResult = {|
    plan: PlanObj,
    planHash: SHA256Hash,
    results: Array<AnyObjectCreation>
|};

/**
 * An API object with methods to control a ONE object creating module run by a Plan. The object
 * needs to have at least either a property `promise` or a property `onEnd` which is used to
 * signal when the module is done running and creating objects. All other properties are up to
 * the module and the code using it.
 * @private
 * @typedef {Object} InteractivePlanApi
 * @property {Promise<Array<AnyObjectCreation>>} [promise]
 * @property {EventSourceConsumer<Array<AnyObjectCreation>>} [onEnd]
 */
export type InteractivePlanApi = {
    promise: Promise<Array<AnyObjectCreation>>
} | {
    onEnd: EventSourceConsumer<Array<AnyObjectCreation>>
};

/**
 * @private
 * @typedef {Object} PlanWritersPromises
 * @property {Array<Promise<AnyObjectCreation>>} objects
 * @property {Array<Promise<Array<AnyObjectCreation>>>} objectsBulk
 * @property {Array<Promise<FileCreation>>} clobs
 * @property {Array<Promise<FileCreation>>} blobs
 * @property {Array<Promise<PlanResult>>} subPlans
 */
export type PlanWritersPromises = {|
    objects: Array<Promise<AnyObjectCreation>>,
    objectsBulk: Array<Promise<Array<AnyObjectCreation>>>,
    clobs: Array<Promise<FileCreation>>,
    blobs: Array<Promise<FileCreation>>,
    subPlans: Array<Promise<PlanResult>>
|};

/**
 * @private
 * @typedef {Object} WritersResults
 * @property {Array<ObjectCreationResult>} objects
 * @property {Array<FileCreation>} clobs
 * @property {Array<FileCreation>} blobs
 * @property {Array<SHA256Hash>} subPlans
 * @property {Array<Error>} errors
 */
export type WritersResults = {|
    objects: Array<ObjectCreationResult>,
    clobs: Array<FileCreation>,
    blobs: Array<FileCreation>,
    subPlans: Array<SHA256Hash>,
    errors: Array<Error>
|};

import {createMessageBus} from './message-bus.js';
import {load as loadModule, requireModule} from './module-loader.js';
import {hasRecipe} from './object-recipes.js';
import {convertObjToMicrodata} from './object-to-microdata.js';
import {handleExistingPurePlan} from './plan-existing-results.js';
import {calculatePlanHash} from './plan-hash.js';
import {createPlanStorageAPI} from './plan-storage-api.js';
import {rollback} from './plan-rollback.js';
import {CREATION_STATUS} from './storage-base-common.js';
import {referenceObjectsHandler} from './storage-references-handler.js';
import {writeUTF8TextFile} from './system/storage-base.js';
import {deleteFile} from './system/storage-base-delete-file.js';
import type {EventSourceConsumer} from './util/event-source.js';
import {settleParallel, timeout} from './util/promise.js';
import {isObject} from './util/type-checks.js';

import {stringify} from './util/sorted-stringify.js';

const MessageBus: MessageBusObj = createMessageBus('plan');

/**
 * The "unfinished Plan" detection in createTempPlanObj() (when there is a Plan object in
 * temporary storage) cannot tell whether the Plan is still running (the same Plan was started
 * more than once) or if it is an abandoned and broken Plan. By keeping track of all currently
 * running Plans (which will be removed as soon as their complete Plan object has been written
 * to regular object storage) we can
 *
 * 1) Return the already existing promise if an application starts the exact same Plan again
 *    while the previous one is still running,
 * 2) Determine whether an unfinished Plan requires a storage cleanup.
 *
 * The key is a string consisting of the module name and the stringified arguments, the same
 * parameters that determine the Plan object's hash. We don't have the Plan hash until after it
 * is saved. Stringifying the arguments has to happen anyway so we simply do that a little sooner.
 *
 * **Interactive Plans** are not stored. It makes no sense to return the API object of an
 * already running interactive Plan. Controlling the same interactive Plan module from more than
 * one place 99.999% is a severe coding error leading to undefined behavior. That's why if the
 * same interactive Plan is attempted to be run while it already is being run always leads to an
 * error being thrown. It is safe to return the Plan's promise only for non-interactive Plans.
 * @private
 * @type {Map<string,Promise<PlanResult>>}
 */
const runningPlans: Map<string, Promise<PlanResult>> = new Map();

/**
 * The promises of the various types of storage write functions intercepted by the Plan and
 * started by the Plan module/function need to be awaited and transformed into the ONE objects
 * used to store those results in the Plan object.
 *
 * There are two places where this is needed:
 *
 * - when a Plan is aborted and needs to be rolled back right away, and
 * - when a Plan finished and the final Plan object is created.
 *
 * @private
 * @param {PlanWritersPromises} writers
 * @returns {WritersResults}
 */
async function collectWriterResults (writers: PlanWritersPromises): Promise<WritersResults> {
    const [
        objectsResults,
        objectsBulkResults,
        clobsResults,
        blobsResults,
        subPlansResults
    ]: [
        Array<AnyObjectCreation | Error>,
        Array<Array<AnyObjectCreation> | Error>,
        Array<FileCreation | Error>,
        Array<FileCreation | Error>,
        Array<PlanResult | Error>
        ] = await Promise.all([
        settleParallel(writers.objects),
        settleParallel(writers.objectsBulk),
        settleParallel(writers.clobs),
        settleParallel(writers.blobs),
        settleParallel(writers.subPlans)
    ]);

    const errors: Array<Error> = [];

    objectsBulkResults.forEach((o: Array<AnyObjectCreation> | Error) => {
        if (o instanceof Error) {
            errors.push(o);
        } else {
            objectsResults.push(...o);
        }
    });

    // NOTE: Since we don't handle the errors - we are a 3rd party only listening in to the
    // object creation - we don't need to have catch-handlers.

    return {
        objects: objectsResults.reduce(
            (
                acc: Array<ObjectCreationResult>,
                o: Error | AnyObjectCreation
            ): Array<ObjectCreationResult> => {
                if (o instanceof Error) {
                    errors.push(o);
                } else {
                    acc.push({
                        // We want a "Reference" ONE object in here so that reverse maps from the
                        // referenced objects back to the referencing Plan object (where these
                        // values are used) is created. This makes it easy to answer the question
                        // for any given versioned ONE object "Which Plan(s) created this object?"
                        reference: {
                            type: 'Reference',
                            hash: o.hash
                        },
                        type: o.obj.type,
                        status: o.status,
                        idHash: o.idHash,
                        timestamp: o.timestamp
                    });
                }

                return acc;
            },
            []
        ),

        clobs: clobsResults.reduce(
            (acc: Array<FileCreation>, o: Error | FileCreation): Array<FileCreation> => {
                if (o instanceof Error) {
                    errors.push(o);
                } else {
                    acc.push(o);
                }

                return acc;
            },
            []
        ),

        blobs: blobsResults.reduce(
            (acc: Array<FileCreation>, o: Error | FileCreation): Array<FileCreation> => {
                if (o instanceof Error) {
                    errors.push(o);
                } else {
                    acc.push(o);
                }

                return acc;
            },
            []
        ),

        // If their promise didn't reject those Plans are finished and they have a Plan
        // object with the collected results in storage. That's why all we need is the Plan
        // hash, anything else can be obtained from the Plan object of the respective sub-Plan.
        // Plan-rollback can simply use recursion.
        subPlans: subPlansResults.reduce(
            (acc: Array<SHA256Hash>, o: Error | PlanResult): Array<SHA256Hash> => {
                if (o instanceof Error) {
                    errors.push(o);
                } else {
                    acc.push(o.planHash);
                }

                return acc;
            },
            []
        ),

        errors
    };
}

/**
 * Executes the Plan module's object creation function of *non-interactive Plans* which return a
 * promise resolving with the Plans results.
 * @private
 * @param {PlanOptions} planOptions - Plan options passed through from the Plan API function
 * @param {SHA256Hash} planHash - The SHA-256 of the Plan object for this Plan.
 * @param {PlanObj} planObj - The initial Plan object written to temporary storage
 * @param {Array<*>} args - Arguments for the object-creation function of the given Plan module
 * @returns {Promise<PlanResult>} Resolves with the results of the Plan
 */
async function createNewPlanResult (
    planOptions: PlanOptions,
    planHash: SHA256Hash,
    planObj: PlanObj,
    args: $ReadOnlyArray<any>
): Promise<PlanResult> {
    const initialPlanObjMicrodata: string = convertObjToMicrodata(planObj);
    const planStatus: FileCreationStatus = await writeUTF8TextFile(
        initialPlanObjMicrodata,
        planHash,
        'tmp'
    );

    // Unexpected: This should never happen if temp. storage was cleaned and aborted Plans
    // handled on instance initialization
    if (planStatus === CREATION_STATUS.EXISTS) {
        throw new Error(`Tmp. Plan object ${planHash} already exists`);
    }

    // Function given to the module which it can use to store objects. It lets us keep track of all
    // object creation actions of the module.
    const {api: writeStorageApi, writers}: PlanStorageApiAndWriters = createPlanStorageAPI(
        planOptions, planHash, callPlan
    );

    // Synchronous - modules are pre-loaded. This happened below at the beginning of
    // createTempPlanObj.
    const moduleExports: AnyObject = requireModule(planOptions.module);

    if (typeof moduleExports.createObjects !== 'function') {
        throw new Error(`Module ${planOptions.module} has no createObjects() function`);
    }

    // THE MAIN WORK-FUNCTION - This is where the actual work of creating one or more ONE
    // objects occurs. NOTE: The createObjects function may return a promise or a value.
    // The function may create more objects (including versioned ones) than it returns! Example:
    // When creating Email objects you may also want to create missing Person objects, but only
    // the Email objects matter to the function that called the Email-objects creating Plan and
    // it would have to filter the results in an extra step.
    // Note: Duplicates are allowed, we only check that all returns are versioned ONE objects.
    const objectCreatingPromise: Promise<Array<AnyObjectCreation>> = moduleExports.createObjects(
        writeStorageApi, ...args
    );

    // A Plan module's object creation function is only allowed to return object creation
    // results, nothing else. It does not have to return all objects it created, e.g. it can
    // choose to only return a/the top level object of a tree it creates.
    let returnedResults: Array<AnyObjectCreation>;

    // This returns the Plan promise if there is no timeout.
    // NOTE: A timeout does not cancel the object creating function! It merely returns the
    // rejection from the timeout instead of waiting for the result of the original promise.
    try {
        returnedResults = await timeout(
            planOptions.timeout,
            objectCreatingPromise,
            `Plan ${planHash} (module ${planOptions.module}) timed out`
        );
    } catch (err) {
        // PLAN ABORTED (either timeout or a rejected Plan promise)

        // TODO At this point only the Plan object is removed
        // Rollback the Plan by removing everything it wrote (incl. the Plan object). If this
        // was a timeout the rollback needs to wait for the object creating function to fulfill
        // or reject its promise - the timeout did not cancel that function!
        // That's why we have to make sure the object creating function is finished: If there
        // was a timeout the function is still running! We cannot cancel running (or scheduled
        // to run through an event) functions from other functions. When this is over we know
        // the writers will all have finished and we don't miss anything that needs to be
        // considered in the rollback of the Plan.
        // Waiting for the result and catching errors also prevents "uncaught promise rejection"
        // errors. Right here we don't care about what the result actually is, only that the
        // Plan is finished and that its promise has a(ny) result.
        try {
            await objectCreatingPromise;
        } catch (ignore) {
            // Either a timeout or an error from the Plan module
        }

        await rollback(
            planHash,
            await collectWriterResults(writers)
        );

        throw err;
    }

    returnedResults = Array.isArray(returnedResults) ? returnedResults : [returnedResults];

    // A quick and _incomplete_ check for presence of the key properties should suffice. This is
    // not meant to protect against malice, but against errors of module developers. We don't
    // even check the hashes with type-checks.js's isHash function because all we check is if it is
    // there, if this looks like a(n) (Un)VersionedObjectResult return type.
    const everyResultIsOkay: boolean = returnedResults.every(
        (result: AnyObjectCreation): boolean =>
            isObject(result) &&
            isObject(result.obj) &&
            typeof result.hash === 'string' &&
            typeof result.status === 'string'
    );

    if (!everyResultIsOkay) {
        throw new TypeError(
            `Result of Plan ${planHash} not of type Array<AnyObjectCreation>, ` +
            'Plan result: ' + JSON.stringify(returnedResults, null, 4)
        );
    }

    const writerResults: WritersResults = await collectWriterResults(writers);

    planObj.endTime = Date.now();

    // NOTE: The order of asynchronously created results may vary. These arrays are all
    // unsorted, the ONE to-microdata converter will sort the resulting subset of microdata
    // <span> tags for the given property, which may differ from the order here in the
    // arrays (which we cannot rely on).
    planObj.child = writerResults.subPlans.map((child: SHA256Hash): ReferenceObj => ({
        type: 'Reference',
        hash: child
    }));

    planObj.object = writerResults.objects;
    planObj.clob = writerResults.clobs;
    planObj.blob = writerResults.blobs;
    planObj.errors = writerResults.errors.length === 0 ? undefined : writerResults.errors;

    // This is a set less or equal than the hashes of "object" above - but the Plan
    // module does not have to return all object creation results of all objects it
    // creates. It may just return a top level "root" object and not child objects
    // underneath, for example.
    // We save the actual results in order to be able to recreate what the Plan module
    // originally returned. We only needs to remember the hashes because it lets us find the
    // full returned object creation result from the "object" array" which lists _all_
    // object creations performed by the Plan module.
    // NOTE: We assume that unlike the collected results above the order of the results
    // actually returned by the object-creating function matters. This property has
    // "list:'orderedByApp'" set in the Plan recipe (i.e. it is ordered).
    planObj.returns = returnedResults.map((o: AnyObjectCreation): SHA256Hash => o.hash);

    const finalPlanObjMicrodata: string = convertObjToMicrodata(planObj);

    // Create the final Plan object to mark the end of the Plan (transaction). We already have the
    // object and we don't need the details of the result of storing it apart from if it
    // succeeded or not, which we get for free because in case of failure an error is thrown.
    // The Plan object is stored under the hash of the initial Plan object created before the
    // Plan was started, independent of the results logged in the final Plan object.
    const status: ObjectCreationStatus = await writeUTF8TextFile(finalPlanObjMicrodata, planHash);

    // Those two can safely run in parallel.
    await Promise.all([
        deleteFile(planHash, 'tmp'),
        // Since the Plan object contains Reference objects we need to call the handler that writes
        // or updates the reverse maps for the target objects to point to the Plan object, something
        // the regular object storing functions for both versioned and unversioned objects does too
        // but not the low-level storage function that we used above.
        referenceObjectsHandler(
            planObj,
            {
                hash: planHash,
                status
            }
        )
    ]);

    return {
        plan: planObj,
        planHash,
        results: returnedResults
    };
}

/**
 * Loads the Plan module and builds the initial (temporary) Plan object as JS object in memory,
 * it does not save it.
 * @private
 * @param {PlanOptions} planOptions - Plan options passed through from the Plan API function
 * @param {boolean} pure - `true` for pure (idempotent) Plans, `false`for impure Plans
 * @param {string} sArgs - sorted-stringified version of the Plan arguments
 * @returns {Promise<PlanObj>} Resolves with the Plan object (unsaved, just the JS object!)
 */
async function buildInitialPlanObj (
    planOptions: PlanOptions,
    pure: boolean,
    sArgs: string
): Promise<PlanObj> {
    const planStartTime: number = Date.now();

    // The module-loading is "serialized" just in case - unsure if it's actually necessary, but
    // it does not hurt. The result of this first phase is the Plan object and it's hash.
    const moduleLoader: LoadModule = await loadModule(planOptions.module);

    return {
        type: 'Plan',
        // The native JSON.stringify()" results for unordered types like Object depends
        // on insertion order, so the same object can result in different strings. It
        // doesn't even convert Map and Set objects at all, they would just end up as '{}'.
        // Therefore we need a different method, which a) is deterministic (creates the
        // exact same JSON for similar objects that only differ in property insertion
        // order), and b) also handles Map and Set objects.
        parameters: sArgs,
        // Dummy parameter for impure code that depends on external state because it is not
        // idempotent. This parameter leads to creation of a different Plan object for otherwise
        // equal Plan parameters. Its value does not matter as long as it serves that purpose.
        impureParam: pure ? undefined : planStartTime.toString() + Math.random().toString(),
        // Modules loaded from ONE storage will have both name and hash, system modules and
        // core ONE library modules will only have a name and no code hash.
        moduleName: moduleLoader.name,
        // The hash points to a Module object that points to the source code. There is a
        // separate entry for the main module so that we know what the entry point was.
        // THIS IS ONLY SET if the Plan-module is a versioned ONE module. Core ONE library
        // modules like "lib/identity.js" don't have a hash because they are not in ONE storage.
        moduleHash: moduleLoader.hash === undefined ?
            undefined :
            {
                type: 'Reference',
                hash: moduleLoader.hash
            },
        // The dependencies need to be saved for two reasons: A) To include *all*
        // code in the Plan(-hash), not just the main module, and B) to be able to
        // replay the Plan using the exact same code, since code modules could have been
        // updated. When this is turned into microdata "dependency" entries are
        // automatically sorted after having been turned into microdata sub-strings, since
        // this property is declared with "list:'orderedByONE'". This ensures that a random change
        // in sequence still leads to the same crypto-hash of the Plan object. So there is no
        // need to sort here.
        // A) Versioned code modules in ONE storage: these are hashes pointing to "Module"
        // objects which point to code identified by a hash.
        moduleDependency: moduleLoader.moduleDependencies.map(
            (hash: SHA256Hash) => ({
                type: 'Reference',
                hash
            })
        ),
        // B) All other dependencies for which we only have a name, which may be a 3rd party
        // npm package but also a ONE core library module.
        namedDependency: moduleLoader.namedDependencies,
        startTime: planStartTime
    };
}

/**
 * Internal Plan creation function that returns the Plan object and the results of only the
 * versioned objects that were created. There are two public API Plan-creating functions that
 * extract exactly one or many (array) VersionedObjectResult objects from the Plan object
 * and return it. Internally we can use the final Plan object's multitude of details about the
 * Plan.
 * @private
 * @param {PlanOptions} planOptions - Plan options passed through from the Plan API function
 * @param {Array<*>} args - Arguments for the object-creation function of the given Plan module
 * @param {string} sArgs - Stringified `args`
 * @returns {Promise<PlanResult>} Resolves with the results of the Plan
 */
async function createObjectsWithPurePlan (
    planOptions: PlanOptions,
    args: $ReadOnlyArray<any>,
    sArgs: string
    // Flow return type contains "any" to prevent checking of the exact type of
    // "VersionedObjectResult". Since the module cannot be statically checked (provided as
    // string name) Flow cannot determine the type. Callers of this function must use a typecast
    // to the exact type.
): Promise<PlanResult> {
    const planObj: PlanObj = await buildInitialPlanObj(planOptions, true, sArgs);

    // If the Plan object already exists the "status" property of the creation result will be
    // CREATION_STATUS.EXISTS, meaning the exact same Plan already ran.
    // Note: "Existing Plan" !== "currently running Plan", which is why we have the additional
    // check in the calling function. But there is overlap, but the "same Plan is currently
    // running?" check takes precedence (it's in the calling function).
    const planHash: SHA256Hash = await calculatePlanHash(planObj);

    // Pure Plans only depend on the input parameters. If their results already exist there is
    // no need to run their code, we can simply return the previous results.
    // If pure is false there never is a previous Plan object because of the random "impureParam"
    // property that is then included in Plan hash calculation.
    let prevPlan: Void<PlanObj>;

    try {
        prevPlan = await getObjectWithType(planHash, 'Plan');
    } catch (err) {
        if (err.name !== 'FileNotFoundError') {
            throw err;
        }
    }

    if (prevPlan !== undefined) {
        return await handleExistingPurePlan(planHash, prevPlan, planOptions);
    }

    // The "await" (some day) allows a complete async. stacktrace
    return await createNewPlanResult(planOptions, planHash, planObj, args);
}

/**
 * Internal Plan creation function that returns the Plan object and the results of only the
 * versioned objects that were created. There are two public API Plan-creating functions that
 * extract exactly one or many (array) VersionedObjectResult objects from the Plan object
 * and return it. Internally we can use the final Plan object's multitude of details about the
 * Plan.
 * @private
 * @param {PlanOptions} planOptions - Plan options passed through from the Plan API function
 * @param {Array<*>} args - Arguments for the object-creation function of the given Plan module
 * @param {string} sArgs - Stringified `args`
 * @returns {Promise<PlanResult>} Resolves with the results of the Plan
 */
async function createObjectsWithImpurePlan (
    planOptions: PlanOptions,
    args: $ReadOnlyArray<any>,
    sArgs: string
    // Flow return type contains "any" to prevent checking of the exact type of
    // "VersionedObjectResult". Since the module cannot be statically checked (provided as
    // string name) Flow cannot determine the type. Callers of this function must use a typecast
    // to the exact type.
): Promise<PlanResult> {
    const planObj: PlanObj = await buildInitialPlanObj(planOptions, false, sArgs);

    // If the Plan object already exists the "status" property of the creation result will be
    // CREATION_STATUS.EXISTS, meaning the exact same Plan already ran.
    // Note: "Existing Plan" !== "currently running Plan", which is why we have the additional
    // check in the calling function. But there is overlap, but the "same Plan is currently
    // running?" check takes precedence (it's in the calling function).
    const planHash: SHA256Hash = await calculatePlanHash(planObj);

    // The "await" (some day) allows a complete async. stacktrace
    return await createNewPlanResult(planOptions, planHash, planObj, args);
}

/**
 * @private
 * @param {PlanOptions} planOptions - Plan options passed through from the Plan API function
 * @param {*} args - Arguments for the createObjects() function of the Plan module
 * @returns {string} Returns the stringified arguments for the Plan function
 */
function checkPlanParams (
    planOptions: PlanOptions,
    args: $ReadOnlyArray<any>
): string {
    if (!isObject(planOptions)) {
        throw new TypeError('Mandatory paremeter "planOptions" (object) is missing');
    }

    if (
        planOptions.versionMapPolicy !== undefined &&
        (
            !isObject(planOptions.versionMapPolicy) ||
            Object.keys(planOptions.versionMapPolicy).some(
                (key: string) => key !== '*' && !hasRecipe(key)
            )
        )
    ) {
        throw new TypeError(
            'Invalid version map policy ' + JSON.stringify(planOptions.versionMapPolicy) + '.\n' +
            'The version map policy parameter must be an object. The keys must be valid (known)' +
            'ONE object types or "*" for a default policy.'
        );
    }

    // This is for the "parameters" property of the Plan object. Since we won't have the Plan
    // hash until it was written we simply use the two variables that fully determine the Plan
    // hash by themselves: the name of the module and the sorted-stringified parameters. In
    // order to avoid stringifying the arguments twice we simply pass them through to the actual
    // Plan-creating function.
    return stringify(args);
}

/**
 * Wrapper around the Plan functions for executing non-interactive pure and impure Plans. The
 * wrapper creates the the Plan's promise and puts it into a global cache used to detect when
 * the same Plan is being executed twice (right now in memory, this is independent of Plans
 * already finished and results put into storage).
 * @private
 * @param {PlanOptions} planOptions - Plan options passed through from the Plan API function
 * @param {boolean} pure - `true` for pure (idempotent) Plans, `false`for impure Plans
 * @param {*} args - Arguments for the createObjects() function of the Plan module
 * @returns {Promise<PlanResult>} Resolves with the results of the Plan
 */
async function callPlan (
    planOptions: PlanOptions,
    pure: boolean,
    args: $ReadOnlyArray<any>
): Promise<PlanResult> {
    const sArgs: string = checkPlanParams(planOptions, args);

    // Create an ephemeral ID used to prevent running the same Plan, i.e. the exact same code
    // with the exact same arguments, more than once at the same time. Once a Plan's Plan is
    // finished the code in createTempPlanObj() takes care of it, so this is only for
    // currently _running_ Plans.
    // This doesn't rely on the detection of existing Plan objects in createTempPlanObj()
    // because Plan creation can be concurrent and since that check is asynchronous it would not
    // be completely reliable to detect an already running Plan.
    // The purity parameter is not used since it does not influence code or arguments used by
    // the code.
    // This does not consider different versions of the code modules. It does not need to since
    // this is about Plans running right now. They will all get the same modules, and if module
    // version information becomes part of the Plan creation we only need to add the parameter,
    // not the actual versions (hashes of code modules) because again all Plan creations running in
    // parallel will get the same modules if they provide the same arguments. This would only
    // change over time, for example if module version is "Latest" and modules get updated.
    const stringPlanId = `[${planOptions.module}](${sArgs})`;

    const running: Void<Promise<PlanResult>> = runningPlans.get(stringPlanId);

    if (running instanceof Promise) {
        MessageBus.send('alert', `Same Plan is already running: ${stringPlanId})`);
        return running;
    }

    const planPromise: Promise<PlanResult> = pure ?
        createObjectsWithPurePlan(planOptions, args, sArgs) :
        createObjectsWithImpurePlan(planOptions, args, sArgs);

    // ===================================================================================
    // IMPORTANT
    // There must be no "await" before the Plan promise is added to the global cache map!
    // Otherwise it is possible to start a Plan twice, which leads to an error because the
    // same initial Plan object already exists in "tmp" storage.
    // ===================================================================================
    runningPlans.set(stringPlanId, planPromise);

    let planResult: PlanResult;

    try {
        // NOTE: NO "return" FROM THE try/catch because of the "finally"
        planResult = await planPromise;
    } finally {
        runningPlans.delete(stringPlanId);
    }

    return planResult;
}

/**
 * @static
 * @async
 * @see {@link createManyObjectsThroughPurePlan}
 * @param {PlanOptions} planOptions
 * @param {...*} args - Arguments for the createObjects() function of the module. NOTE: The
 * arguments are JSON.stringified, and the string identifies the Plan object. This has two
 * implications:
 * For one, only structures that can be stringified can be used in the parameter list, so the ES
 * 2016 types Map and Set are out, and so are objects with cycles. Second, since Javascript
 * iterates - and therefore stringifies - unordered objects like those of type Object in
 * insertion order, two actually equal objects' JSON representation may differ if the properties
 * where inserted in a different order, which would lead to the creation of a new Plan object
 * instead of finding a previous one. Another thing to keep in mind is that Plan creation
 * assumes "pure functions", meaning the same input always produces the same output (the same
 * ONE object). If the object created by the code depends on parameters not reflected in the
 * parameter list the same Plan object may be created when it should be different ones. This
 * leads to subsequent Plans not being run, because if a Plan already exists and has a result
 * that result is returned without running the code. If object creation depends on external
 * state include dummy parameters, a timestamp for example. Even if they are not used by the
 * code, since they are included in the Plan object they will lead to creation of a new Plan.
 * @returns {Promise<AnyObjectCreation>} Resolves with the results of the Plan as a single
 * {@link VersionedObjectResult} or {@link UnversionedObjectResult} object.
 */
// export async function createManyObjectsThroughInteractivePlan (
//     planOptions: PlanOptions,
//     ...args: $ReadOnlyArray<any>
//     // Flow return type contains "any" to prevent checking of the exact type of
//     // "VersionedObjectResult". Since the module cannot be statically checked (provided as
//     // string name) Flow cannot determine the type. Callers of this function must use a typecast
//     // to the exact type.
// ): Promise<AnyObject> {
//     const sArgs: string = checkPlanParams(planOptions, args);
//
//     // Create an ephemeral ID used to prevent running the same Plan, i.e. the exact same code
//     // with the exact same arguments, more than once at the same time. Once a Plan's Plan is
//     // finished the code in createTempPlanObj() takes care of it, so this is only for
//     // currently _running_ Plans.
//     // This doesn't rely on the detection of existing Plan objects in createTempPlanObj()
//     // because Plan creation can be concurrent and since that check is asynchronous it would not
//     // be completely reliable to detect an already running Plan.
//     // The purity parameter is not used since it does not influence code or arguments used by
//     // the code.
//     // This does not consider different versions of the code modules. It does not need to since
//     // this is about Plans running right now. They will all get the same modules, and if module
//     // version information becomes part of the Plan creation we only need to add the parameter,
//     // not the actual versions (hashes of code modules) because again all Plan creations running
// in // parallel will get the same modules if they provide the same arguments. This would only //
// change over time, for example if module version is "Latest" and modules get updated. const
// stringPlanId = `[${planOptions.module}](${sArgs})`;  const running: Void<Promise<PlanResult>> =
// runningPlans.get(stringPlanId);  if (running instanceof Promise) { MessageBus.send('alert',
// `Same Plan is already running: ${stringPlanId})`); return running; }  const {hash, status}:
// FileCreation = await createTempPlanObj( planOptions, false, sArgs );  const planPromise = await
// createNewPlanResult(planOptions, hash, planStartTime, args);  runningPlans.set(stringPlanId,
// planPromise);  let planResult: PlanResult;  try { // NOTE: NO "return" FROM THE try/catch
// because of the "finally" planResult = await planPromise; } finally {
// runningPlans.delete(stringPlanId); }  return planResult; }

/**
 * Plan does not exist:
 *   - Execute the code which saves objects using the Storage Write API provided by the Plan, and
 *     + Object does not exist: Create the object (which may be a completely new object or a new
 *       version of an existing one) and return the object
 *     + Object already exists: return the existing object.
 *
 * Plan (and the objects it created) already exist:
 *   - Return the existing objects
 *
 * Plan exists in temporary storage but not in object storage:
 *   - The Plan either is still being executed, in which case the promise for this currently
 *     running Plan is returned, or it was aborted before finishing, in which case we
 *     + Return a rejected promise with an Error.
 *
 * **Important:** If the code might create different objects even for the exact same arguments
 * because it is not a "pure function", meaning its return value depends on more than just its
 * arguments, additional "dummy" parameters must be added, even if they remain unused. This is
 * to ensure a different Plan object is created. For example, if the code and the arguments say
 * "retrieve all new messages from an IMAP server" one could include a timestamp dummy
 * parameter. Without it the exact same Plan object as the last time this was run is created -
 * which would lead ONE to deliver the result from last time and not even run the code. ONE does
 * not know about implicit dependencies that are not made visible in the interface (the
 * arguments to the object creation function).
 * @static
 * @async
 * @param {PlanOptions} planOptions
 * @param {...*} args - Arguments for the createObjects() function of the module. NOTE: The
 * arguments are JSON.stringified, and the string identifies the Plan object. This has two
 * implications:
 * For one, only structures that can be stringified can be used in the parameter list, so the ES
 * 2016 types Map and Set are out, and so are objects with cycles. Second, since Javascript
 * iterates - and therefore stringifies - unordered objects like those of type Object in
 * insertion order, two actually equal objects' JSON representation may differ if the properties
 * where inserted in a different order, which would lead to the creation of a new Plan object
 * instead of finding a previous one. Another thing to keep in mind is that Plan creation
 * assumes "pure functions", meaning the same input always produces the same output (the same
 * ONE object). If the object created by the code depends on parameters not reflected in the
 * parameter list the same Plan object may be created when it should be different ones. This
 * leads to subsequent Plans not being run, because if a Plan already exists and has a result
 * that result is returned without running the code. If object creation depends on external
 * state include dummy parameters, a timestamp for example. Even if they are not used by the
 * code, since they are included in the Plan object they will lead to creation of a new Plan.
 * @returns {Promise<Array<AnyObjectCreation>>} Resolves with the results of the Plan as an array
 * of {@link VersionedObjectResult} or {@link UnversionedObjectResult} objects.
 */
export async function createManyObjectsThroughPurePlan (
    planOptions: PlanOptions,
    ...args: $ReadOnlyArray<any>
    // Flow return type contains "any" to prevent checking of the exact type of
    // "VersionedObjectResult". Since the module cannot be statically checked (provided as
    // string name) Flow cannot determine the type. Callers of this function must use a typecast
    // to the exact type.
): Promise<Array<any>> {
    const planResult: PlanResult = await callPlan(planOptions, true, args);

    // Throw away the Plan object which is there for internal uses.
    return planResult.results;
}

/**
 * This function is a frontend for
 * {@link module:plan.createManyObjects|createManyObjects}
 * which checks that there really is exactly one {@link VersionedObjectResult} and returns
 * that object. For a full description
 * @see {@link module:plan.createManyObjects|createManyObjects}
 * @static
 * @async
 * @param {PlanOptions} planOptions
 * @param {...*} args - Arguments for the createObjects() function of the module. NOTE: The
 * arguments are JSON.stringified, and the string identifies the Plan object. This has two
 * implications:
 * For one, only structures that can be stringified can be used in the parameter list, so the ES
 * 2016 types Map and Set are out, and so are objects with cycles. Second, since Javascript
 * iterates - and therefore stringifies - unordered objects like those of type Object in
 * insertion order, two actually equal objects' JSON representation may differ if the properties
 * where inserted in a different order, which would lead to the creation of a new Plan object
 * instead of finding a previous one. Another thing to keep in mind is that Plan creation
 * assumes "pure functions", meaning the same input always produces the same output (the same
 * ONE object). If the object created by the code depends on parameters not reflected in the
 * parameter list the same Plan object may be created when it should be different ones. This
 * leads to subsequent Plans not being run, because if a Plan already exists and has a result
 * that result is returned without running the code. If object creation depends on external
 * state include dummy parameters, a timestamp for example. Even if they are not used by the
 * code, since they are included in the Plan object they will lead to creation of a new Plan.
 * @returns {Promise<AnyObjectCreation>} Resolves with the results of the Plan as a single
 * {@link VersionedObjectResult} or {@link UnversionedObjectResult} object.
 */
export async function createSingleObjectThroughPurePlan (
    planOptions: PlanOptions,
    ...args: $ReadOnlyArray<any>
    // Flow return type contains "any" to prevent checking of the exact type of
    // "VersionedObjectResult". Since the module cannot be statically checked (provided as
    // string name) Flow cannot determine the type.
): Promise<any> {
    const planResult: PlanResult = await callPlan(planOptions, true, args);

    if (planResult.results.length === 1) {
        // Throw away the Plan object which is there for internal uses.
        return planResult.results[0];
    }

    throw Error(
        `Plan module ${planOptions.module} returned ${planResult.results.length} objects instead of 1`
    );
}

/**
 * @static
 * @async
 * @see {@link createManyObjectsThroughPurePlan}
 * @param {PlanOptions} planOptions
 * @param {...*} args - Arguments for the createObjects() function of the module. NOTE: The
 * arguments are JSON.stringified, and the string identifies the Plan object. This has two
 * implications:
 * For one, only structures that can be stringified can be used in the parameter list, so the ES
 * 2016 types Map and Set are out, and so are objects with cycles. Second, since Javascript
 * iterates - and therefore stringifies - unordered objects like those of type Object in
 * insertion order, two actually equal objects' JSON representation may differ if the properties
 * where inserted in a different order, which would lead to the creation of a new Plan object
 * instead of finding a previous one. Another thing to keep in mind is that Plan creation
 * assumes "pure functions", meaning the same input always produces the same output (the same
 * ONE object). If the object created by the code depends on parameters not reflected in the
 * parameter list the same Plan object may be created when it should be different ones. This
 * leads to subsequent Plans not being run, because if a Plan already exists and has a result
 * that result is returned without running the code. If object creation depends on external
 * state include dummy parameters, a timestamp for example. Even if they are not used by the
 * code, since they are included in the Plan object they will lead to creation of a new Plan.
 * @returns {Promise<AnyObjectCreation>} Resolves with the results of the Plan as a single
 * {@link VersionedObjectResult} or {@link UnversionedObjectResult} object.
 */
export async function createManyObjectsThroughImpurePlan (
    planOptions: PlanOptions,
    ...args: $ReadOnlyArray<any>
    // Flow return type contains "any" to prevent checking of the exact type of
    // "VersionedObjectResult". Since the module cannot be statically checked (provided as
    // string name) Flow cannot determine the type. Callers of this function must use a typecast
    // to the exact type.
): Promise<Array<any>> {
    const planResult: PlanResult = await callPlan(planOptions, false, args);

    // Throw away the Plan object which is there for internal uses.
    return planResult.results;
}

/**
 * @static
 * @async
 * @see {@link createSingleObjectThroughPurePlan}
 * @param {PlanOptions} planOptions
 * @param {...*} args - Arguments for the createObjects() function of the module. NOTE: The
 * arguments are JSON.stringified, and the string identifies the Plan object. This has two
 * implications:
 * For one, only structures that can be stringified can be used in the parameter list, so the ES
 * 2016 types Map and Set are out, and so are objects with cycles. Second, since Javascript
 * iterates - and therefore stringifies - unordered objects like those of type Object in
 * insertion order, two actually equal objects' JSON representation may differ if the properties
 * where inserted in a different order, which would lead to the creation of a new Plan object
 * instead of finding a previous one. Another thing to keep in mind is that Plan creation
 * assumes "pure functions", meaning the same input always produces the same output (the same
 * ONE object). If the object created by the code depends on parameters not reflected in the
 * parameter list the same Plan object may be created when it should be different ones. This
 * leads to subsequent Plans not being run, because if a Plan already exists and has a result
 * that result is returned without running the code. If object creation depends on external
 * state include dummy parameters, a timestamp for example. Even if they are not used by the
 * code, since they are included in the Plan object they will lead to creation of a new Plan.
 * @returns {Promise<AnyObjectCreation>} Resolves with the results of the Plan as a single
 * {@link VersionedObjectResult} or {@link UnversionedObjectResult} object.
 */
export async function createSingleObjectThroughImpurePlan (
    planOptions: PlanOptions,
    ...args: $ReadOnlyArray<any>
    // Flow return type contains "any" to prevent checking of the exact type of
    // "VersionedObjectResult". Since the module cannot be statically checked (provided as
    // string name) Flow cannot determine the type.
): Promise<any> {
    const planResult: PlanResult = await callPlan(planOptions, false, args);

    if (planResult.results.length === 1) {
        // Throw away the Plan object which is there for internal uses.
        return planResult.results[0];
    }

    throw Error(
        `Plan module ${planOptions.module} returned ${planResult.results.length} objects instead of 1`
    );
}
