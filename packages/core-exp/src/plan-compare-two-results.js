// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {PlanEndObj, ObjectCreationResult, ReferenceObj} from './core-types.js';
import type {FileCreation} from './storage.js';

/**
 * A type used in compare() to build two objects with the results of the
 * previous and of the re-run plan with all arrays ordered, to be able to compare the two.
 * @private
 * @typedef {Object} OrderedPlanEndProperties
 * @params {Array.<SHA256Hash>} child
 * @params {Array.<ObjectCreationResult>} object
 * @params {Array.<FileCreation>} clob
 * @params {Array.<FileCreation>} blob
 * @params {Array.<SHA256Hash>} returns
 */
type OrderedPlanEndProperties = {|
    child: Array<SHA256Hash>,
    object: Array<ObjectCreationResult>,
    clob: Array<FileCreation>,
    blob: Array<FileCreation>,
    returns: Array<SHA256Hash>
|};

/**
 * Callback function for use with `Array.prototype.sort()`:
 *
 * 1. Return greater than 0 if a is greater than b
 * 2. Return 0 if a equals b
 * 3. Return less than 0 if a is less than b
 *
 * The array of Reference objects that points to the versioned objects created by the Plan needs
 * to be put into a predictable order. _How_ we sort does not matter as long as the result is
 * consistent. We simply create one big string from the properties. Property "idHash" of
 * {@link ObjectCreationResult} can be left out because it depends on "hash" anyway.
 * @private
 * @param {ObjectCreationResult} resA
 * @param {ObjectCreationResult} resB
 * @returns {number}
 */
const objectCreationResultCompare = function (
    resA: ObjectCreationResult,
    resB: ObjectCreationResult
): number {
    return (
        resA.reference.hash +
        resA.type +
        resA.status +
        (resA.timestamp === undefined ? '' : resA.timestamp)
    )
    .localeCompare(
        resB.reference.hash +
        resB.type +
        resB.status +
        (resB.timestamp === undefined ? '' : resB.timestamp)
    );
};

/**
 * Same as {@link objectCreationResultCompare} but for {@link PlanEnd} object properties `clob`
 * and `blob`, which are {@link FileCreation} objects.
 * @private
 * @param {FileCreation} resA
 * @param {FileCreation} resB
 * @returns {number}
 */
const fileCreationResultCompare = function (
    resA: FileCreation,
    resB: FileCreation
): number {
    return (resA.objHash + resA.status).localeCompare(resB.objHash + resB.status);
};

/**
 * Compare the Plan results stored in two PlanEnd objects and throw an Error if there is a
 * discrepancy. If the results match do nothing. This function is called when a Plan that
 * already has a PlanEnd object is forced to be run again and to produce a new result.
 *
 * **NOTE:** If this function throws an Error we have an uncertain storage state. The new
 * results were written to storage but so were the previous ones. The PlanEnd object for the
 * Plan still is the old one, the new one is prevented from being saved by the error.
 *
 * @param {PlanEndObj} prevObj The existing PlanEnd object
 * @param {PlanEndObj} newObj The newly created (and not yet stored) PlanEnd object
 * @throws {Error} Throws an error if the Plan results stored in the two PlanEnd objects differ
 */
module.exports.compare = function (prevObj: PlanEndObj, newObj: PlanEndObj): void {
    // To be able to compare the previous and the new results we need both sets of results to be
    // in a predictable order. All these arrays may be in a random order determined by asynchronous
    // timing.The only exception is "returns" which we assume to be an ordered array. All other
    // arrays in PlanEnd hat record which Objects were created are intended only for logging so
    // there is no need to assume any particular order. The Plan intercepts the asynchronous
    // object creation calls in the order they are made, which may be arbitrary depending on the
    // code executed by the Plan if an object creation is itself the consequence of asynchronous
    // operations.

    // Note: Array.from() clones the array, sort() then sorts in-place (mutating the cloned array)

    const prevPropsOrdered: OrderedPlanEndProperties = {
        // "child" can be simplified because there only is a single property "hash"
        child: Array.from(prevObj.child).map((ref: ReferenceObj): SHA256Hash => ref.hash).sort(),
        object: Array.from(prevObj.object).sort(objectCreationResultCompare),
        clob: Array.from(prevObj.clob).sort(fileCreationResultCompare),
        blob: Array.from(prevObj.blob).sort(fileCreationResultCompare),
        returns: prevObj.returns  // No sorting - we use the Plan module's order
    };

    const newPropsOrdered: OrderedPlanEndProperties = {
        child: Array.from(newObj.child).map((ref: ReferenceObj): SHA256Hash => ref.hash).sort(),
        object: Array.from(newObj.object).sort(objectCreationResultCompare),
        clob: Array.from(newObj.clob).sort(fileCreationResultCompare),
        blob: Array.from(newObj.blob).sort(fileCreationResultCompare),
        returns: newObj.returns  // No sorting - we use the Plan module's order
    };

    const throwError = (msg: string): void => {
        throw new Error(
            `Previous PlanEnd object different from new results for Plan ${prevObj.plan}\n\n` +
            msg +
            `\n\nOld: ${JSON.stringify(prevObj, null, 4)},` +
            `\n\nNew: ${JSON.stringify(newObj, null, 4)}`
        );
    };

    // Array length check
    ['child', 'object', 'clob', 'blob', 'returns']
    .forEach((prop: string): void => {
        if (newPropsOrdered[prop].length !== prevPropsOrdered[prop].length) {
            throwError(`Nr. of items in "${prop}" differs`);
        }
    });

    // Compare the actual values. Except for "returns" which we assume to be ordered the arrays may
    // or may not be (ordered) and that's okay. We have to order them in order to be able to
    // compare them.

    prevPropsOrdered.child.forEach(
        (hash: SHA256Hash, index: number): void => {
            if (hash !== newPropsOrdered.child[index]) {
                throwError(
                    '"[object]" item differs\n' +
                    'Previous: ' + JSON.stringify(hash, null, 4) + '\n' +
                    'New: ' + JSON.stringify(newPropsOrdered.child[index], null, 4)
                );
            }
        }
    );

    prevPropsOrdered.object.forEach(
        (prevObjCreationResult: ObjectCreationResult, index: number): void => {
            if (
                // ref.object.hash !== newPropsOrdered[prop][index].object.hash ||
            // ref.objType !== newPropsOrdered[prop][index].objType ||
            // // "id" undefined would actually be okay for this purpose but not for Flow
            // (ref.object.id || '') !== (newPropsOrdered[prop][index].object.id || '')
                prevObjCreationResult.reference.hash !== newPropsOrdered.object[index].reference.hash ||
                prevObjCreationResult.type !== newPropsOrdered.object[index].type ||
                prevObjCreationResult.idHash !== newPropsOrdered.object[index].idHash
            ) {
                throwError(
                    '"[object]" item differs\n' +
                    'Previous: ' + JSON.stringify(prevObjCreationResult, null, 4) + '\n' +
                    'New: ' + JSON.stringify(newPropsOrdered.child[index], null, 4)
                );
            }
        }
    );

    // Simple and direct: these properties are SHA-256 hashes
    ['clob', 'blob'].forEach(
        (prop: string) => {
            prevPropsOrdered[prop].forEach(
                (prevFileCreation: FileCreation, index: number): void => {
                    if (
                        (prevFileCreation.objHash !== newObj[prop].objHash) ||
                        (prevFileCreation.status !== newObj[prop].status)
                    ) {
                        throwError(
                            `"${prop}" differs\n` +
                            'Previous: ' + prevObj[prop] + '\n' +
                            'New: ' + newObj[prop]
                        );
                    }
                }
            );
        }
    );

    // This array is assumed to be ordered!
    // The returned values from the return - VersionedObjectCreation structures - are stored as
    // an array of VersionedObjectCreation objects
    prevObj.returns.forEach(
        (returnedHash: SHA256Hash, index: number): void => {
            if (returnedHash !== newObj.returns[index]) {
                throwError('"returns" differs\n' +
                    'Previous: ' + JSON.stringify(prevObj.returns) + '\n' +
                    'New: ' + JSON.stringify(newObj.returns)
                );
            }
        }
    );
};
