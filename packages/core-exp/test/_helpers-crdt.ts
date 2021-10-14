import type {VersionedObjectResult, WriteStorageApi} from '../lib/storage';
import {createSingleObjectThroughPurePlan, VERSION_UPDATES} from '../lib/storage';
import type {SHA256Hash} from '../lib/util/type-checks';
import type {OneCrdtObjectTypes, OneCrdtObjectTypeNames, CRDTMetaData} from '../lib/recipes';
import * as StorageTestInit from './_helpers';

// ---------------------- Plans ----------------------
/**
 * This is the plan that is used to write CRDTObjects
 *
 * It is stringified and then added as module to the instance.
 *
 * @param {WriteStorageApi} WriteStorage
 * @param {OneCrdtObjectTypes} obj
 * @param {SHA256Hash<OneCrdtObjectTypes>} objBase
 * @returns {Promise<OneCrdtTypes>}
 */
async function writeCRDTObject(
    WriteStorage: WriteStorageApi,
    obj: OneCrdtObjectTypes,
    objBase?: SHA256Hash<OneCrdtObjectTypes>
): Promise<VersionedObjectResult<OneCrdtObjectTypes>> {
    return WriteStorage.storeVersionedObjectCRDT(obj, objBase);
}

/**
 * This is the plan that is used to write CRDTObjects with the API used by chums.
 *
 * It is stringified and then added as module to the instance.
 *
 * @param {WriteStorageApi} WriteStorage
 * @param {OneCrdtObjectTypes} obj
 * @returns {Promise<OneCrdtTypes>}
 */
async function writeCRDTObjectMergeOnly(
    WriteStorage: WriteStorageApi,
    obj: CRDTMetaData<OneCrdtObjectTypeNames>
): Promise<VersionedObjectResult<OneCrdtObjectTypes>> {
    return WriteStorage.storeVersionedObjectCRDTMergeOnly(obj);
}

/**
 * Write a CRDT Object
 * @template T
 * @param {T} obj
 * @param {SHA256Hash<T>} objBase
 * @returns {Promise<T>}
 */
export async function storeVersionedObjectCRDT<T extends OneCrdtObjectTypes>(
    obj: T,
    objBase?: SHA256Hash<T>
): Promise<VersionedObjectResult<T>> {
    return (await createSingleObjectThroughPurePlan(
        {
            module: '@module/CRDTWriteObject',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE}
        },
        obj,
        objBase
    )) as VersionedObjectResult<T>;
}

/**
 * Store a CRDT object with the same API the chum uses.
 * @template T
 * @param {T} obj
 * @returns {Promise<T>}
 */
export async function storeVersionedObjectCRDTMergeOnly<T extends OneCrdtObjectTypes>(
    obj: CRDTMetaData<T['$type$']>
): Promise<VersionedObjectResult<T>> {
    return (await createSingleObjectThroughPurePlan(
        {
            module: '@module/CRDTWriteObjectMergeOnly',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE}
        },
        obj
    )) as VersionedObjectResult<T>;
}

export async function initCrdtModules(): Promise<void> {
    const storeCrdtModuleCode =
        '"use strict;"\nmodule.exports.createObjects = ' + writeCRDTObject.toString();
    await StorageTestInit.createCodeModule('CRDTWriteObject', storeCrdtModuleCode);

    const storeCRDTMergeOnlyModuleCode =
        '"use strict;"\nmodule.exports.createObjects = ' + writeCRDTObjectMergeOnly.toString();
    await StorageTestInit.createCodeModule(
        'CRDTWriteObjectMergeOnly',
        storeCRDTMergeOnlyModuleCode
    );
}
