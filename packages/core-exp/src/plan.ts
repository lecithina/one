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

declare module '@OneObjectInterfaces' {
    /**
     * This interface is a helper type is defined in `@OneCoreTypes.d.ts` to allow adding types to
     * calls to Plan modules. Since Plan modules are resolved and called dynamically those calls
     * normally are untyped, or only have a lower bound type {@link AnyObjectCreation} (or
     * {@link AnyObjectCreation[]}).
     *
     * However, by adding to this global helper type using the same namespace and declaration
     * merging, same as adding to the ONE object types, users of this library can define the
     * inputs and outputs of their Plan modules in a central place. Those types have to be
     * carefully created, checked and maintained, because TypeScript has no way of detecting if
     * they are correct. However, this has to be done only once which is still vastly superior
     * over not having any types at all (apart from the lower bound).
     *
     * Example for an entry:
     *
     * ```
     * '@one/access': {
     *     args: any;
     *     result: VersionedObjectResult<Access | IdAccess>[];
     *  };
     * ```
     *
     * This says that when the "`module`" Plan option selecting the module to execute is set to
     * "`@one/access`" the Plan's return type will be based on the type
     * `VersionedObjectResult<Access | IdAccess>[]`. Only "based on" because depending on
     * whether you use the single-value or the array-value returning Plan creation function you
     * may get the created array or the element inside of that array (only if there was only
     * one!) returned.
     * @global
     * @typedef {object} PlanResultTypes
     * @property {AnyObjectCreation} Plan-module-name - Key is the name of a Plan module. The
     * corresponding value is the return type of that module's `createObjects()` function.
     */
    export interface PlanResultTypes {
        '@one/access': {
            args: any;
            result: Array<VersionedObjectResult<Access | IdAccess>>;
        };
        '@one/identity': {
            args: any;
            result: any[];
        };
        '@one/instance-creator': {
            args: any;
            result: VersionedObjectResult<Instance>;
        };
        '@one/instance-updater': {
            args: any;
            result: VersionedObjectResult<Instance>;
        };
        '@one/chum-sync': {
            args: any;
            result: VersionedObjectResult<Chum>;
        };
        '@one/module-importer': {
            args: any;
            result: VersionedObjectResult<Module>;
        };

        [module: string]: {
            args: any;
            result: AnyObjectCreation | AnyObjectCreation[] | void;
        };
    }
}

import type {PlanResultTypes} from '@OneObjectInterfaces';

/**
 * A shortcut to the "result" property in @OneCoreType.d.ts virtual interface
 * `{@link PlanResultTypes}`
 * for the given key, which is a Plan module name (string). **You probably never need to use
 * this type directly yourself.** It is used "under the hood" in the plan module.<br>
 *
 * **This is the raw return type of the Plan module.** Since the Plan module internally wraps
 * single values in an array one can use either the single-value or the array-value returning
 * Plan-creation function for any module:
 *
 * - Plan module returns single value, called with createSingleValue Plan function: Returns that
 * value (internally wrapped in an array, but it is unwrapped before it is returned)
 * - Plan module returns single value, called with createManyValues Plan function: Returns that
 * value wrapped in an array
 * - Plan module returns array of values, called with createSingleValue Plan function: Returns the
 * first value in the array (after checking that there only was one value or an error is thrown)
 * - Plan module returns array of values, called with createManyValues Plan function: Returns that
 * array
 *
 * Special case:
 * - Plan returns nothing (`void`): Returns `void` if called through createSingleValue or an
 * empty array when called through createManyValues. Note that Plans may create objects without
 * returning those results, so this return value says nothing about whether or not any objects
 * were created. If there were they are all registered in the final {@link Plan} object though.
 *
 * If a Plan module creates more than one value but the createSingleValue Plan function is used
 * an error is thrown during runtime. That means we do not enforce a match during static type
 * checks but wait until runtime to see what the Plan module actually does.
 * This is useful if a Plan module _may_ create more than one objects, so it's return type is an
 * array, but when you call it you know because of the parameters that there will be only a
 * single object. In that case this mechanism lets you use the more convenient single value
 * returning function despite the module being typed as having an array return.
 * @global
 * @typedef {(AnyObjectCreation|AnyObjectCreation[]|void)} PlanReturnType
 */
export type PlanReturnType<M extends string> = PlanResultTypes[M]['result'];

/**
 * An _array value_ shortcut to the "result" property in @OneCoreType.d.ts virtual interface
 * `PlanResultTypes` for the given key, which is a Plan module name (string).
 * If the type written there is an array value this becomes the returned type, if it is a single
 * value (of AnyObjectCreation) an array-version of the type is returned
 * Also see {@link PlanReturnType}
 * @private
 * @typedef {(AnyObjectCreation|AnyObjectCreation[]|void)} PlanReturnTypeSingle
 */
export type PlanReturnTypeMany<M extends string> = PlanResultTypes[M]['result'] extends any[]
    ? PlanResultTypes[M]['result']
    : PlanResultTypes[M]['result'] extends void
    ? AnyObjectCreation[]
    : PlanResultTypes[M]['result'] extends VersionedObjectResult | UnversionedObjectResult
    ? Array<PlanResultTypes[M]['result']>
    : never;

/**
 * A _single value_ shortcut to the "result" property in @OneCoreType.d.ts virtual interface
 * `PlanResultTypes` for the given key, which is a Plan module name (string).
 * If the type written there is a single value this becomes the returned type, if it is an array
 * (of AnyObjectCreation) the first item's type is returned.
 * Also see {@link PlanReturnType}
 * @private
 * @typedef {(AnyObjectCreation|AnyObjectCreation[]|void)} PlanReturnTypeSingle
 */
export type PlanReturnTypeSingle<M extends string> = PlanResultTypes[M]['result'] extends any[]
    ? PlanResultTypes[M]['result'][0]
    : PlanResultTypes[M]['result'];

/**
 * The result of a "Plan" is returned in this form from the helper methods so that the Plan
 * object can be included. The public API only gets to see the VersionedObjectResult array.
 * @private
 * @typedef {object} PlanResult
 * @property {Plan} plan - A Plan object containing the results
 * @property {SHA256Hash} planHash - The hash of the final Plan object
 * @property {PlanReturnTypeMany} results - The results _actually returned_ by the Plan
 * function (not all file creation results, or any, need to be returned). Internally this
 * _always_ is an array (if the Plan returns a single item it is wrapped in an array).
 */
export interface PlanResult<M extends string = string> {
    plan: Plan;
    planHash: SHA256Hash<Plan>;
    results: PlanReturnTypeMany<M>;
}

/**
 * The raw object/file creation results intercepted from write calls for objects (both versioned
 * and unversioned), CLOBs and BLOBs, and calls of sub-plans. This is the input to
 * {@link collectWriterResults} which processes the raw results and sorts any rejected promises
 * into an extra key &mdash; see {@link WritersResults} for the final result.
 * @private
 * @typedef {object} PlanWritersPromises
 * @property {Array<Promise<AnyObjectCreation>>} objects - Versioned and unversioned object
 * creations (pending, fulfilled and rejected promises)
 * @property {Array<Promise<FileCreation>>} blobs - BLOB file creations (pending, fulfilled and
 * rejected promises)
 * @property {Array<Promise<FileCreation>>} clobs - CLOB file creations (pending, fulfilled and
 * rejected promises)
 * @property {Array<Promise<PlanResult>>} subPlans - Calls to Plan creation from within the
 * current Plan (pending, fulfilled and rejected promises)
 */
export interface PlanWritersPromises {
    objects: Array<Promise<AnyObjectCreation<any>>>;
    blobs: Array<Promise<FileCreation<BLOB>>>;
    clobs: Array<Promise<FileCreation<CLOB>>>;
    subPlans: Array<Promise<PlanResult<any>>>;
}

/**
 * An object with **never-rejecting promises** of {@link allSettled} results. All promise
 * rejections are sorted into the "`errors`" property. The arrays of write results on the other
 * keys contain all the successful write results.
 * By the time this object is returned _all_ promises will be either fulfilled or rejected, none
 * will be _pending_.
 * @private
 * @typedef {object} WritersResults
 * @property {ObjectCreationResult[]} objects - Versioned and unversioned object creations
 * (only fulfilled promises)
 * @property {BlobCreationResult[]} blobs - BLOB file creations (only fulfilled promises)
 * @property {ClobCreationResult[]} clobs - CLOB file creations (only fulfilled promises)
 * @property {SHA256Hash[]} subPlans - Sub-Plans (only fulfilled promises)
 * @property {Error[]} errors - Rejected promises (all types)
 */
export interface WritersResults {
    objects: ObjectCreationResult[];
    blobs: BlobCreationResult[];
    clobs: ClobCreationResult[];
    subPlans: Array<SHA256Hash<Plan>>;
    errors: Error[];
}

import {createError} from './errors';
import {load as loadModule, requireModule} from './module-loader';
import {hasRecipe} from './object-recipes';
import {convertObjToMicrodata} from './object-to-microdata';
import {handleExistingPurePlan} from './plan-existing-results';
import {calculatePlanHash} from './plan-hash';
import {createPlanStorageAPI} from './plan-storage-api';
import type {
    Access,
    BLOB,
    BlobCreationResult,
    Chum,
    CLOB,
    ClobCreationResult,
    IdAccess,
    Instance,
    Module,
    ObjectCreationResult,
    Plan
} from './recipes';
import type {
    AnyObjectCreation,
    FileCreation,
    PlanOptions,
    UnversionedObjectResult,
    VersionedObjectResult
} from './storage';
import {CREATION_STATUS} from './storage-base-common';
import {referenceObjectsHandler} from './storage-references-handler';
import {getObjectWithType} from './storage-unversioned-objects';
import {writeUTF8TextFile} from './system/storage-base';
import {deleteFile} from './system/storage-base-delete-file';
import {allSettled, AllSettledStatus, timeout} from './util/promise';
import {stringify} from './util/sorted-stringify';
import type {SHA256Hash} from './util/type-checks';
import {isFunction, isObject, isString} from './util/type-checks-basic';

// import {createMessageBus} from './message-bus';
// const MessageBus = createMessageBus('plan');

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
 * @returns {WritersResults} - Returns an object with **never-rejecting** promises, and one
 * `errors`key with any errors (instead of rejected promises)
 */
async function collectWriterResults(writers: PlanWritersPromises): Promise<WritersResults> {
    const [objectsResults, blobsResults, clobsResults, subPlansResults] = await Promise.all([
        allSettled(writers.objects),
        allSettled(writers.blobs),
        allSettled(writers.clobs),
        allSettled(writers.subPlans)
    ]);

    const errors: Error[] = [];

    // NOTE: Since we don't handle the errors - we are a 3rd party only listening in to the
    // object creation - we don't need to have catch-handlers.

    return {
        objects: objectsResults.reduce((acc, o) => {
            if (o.status === AllSettledStatus.REJECTED) {
                errors.push(o.reason);
            } else {
                acc.push({
                    // We want a hash link to the ONE object in here so that reverse maps
                    // from the referenced objects back to the referencing Plan object
                    // (where these values are used) is created. This makes it easy to
                    // answer the question for any given versioned ONE object "Which Plan(s)
                    // created this object?"
                    reference: o.value.hash,
                    type: o.value.obj.$type$,
                    status: o.value.status,
                    idHash: o.value.idHash,
                    timestamp: o.value.timestamp
                });
            }

            return acc;
        }, [] as ObjectCreationResult[]),

        clobs: clobsResults.reduce((acc, o) => {
            if (o.status === AllSettledStatus.REJECTED) {
                errors.push(o.reason);
            } else {
                acc.push({
                    reference: o.value.hash,
                    status: o.value.status
                });
            }

            return acc;
        }, [] as ClobCreationResult[]),

        blobs: blobsResults.reduce((acc, o) => {
            if (o.status === AllSettledStatus.REJECTED) {
                errors.push(o.reason);
            } else {
                acc.push({
                    reference: o.value.hash,
                    status: o.value.status
                });
            }

            return acc;
        }, [] as BlobCreationResult[]),

        // If their promise didn't reject those Plans are finished and they have a Plan
        // object with the collected results in storage. That's why all we need is the Plan
        // hash, anything else can be obtained from the Plan object of the respective sub-Plan.
        // Plan-rollback can simply use recursion.
        subPlans: subPlansResults.reduce((acc, o) => {
            if (o.status === AllSettledStatus.REJECTED) {
                errors.push(o.reason);
            } else {
                acc.push(o.value.planHash);
            }

            return acc;
        }, [] as Array<SHA256Hash<Plan>>),

        errors
    };
}

/**
 * Executes the Plan module's object creation function of *non-interactive Plans* which return a
 * promise resolving with the Plans results.
 * @private
 * @param {PlanOptions} planOptions - Plan options passed through from the Plan API function
 * @param {SHA256Hash} planHash - The SHA-256 of the Plan object for this Plan.
 * @param {Plan} planObj - The initial Plan object written to temporary storage
 * @param {Array<*>} args - Arguments for the object-creation function of the given Plan module
 * @returns {Promise<PlanResult>} Resolves with the results of the Plan
 */
async function createNewPlanResult<M extends string>(
    planOptions: PlanOptions<M>,
    planHash: SHA256Hash<Plan>,
    planObj: Plan,
    args: readonly any[]
): Promise<PlanResult<M>> {
    const initialPlanObjMicrodata = convertObjToMicrodata(planObj);
    const planStatus = await writeUTF8TextFile(initialPlanObjMicrodata, planHash, 'tmp');

    // Unexpected: This should never happen if temp. storage was cleaned and aborted Plans
    // handled on instance initialization.
    if (planStatus === CREATION_STATUS.EXISTS) {
        throw createError('PL-NP1', {planHash, module: planOptions.module});
    }

    // Function given to the module which it can use to store objects. It lets us keep track of all
    // object creation actions of the module.
    const {api: writeStorageApi, writers} = createPlanStorageAPI(
        planOptions,
        planHash,
        // Sending them as direct parameters instead of using module exports: 1) Avoid circular
        // import, 2) since all exports are global, i.e. all other code can see and use all
        // exports, not exporting them is a code encapsulation measure to ensure only the code
        // that is supposed to see these functions gets a pointer.
        checkPlanParams,
        createObjectsWithPurePlan,
        createObjectsWithImpurePlan
    );

    // Synchronous - modules are pre-loaded. This happened below at the beginning of
    // buildInitialPlanObj.
    const moduleExports = requireModule(planOptions.module);

    if (!isObject(moduleExports) || !isFunction(moduleExports.createObjects)) {
        throw createError('PL-NP2', {planHash, module: planOptions.module});
    }

    // WARNING: Here we create a dangling promise - if it rejects before we reach a "catch"
    // statement it would be unhandled. THERE MUST BE NO "await" BETWEEN PROMISE CREATION AND
    // "catch" (any synchronous code is fine).
    const objectCreatingPromise: Promise<PlanReturnType<M>> = moduleExports.createObjects(
        writeStorageApi,
        ...args
    );

    // A Plan module's object creation function is only allowed to return object creation
    // results, nothing else. It does not have to return all objects it created, e.g. it can
    // choose to only return a/the top level object of a tree it creates.
    // INITIALIZE WITH EMPTY ARRAY: Makes after-processing easier because it always is an array,
    // even if there was Plan failure (remains empty) or if the Plan only created a single object.
    let returnedResults: PlanReturnTypeMany<M> | undefined;

    // This returns the Plan promise if there is no timeout.
    // NOTE: A timeout does not cancel the object creating function! It merely returns the
    // rejection from the timeout instead of waiting for the result of the original promise.
    try {
        const planReturns = await timeout(
            planOptions.timeout,
            objectCreatingPromise,
            `Plan ${planHash} (${planOptions.module}) timed out`
        );

        returnedResults = (Array.isArray(planReturns)
            ? planReturns
            : planReturns === undefined
            ? []
            : [planReturns]) as PlanReturnTypeMany<M>;
    } catch (err) {
        // PLAN ABORTED (either timeout or a rejected Plan promise from within the Plan function)
        try {
            // If this was a timeout the rollback needs to wait for the object creating function
            // to fulfill or reject its promise - the timeout did not cancel that function!
            // That's why we have to make sure the object creating function is finished: If there
            // was a timeout the function is still running! We cannot cancel running (or scheduled
            // to run through an event) functions from other functions. When this is over we know
            // the writers will all have finished and we don't miss anything that needs to be
            // considered in the rollback of the Plan.
            // Waiting for the result and catching errors also prevents "uncaught promise rejection"
            // errors if the rejection comes not from the timeout function but from the object
            // creating function.
            await objectCreatingPromise;
        } catch (ignore) {
            // Right here we don't care about what the result actually is, only that the Plan is
            // finished and that its promise has a(ny) result.
            // If the outer error "err" is from the timeout than that's the primary error that
            // should be reported, if the outer error is from the object-creation promise it is
            // exactly the same as the one we ignore here so it will already be remembered and
            // reported by the outer code. In either case we can ignore this inner error.
        }

        await deleteFile(planHash, 'tmp');

        err.planHash = planHash;

        // - Error from the rejected promise of the Plan's createObjects() function
        // - Error from the timeout() function
        // - undefined - no error
        // NOTE: Errors of the Plan are independent of errors in the intercepted storage write
        // functions, unless the Plan's code let's them bubble up and cause this Plan failure.
        throw err;
    }

    const writerResults = await collectWriterResults(writers);

    planObj.endTime = Date.now();

    // NOTE: The order of asynchronously created results may vary. These arrays are all
    // unsorted, the ONE to-microdata converter will sort the resulting subset of microdata
    // <span> tags for the given property, which may differ from the order here in the
    // arrays (which we cannot rely on).
    planObj.child = writerResults.subPlans;

    planObj.object = writerResults.objects;
    planObj.clob = writerResults.clobs;
    planObj.blob = writerResults.blobs;
    planObj.errors = writerResults.errors;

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
    planObj.returns = (returnedResults as AnyObjectCreation[]).map(o => {
        // A quick and _incomplete_ check for presence of the key properties should suffice. This
        // is not meant to protect against malice, but against errors of module developers. We don't
        // even check the hashes with type-checks.js's isHash function because all we check is if
        // it is there, if this looks like a(n) (Un)VersionedObjectResult return type.
        if (
            isObject(o) &&
            isObject(o.obj) &&
            isString(o.hash) &&
            isString(o.status) &&
            writerResults.objects.find(objs => objs.reference === o.hash) !== undefined
        ) {
            return o.hash;
        }

        throw createError('PL-NP3', {planHash, returnedResults});
    });

    // We cannot use the storeUnversionedObject method because that method does not allow
    // setting a different name (hash) for the object/file.
    const finalPlanObjMicrodata = convertObjToMicrodata(planObj);

    // Create the final Plan object to mark the end of the Plan (transaction). We already have the
    // object and we don't need the details of the result of storing it apart from if it
    // succeeded or not, which we get for free because in case of failure an error is thrown.
    // The Plan object is stored under the hash of the initial Plan object created before the
    // Plan was started, independent of the results logged in the final Plan object.
    const status = await writeUTF8TextFile(finalPlanObjMicrodata, planHash);

    // Those two can safely run in parallel.
    await Promise.all([
        deleteFile(planHash, 'tmp'),
        // Since the Plan object contains hash links we need to call the handler that writes
        // or updates the reverse maps for the target objects to point to the Plan object, something
        // the regular object storing functions for both versioned and unversioned objects does too
        // but not the low-level storage function that we used above.
        referenceObjectsHandler(planObj, {
            hash: planHash,
            status
        })
    ]);

    return {
        plan: planObj,
        planHash,
        results: returnedResults
    };
}

let counterForPurePlanDummyParam = 0;

/**
 * Loads the Plan module and builds the initial (temporary) Plan object as JS object in memory,
 * it does not save it.
 * @private
 * @param {PlanOptions} planOptions - Plan options passed through from the Plan API function
 * @param {boolean} pure - `true` for pure (idempotent) Plans, `false`for impure Plans
 * @param {Array<*>} args - Arguments for the object-creation function of the given Plan module
 * @returns {Promise<Plan>} Resolves with the Plan object (unsaved, just the JS object!)
 */
async function buildInitialPlanObj(
    planOptions: PlanOptions,
    pure: boolean,
    args: readonly unknown[]
): Promise<Plan> {
    const planStartTime = Date.now();

    // The module-loading is "serialized" just in case - unsure if it's actually necessary, but
    // it does not hurt. The result of this first phase is the Plan object and it's hash.
    const moduleLoader = await loadModule(planOptions.module);

    return {
        $type$: 'Plan',
        // The native JSON.stringify()" results for unordered types like Object depends
        // on insertion order, so the same object can result in different strings. It
        // doesn't even convert Map and Set objects at all, they would just end up as '{}'.
        // Therefore we need a different method, which a) is deterministic (creates the
        // exact same JSON for similar objects that only differ in property insertion
        // order), and b) also handles Map and Set objects.
        parameters: stringify(args),
        // Dummy parameter for impure code that depends on external state because it is not
        // idempotent. This parameter leads to creation of a different Plan object for otherwise
        // equal Plan parameters. Its value does not matter as long as it serves that purpose.
        impureParam: pure ? undefined : `${planStartTime}-${counterForPurePlanDummyParam++}`,
        // Modules loaded from ONE storage will have both name and hash, system modules and
        // core ONE library modules will only have a name and no code hash.
        moduleName: moduleLoader.name,
        // The hash points to a Module object that points to the source code. There is a
        // separate entry for the main module so that we know what the entry point was.
        // THIS IS ONLY SET if the Plan-module is a versioned ONE module. Core ONE library
        // modules like "lib/identity.js" don't have a hash because they are not in ONE storage.
        moduleHash: moduleLoader.hash === undefined ? undefined : moduleLoader.hash,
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
        moduleDependency: moduleLoader.moduleDependencies,
        // B) All other dependencies for which we only have a name, which may be a 3rd party
        // npm package but also a ONE core library module.
        namedDependency: moduleLoader.namedDependencies,
        startTime: planStartTime
    };
}

/**
 * @private
 * @param {PlanOptions} planOptions - Plan options passed through from the Plan API function
 * @returns {undefined} Returns `undefined`
 * @throws {Error} Throws a `Error` if a problem is detected with a Plan function argument
 */
function checkPlanParams(planOptions: PlanOptions): void {
    if (!isObject(planOptions)) {
        throw createError('PL-CPLP1');
    }

    if (
        planOptions.versionMapPolicy !== undefined &&
        (!isObject(planOptions.versionMapPolicy) ||
            Object.keys(planOptions.versionMapPolicy).some(key => key !== '*' && !hasRecipe(key)))
    ) {
        throw createError('PL-CPLP2', {policy: planOptions.versionMapPolicy});
    }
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
 * @returns {Promise<PlanResult>} Resolves with the results of the Plan
 */
async function createObjectsWithPurePlan<M extends string>(
    planOptions: PlanOptions<M>,
    args: readonly any[]
): Promise<PlanResult<M>> {
    checkPlanParams(planOptions);

    const planObj = await buildInitialPlanObj(planOptions, true, args);
    const planHash = await calculatePlanHash(planObj);

    // 2. Check if such a pure Plan was run (and finished) previously
    // Pure Plans only depend on the input parameters. If their results already exist there is
    // no need to run their code, we can simply return the previous results.
    // If pure is false there never is a previous Plan object because of the random "impureParam"
    // property that is then included in Plan hash calculation.
    let prevPlan;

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
 * @returns {Promise<PlanResult>} Resolves with the results of the Plan
 */
async function createObjectsWithImpurePlan<M extends string>(
    planOptions: PlanOptions<M>,
    args: readonly any[]
): Promise<PlanResult<M>> {
    checkPlanParams(planOptions);

    const planObj = await buildInitialPlanObj(planOptions, false, args);
    const planHash = await calculatePlanHash(planObj);

    return await createNewPlanResult(planOptions, planHash, planObj, args);
}

/**
 * See module `storage`
 * @static
 * @async
 * @param {PlanOptions} planOptions
 * @param {...*} args
 * @returns {Promise<AnyObjectCreation[]>}
 */
export async function createManyObjectsThroughPurePlan<M extends string>(
    planOptions: PlanOptions<M>,
    ...args: readonly any[]
): Promise<PlanReturnTypeMany<M>> {
    const planResult = await createObjectsWithPurePlan(planOptions, args);
    return planResult.results;
}

/**
 * See module `storage`
 * @static
 * @async
 * @param {PlanOptions} planOptions
 * @param {...*} args
 * @returns {Promise<AnyObjectCreation>}
 */
export async function createSingleObjectThroughPurePlan<M extends string>(
    planOptions: PlanOptions<M>,
    ...args: readonly any[]
): Promise<PlanReturnTypeSingle<M>> {
    const planResult = await createObjectsWithPurePlan(planOptions, args);

    if (planResult.results.length === 1) {
        return planResult.results[0] as PlanReturnTypeSingle<M>;
    }

    throw createError('PL-SOPP1', {module: planOptions.module, nr: planResult.results.length});
}

/**
 * See module `storage`
 * @static
 * @async
 * @param {PlanOptions} planOptions
 * @param {...*} args
 * @returns {Promise<AnyObjectCreation>}
 */
export async function createManyObjectsThroughImpurePlan<M extends string>(
    planOptions: PlanOptions<M>,
    ...args: readonly any[]
): Promise<PlanReturnTypeMany<M>> {
    const planResult = await createObjectsWithImpurePlan(planOptions, args);
    return planResult.results;
}

/**
 * See module `storage`
 * @static
 * @async
 * @param {PlanOptions} planOptions
 * @param {...*} args
 * @returns {Promise<AnyObjectCreation>}
 */
export async function createSingleObjectThroughImpurePlan<M extends string>(
    planOptions: PlanOptions<M>,
    ...args: readonly any[]
): Promise<PlanReturnTypeSingle<M>> {
    const planResult = await createObjectsWithImpurePlan(planOptions, args);

    if (planResult.results.length === 1) {
        return planResult.results[0] as PlanReturnTypeSingle<M>;
    }

    throw createError('PL-SOIP1', {module: planOptions.module, nr: planResult.results.length});
}
