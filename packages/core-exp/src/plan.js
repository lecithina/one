// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {LoadModule} from './module-loader.js';
import type {
    PlanEndObj,
    PlanObj,
    ObjectCreationResult,
    ReferenceObj
} from './core-types.js';
import type {PlanStorageApiAndWriters} from './plan-storage-api.js';
import type {
    AnyObjectCreation,
    FileCreation,
    FileCreationStatus,
    ObjectCreationStatus,
    PlanOptions
} from './storage.js';
import type {Void} from './type-checks.js';

/**
 * The result of a "Plan" is returned in this form from the helper methods so that the PlanEnd
 * object can be included. The public API only gets to see the VersionedObjectResult array.
 * @private
 * @typedef {Object} PlanResult
 * @property {PlanEndObj} planEnd A PlanEnd object
 * @property {Array<AnyObjectCreation>} results
 */
export type PlanResult = {|
    planEnd: PlanEndObj,
    results: Array<AnyObjectCreation>
|};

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
 */
export type WritersResults = {|
    objects: Array<ObjectCreationResult>,
    clobs: Array<FileCreation>,
    blobs: Array<FileCreation>,
    subPlans: Array<SHA256Hash>
|};

const MessageBus = require('./message-bus.js').create('plan');
const ModuleLoader = require('./module-loader.js');
const StorageBase = require('./system/storage-base.js');
const ObjectRecipes = require('./object-recipes.js');
const ObjectToMicrodata = require('./object-to-microdata.js');
const PromiseUtils = require('./util/promise.js');
const StorageBaseCommon = require('./storage-base-common.js');
const PlanStorageApi = require('./plan-storage-api.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const PlanExistingResult = require('./plan-existing-results.js');
const PlanRollback = require('./plan-rollback.js');
const StorageReferencesHandler = require('./storage-references-handler.js');
const TypeChecks = require('./type-checks.js');

const calculatePlanEndHash = require('./plan-PlanEnd-hash.js').calculatePlanEndHash;
const stringify = require('./util/sorted-stringify.js').stringify;

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isObject = TypeChecks.isObject;

// The "unfinished Plan" detection in createObjectsWithPlan() (when there already is a Plan
// object but no PlanEnd object) cannot tell whether the Plan is still running (the same Plan
// was started more than once) or if it is an abandoned and broken Plan. By keeping track of all
// currently running Plans (which will be removed as soon as their PlanEnd object has been
// written) we can
//
// 1) Return the already existing promise if an application starts the exact same Plan again
//    while the previous one is still running,
// 2) Determine whether an unfinished Plan requires a storage cleanup.
//
// The key is a string consisting of the module name and the stringified arguments, the same
// parameters that determine the Plan object's hash. We don't have the Plan hash until after it
// is saved. Stringifying the arguments has to happen anyway so we simply do that a little sooner.
const runningPlans: Map<string, Promise<PlanResult>> = new Map();

/**
 * The promises of the various types of storage write functions intercepted by the Plan and
 * started by the Plan module/function need to be awaited and transformed into the ONE objects
 * used to store those results in the PlanEnd object.
 *
 * There are two places where this is needed:
 *
 * - when a Plan is aborted and needs to be rolled back right away, and
 * - when a Plan finished and the PlanEnd object is created.
 *
 * @private
 * @param {PlanWritersPromises} writers
 * @returns {WritersResults}
 */
const collectWriterResults = async function (writers: PlanWritersPromises): Promise<WritersResults> {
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
        PromiseUtils.settleParallel(writers.objects),
        PromiseUtils.settleParallel(writers.objectsBulk),
        PromiseUtils.settleParallel(writers.clobs),
        PromiseUtils.settleParallel(writers.blobs),
        PromiseUtils.settleParallel(writers.subPlans)
    ]);

    objectsBulkResults.forEach((o: Array<AnyObjectCreation> | Error) => {
        if (!(o instanceof Error)) {
            objectsResults.push(...o);
        }
    });

    // NOTE #1: The map().filter() combination is for Flow, which can only understand
    // filter(Boolean) as an existence check but nothing else
    // See Flow issue https://github.com/facebook/flow/issues/1414

    // NOTE #2: Since we don't handle the errors (we are a 3rd party only listening in to the
    // object creation) we can turn them into null (Flow won't even allow "false")

    // TODO Write errors into PlanEnd?

    return {
        objects: objectsResults.reduce(
            (
                acc: Array<ObjectCreationResult>,
                o: Error | AnyObjectCreation
            ): Array<ObjectCreationResult> => {
                if (!(o instanceof Error)) {
                    acc.push({
                        // We want a "Reference" ONE object in here so that reverse maps from the
                        // referenced objects back to the referencing PlanEnd object (where these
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
                if (!(o instanceof Error)) {
                    acc.push(o);
                }

                return acc;
            },
            []
        ),

        blobs: blobsResults.reduce(
            (acc: Array<FileCreation>, o: Error | FileCreation): Array<FileCreation> => {
                if (!(o instanceof Error)) {
                    acc.push(o);
                }

                return acc;
            },
            []
        ),

        // If their promise didn't reject those Plans are finished and they have a PlanEnd
        // object with the collected results in storage. That's why all we need is the Plan
        // hash, anything else can be obtained from the Plan and PlanEnd object of the
        // respective sub-Plan. Plan-rollback can simply use recursion.
        subPlans: subPlansResults.reduce(
            (acc: Array<SHA256Hash>, o: Error | PlanResult): Array<SHA256Hash> => {
                if (!(o instanceof Error)) {
                    acc.push(o.planEnd.plan);
                }

                return acc;
            },
            []
        )
    };
};

/**
 * Inner function used by createObjectsWithPlan() when it is found the same Plan has already been
 * executed at some point and we already have its results. The called module may be asynchronous
 * and return a promise, or synchronous and return an array of objects right away. The return type
 * allows for the possibility of *not* letting the entire promise reject if there is an error,
 * but instead to resolve normally and return any errors individually. It is up to the module
 * called to create the objects what to implement: It can reject or it can return Error objects (to
 * its parent too). The use case for returning Error objects is when there are lots of results,
 * instead of doing nothing if one or some of them fail you can still continue to work with the
 * ones that worked. An example is when you try to synchronize files or emails stored on an IMAP
 * server and only some of thousands of files fail. In such a case you probably don't want to just
 * throw away thousands of successful sync results and instead use what you've got, and next time
 * get only the files that failed.
 * @private
 * @param {PlanOptions} planOptions
 * @param {SHA256Hash} planHash The SHA-256 of the Plan object for this Plan.
 * @param {number} planStartTime The (millisecond) timestamp the Plan was started.
 * @param {Array<*>} args Arguments for the object-creation function of the given module.
 * @param {string} sArgs Previously stringified arguments array "args", so that we don't have to
 * do it again just for the debug output
 * @returns {Promise<PlanResult>} Resolves with the results of the Plan as an array of
 * VersionedObjectResult objects plus the PlanEnd object.
 */
const createNewPlanResult = async function (
    planOptions: PlanOptions,
    planHash: SHA256Hash,
    planStartTime: number,
    args: $ReadOnlyArray<any>,
    sArgs: string
): Promise<PlanResult> {
    MessageBus.send(
        'debug',
        'Run Plan [' + planOptions.module + '] ' + sArgs.substr(0, 420)
    );

    // Function given to the module which it can use to store objects. It lets us keep track of all
    // object creation actions of the module.
    const {api: writeStorageApi, writers}: PlanStorageApiAndWriters = PlanStorageApi.create(
        planOptions, planHash, callPlan
    );

    // Synchronous, modules are be pre-loaded. This happened below at the beginning of
    // createObjectsWithPlan().
    const moduleExports: Object = ModuleLoader.requireModule(planOptions.module);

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

    let returnedObjResults: Array<AnyObjectCreation>;

    // This returns the promise if there is no timeout
    // NOTE: A timeout does not cancel the object creating function! It merely returns the
    // rejection from the timeout instead of waiting for the result of the original promise.
    try {
        returnedObjResults = await PromiseUtils.timeout(
            planOptions.timeout,
            objectCreatingPromise,
            `Plan ${planHash} (module ${planOptions.module}) timed out`
        );
    } catch (err) {
        // PLAN ABORTED (either timeout or a rejected Plan promise)

        // Rollback the Plan by removing everything it wrote (incl. the Plan object). If this
        // was a timeout the rollback needs to wait for the object creating function to fulfill
        // or reject its promise - the timeout did not cancel that function!

        // That's why we have to make sure the object creating function is finished: If there
        // was a timeout the function is still running! We cannot cancel running (or scheduled
        // to run through an event) functions from other functions. When this is over we know
        // the writers will all have finished and we don't miss anything that needs to be
        // considered in the rolling back of the Plan.

        // The "await" only is for synchronization, right here we don't care about the result
        try {
            await objectCreatingPromise;
        } catch (ignore) {
            // ...
        }

        await PlanRollback.rollback(
            planHash,
            await collectWriterResults(writers)
        );

        err.stack += (new Error()).stack;
        throw err;
    }

    returnedObjResults = Array.isArray(returnedObjResults) ?
        returnedObjResults :
        [returnedObjResults];

    // A quick and _incomplete_ check for presence of the key properties should suffice. This is
    // not meant to protect against malice, but against errors of module developers. We don't
    // even check the hashes with type-checks.js's isHash function because all we check is if it is
    // there, if this looks like a(n) (Un)VersionedObjectResult return type.
    const everyResultIsOkay: boolean = returnedObjResults.every(
        (result: AnyObjectCreation): boolean =>
            typeof result === 'object' && result !== null &&
            typeof result.obj === 'object' && result.obj !== null &&
            typeof result.hash === 'string' &&
            typeof result.status === 'string'
    );

    if (!everyResultIsOkay) {
        throw new TypeError(
            `Result of Plan ${planHash} not of type Array<AnyObjectCreation>, ` +
            'Plan result: ' + JSON.stringify(returnedObjResults, null, 4)
        );
    }

    let writerResults: WritersResults;

    try {
        writerResults = await collectWriterResults(writers);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // TODO Add errors to the logged results (like Chum)? From collectWriterResults()
    const planEndObj: PlanEndObj = {
        type: 'PlanEnd',
        plan: planHash,
        startTime: planStartTime,
        endTime: Date.now(),
        // NOTE: The order of asynchronously created results may vary. These arrays are all
        // unsorted, the ONE to-microdata converter will sort the resulting subset of microdata
        // <span> tags for the given property, which may differ from the order here in the
        // arrays (which we cannot rely on).
        child: writerResults.subPlans.map((child: SHA256Hash): ReferenceObj => ({
            type: 'Reference',
            hash: child
        })),
        object: writerResults.objects,
        clob: writerResults.clobs,
        blob: writerResults.blobs,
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
        // "list:'orderedByApp'" set in the PlanEnd recipe (i.e. it is ordered).
        returns: returnedObjResults.map(
            (o: AnyObjectCreation): SHA256Hash => o.hash
        )
    };

    // Keep this synchronous call out of the try/catch for the asynchronous function calls
    const planEndObjMicrodata: string = ObjectToMicrodata.convert(planEndObj);

    try {
        // PlanEnd objects are stored under a fixed hash depending only on the Plan hash
        const planEndHash: SHA256Hash = await calculatePlanEndHash(planHash);

        // Create the PlanEnd object to mark the end of the Plan (transaction). We already have the
        // object and we don't need the details of the result of storing it apart from if it
        // succeeded or not, which we get for free because in case of failure an error is thrown.
        // The PlanEnd object is stored under a fixed hash that only depends on the Plan hash but
        // not the contents.
        const status: ObjectCreationStatus = await StorageBase.writeUTF8TextFile(
            planEndObjMicrodata, planEndHash
        );

        // Since the PlanEnd object contains Reference objects we need to call the handler that
        // writes or updates the reverse maps for the target objects to point to the PlanEnd object,
        // something the regular object storing functions for both versioned and unversioned objects
        // does too but not the low-level storage function that we used above.
        await StorageReferencesHandler.referenceObjectsHandler(
            planEndObj,
            {
                hash: planEndHash,
                status
            }
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    return {
        planEnd: planEndObj,
        results: returnedObjResults
    };
};

/**
 * @private
 * @param {SHA256Hash} hash
 * @param {PlanOptions} planOptions
 * @param {string} sArgs
 * @returns {Promise<PlanResult>}
 */
const handleExistingPurePlan = async function (
    hash: SHA256Hash,
    planOptions: PlanOptions,
    sArgs: string
): Promise<PlanResult> {
    // At this point the exact same Plan either
    //  - Already ran and we can simply return the previous results,
    //  - Already ran but didn't finish successfully.
    // We find out if it finished by trying to load the Plan's matching PlanEnd object.

    const planEndHash: SHA256Hash = await calculatePlanEndHash(hash);

    let planEndObj: PlanEndObj;

    try {
        // This is (a) - If the promise resolves with a PlanEnd object this Plan was already
        // ran and is finished.
        planEndObj = await StorageUnversionedObjects.getObjectWithType(
            planEndHash, 'PlanEnd'
        );
    } catch (err) {
        if (err.name === 'FileNotFoundError') {
            // Plans that are still running don't end up here, they are prevented by the
            // code in callPlan() which returns the promise of the already running Plan to
            // the caller.
            throw new Error(
                `Found aborted Plan ${hash} (no corresponding PlanEnd object)`
            );
        } else {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    // Using an explicit check to satisfy Flow, the variable is "boolean | undefined".
    MessageBus.send(
        'debug',
        'Get existing Plan [' + planOptions.module + '] ' + sArgs.substr(0, 420)
    );

    // We found a PlanEnd object, because if not an Error would be thrown; "force:true" is
    // useless if a Plan has no previous PlanEnd object.

    try {
        // The "await" statements enable the try/catch for these promises
        return await PlanExistingResult.getPreviousResult(planOptions, planEndObj);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * Internal Plan creation function that returns the PlanEnd object and the results of only the
 * versioned objects that were created. There are two public API Plan-creating functions that
 * extract exactly one or many (array) VersionedObjectResult objects from the PlanEnd object
 * and return it. Internally we can use the full PlanEnd object's multitude of details about the
 * Plan.
 * @private
 * @param {PlanOptions} planOptions
 * @param {boolean} impure `true` for impure Plan,s `false`for pure (idempotent) Plans
 * @param {string} sArgs sorted-stringified version of the arguments
 * @param {Array<*>} args
 * @returns {Promise<PlanResult>} Resolves with the results of the Plan as an array of
 * VersionedObjectResult objects plus the PlanEnd object.
 */
const createObjectsWithPlan = async function (
    planOptions: PlanOptions,
    impure: boolean,
    sArgs: string,
    args: $ReadOnlyArray<any>
    // Flow return type contains "any" to prevent checking of the exact type of
    // "VersionedObjectResult". Since the module cannot be statically checked (provided as
    // string name) Flow cannot determine the type. Callers of this function must use a typecast
    // to the exact type.
): Promise<PlanResult> {
    // Make a note of the time Plan execution starts. If a new Plan is created this will be
    // written into the PlanEnd object.
    const planStartTime: number = Date.now();

    let moduleLoader: LoadModule;

    try {
        // The module-loading is "serialized" just in case - unsure if it's actually necessary, but
        // it does not hurt. The result of this first phase is the Plan object and it's hash.
        moduleLoader = await ModuleLoader.load(planOptions.module);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    const planObj: PlanObj = {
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
        impureParam: impure ? undefined : planStartTime.toString() + Math.random().toString(),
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
        namedDependency: moduleLoader.namedDependencies
    };

    let planStatus: FileCreationStatus;
    let planHash: SHA256Hash;

    try {
        // If the Plan object already exists the "status" property of the creation result will be
        // StorageUnversionedObjects.CREATION_STATUS.EXISTS, meaning the exact same Plan already
        // ran.
        (
            {hash: planHash, status: planStatus} =
                await StorageUnversionedObjects.storeUnversionedObject(planObj)
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // status is StorageUnversionedObjects.CREATION_STATUS.NEW - This particular Plan does not
    // exist yet and needs to be run.
    try {
        // The "await" enables the try/catch for this promise.
        return impure === false && planStatus === StorageBaseCommon.CREATION_STATUS.EXISTS ?
            await handleExistingPurePlan(planHash, planOptions, sArgs) :
            await createNewPlanResult(planOptions, planHash, planStartTime, args, sArgs);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * @private
 * @param {PlanOptions} planOptions
 * @param {boolean} impure `true` for impure Plan,s `false`for pure (idempotent) Plans
 * @param {*} args Arguments for the createObjects() function of the module.
 * @returns {Promise<PlanResult>} Resolves with the results of the Plan and the PlanEnd object
 */
const callPlan = async function (
    planOptions: PlanOptions,
    impure: boolean,
    args: $ReadOnlyArray<any>
): Promise<PlanResult> {
    if (!isObject(planOptions)) {
        throw new TypeError('Mandatory paremeter "planOptions" (object) is missing');
    }

    // If there is a version map policy it must be an object. The keys must be valid (known) ONE
    // object types or '*' for a default policy.
    if (
        planOptions.versionMapPolicy !== undefined &&
        (
            !isObject(planOptions.versionMapPolicy) ||
            Object.keys(planOptions.versionMapPolicy).some(
                (key: string) => key !== '*' && !ObjectRecipes.hasRecipe(key)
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
    const sArgs: string = stringify(args);

    // This does not consider different versions of modules. It does not need to since this is
    // about Plans running right now. They will all get the same modules, and if module version
    // information becomes part of the Plan creation we only need to add the parameter, not the
    // actual versions (hashes of code modules) because again all Plan creations running in
    // parallel will get the same modules if they provide the same arguments. This would only
    // change over time, for example if module version is "Latest" and modules get updated.
    const stringPlanId = `[${planOptions.module}](${sArgs})`;

    const running: Void<Promise<PlanResult>> = runningPlans.get(stringPlanId);

    if (running instanceof Promise) {
        MessageBus.send(
            'alert',
            `Same Plan is already running: [${planOptions.module}](${sArgs.substr(0, 420)})`
        );

        return running;
    }

    const planPromise: Promise<PlanResult> = createObjectsWithPlan(
        planOptions,
        impure,
        sArgs,
        args
    );

    runningPlans.set(stringPlanId, planPromise);

    let planResult: PlanResult;

    try {
        // NOTE: NO "return" FROM THE try/catch because of the "finally"
        planResult = await planPromise;
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    } finally {
        runningPlans.delete(stringPlanId);
    }

    return planResult;
};

/**
 * Plan does not exist:
 *   - Execute the code which saves objects using the Storage Write API provided by the Plan, and
 *     + Object does not exist: Create the object (which may be a completely new object or a new
 *       version of an existing one) and return the object
 *     + Object already exists: return the existing object.
 *
 * Plan, PlanEnd (and the objects it created) already exist:
 *   - Return the existing objects
 *
 * Plan exists but PlanEnd does not (object status unknown):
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
 *
 * @param {PlanOptions} planOptions
 * @param {...*} args Arguments for the createObjects() function of the module. NOTE: The arguments
 * are JSON.stringified, and the string identifies the Plan object. This has two implications:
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
module.exports.createManyObjectsThroughPurePlan = async function (
    planOptions: PlanOptions,
    ...args: $ReadOnlyArray<any>
    // Flow return type contains "any" to prevent checking of the exact type of
    // "VersionedObjectResult". Since the module cannot be statically checked (provided as
    // string name) Flow cannot determine the type. Callers of this function must use a typecast
    // to the exact type.
): Promise<Array<any>> {
    let planResult: PlanResult;

    try {
        planResult = await callPlan(planOptions, true, args);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // Throw away the PlanEnd object which is there for internal uses.
    return planResult.results;
};

/**
 * This function is a frontend for
 * {@link module:plan.createManyObjects|createManyObjects}
 * which checks that there really is exactly one {@link VersionedObjectResult} and returns
 * that object. For a full description
 * @see {@link module:plan.createManyObjects|createManyObjects}
 * @param {PlanOptions} planOptions
 * @param {...*} args Arguments for the createObjects() function of the module. NOTE: The arguments
 * are JSON.stringified, and the string identifies the Plan object. This has two implications:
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
module.exports.createSingleObjectThroughPurePlan = async function (
    planOptions: PlanOptions,
    ...args: $ReadOnlyArray<any>
    // Flow return type contains "any" to prevent checking of the exact type of
    // "VersionedObjectResult". Since the module cannot be statically checked (provided as
    // string name) Flow cannot determine the type.
): Promise<any> {
    let planResult: PlanResult;

    try {
        planResult = await callPlan(planOptions, true, args);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (planResult.results.length === 1) {
        // Throw away the PlanEnd object which is there for internal uses.
        return planResult.results[0];
    }

    throw Error(
        `Plan module ${planOptions.module} returned ${planResult.results.length} objects instead of 1`
    );
};

/**
 * @see {@link createManyObjectsThroughPurePlan}
 * @param {PlanOptions} planOptions
 * @param {...*} args Arguments for the createObjects() function of the module. NOTE: The arguments
 * are JSON.stringified, and the string identifies the Plan object. This has two implications:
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
module.exports.createManyObjectsThroughImpurePlan = async function (
    planOptions: PlanOptions,
    ...args: $ReadOnlyArray<any>
    // Flow return type contains "any" to prevent checking of the exact type of
    // "VersionedObjectResult". Since the module cannot be statically checked (provided as
    // string name) Flow cannot determine the type. Callers of this function must use a typecast
    // to the exact type.
): Promise<Array<any>> {
    let planResult: PlanResult;

    try {
        planResult = await callPlan(planOptions, true, args);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // Throw away the PlanEnd object which is there for internal uses.
    return planResult.results;
};

/**
 * @see {@link createSingleObjectThroughPurePlan}
 * @param {PlanOptions} planOptions
 * @param {...*} args Arguments for the createObjects() function of the module. NOTE: The arguments
 * are JSON.stringified, and the string identifies the Plan object. This has two implications:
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
module.exports.createSingleObjectThroughImpurePlan = async function (
    planOptions: PlanOptions,
    ...args: $ReadOnlyArray<any>
    // Flow return type contains "any" to prevent checking of the exact type of
    // "VersionedObjectResult". Since the module cannot be statically checked (provided as
    // string name) Flow cannot determine the type.
): Promise<any> {
    let planResult: PlanResult;

    try {
        planResult = await callPlan(planOptions, true, args);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (planResult.results.length === 1) {
        // Throw away the PlanEnd object which is there for internal uses.
        return planResult.results[0];
    }

    throw Error(
        `Plan module ${planOptions.module} returned ${planResult.results.length} objects instead of 1`
    );
};
