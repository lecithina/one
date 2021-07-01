/* eslint-disable no-console, arrow-parens, no-await-in-loop,
 @typescript-eslint/no-var-requires,@typescript-eslint/no-non-null-assertion,
 @typescript-eslint/no-unsafe-return,@typescript-eslint/ban-ts-comment */

import type {OneCrdtObjectTypes} from '../lib/recipes';
import type {SHA256Hash} from '../lib/util/type-checks';

// Load the logger module - it will listen on the MessageBus and log certain events
import {start} from '../lib/logger';
import type {VersionedObjectResult, WriteStorageApi} from '../lib/storage';
import {createSingleObjectThroughPurePlan, VERSION_UPDATES, getObjectByIdObj} from '../lib/storage';

import * as StorageTestInit from './_helpers';

start({types: ['error']});

/**
 * This is the plan that is used to write CRDTObjects
 *
 * It is stringified and then added as module to the instance.
 *
 * @param {} WriteStorage
 * @param {OneCrdtObjectTypes} obj
 * @param {SHA256Hash<OneCrdtObjectTypes>} objBase
 * @returns {Promise<<OneCrdtTypes>>}
 */
async function writeCRDTObject(
    WriteStorage: WriteStorageApi,
    obj: OneCrdtObjectTypes,
    objBase?: SHA256Hash<OneCrdtObjectTypes>
): Promise<VersionedObjectResult<OneCrdtObjectTypes>> {
    return WriteStorage.storeVersionedObjectCRDT(obj, objBase);
}

/**
 * Write an CRDT Object
 *
 * @param {T} obj
 * @param {SHA256Hash<T>} objBase
 * @returns {Promise<<T>>}
 */
async function storeVersionedObjectCRDT<T extends OneCrdtObjectTypes>(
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

describe('CRDT test', () => {
    before(async () => {
        await StorageTestInit.init();

        const moduleCode =
            '"use strict;"\nmodule.exports.createObjects = ' + writeCRDTObject.toString();

        await StorageTestInit.createCodeModule('CRDTWriteObject', moduleCode);
    });
    after(() => StorageTestInit.deleteTestDB());

    it('Write CRDT Object', async () => {
        const res1 = await storeVersionedObjectCRDT({
            $type$: 'OneTest$CRDTRecipe',
            id: 'id_value',
            str: 'str_value',
            listStrOne: ['a'],
            listStrApp: [],
            rule: {
                rstr: 'rule.rstr_value',
                rlistStrOne: []
            }
        });
        console.log(
            'OBJ1',
            (
                await getObjectByIdObj({
                    $type$: 'OneTest$CRDTRecipe',
                    id: 'id_value'
                })
            ).obj
        );
        console.log('###### OBJ2 ######');

        const res2 = await storeVersionedObjectCRDT(
            {
                $type$: 'OneTest$CRDTRecipe',
                id: 'id_value',
                str: 'arf',
                listStrOne: ['a', 'b'],
                listStrApp: [],
                rule: {
                    rstr: 'rule.rstr_value',
                    rlistStrOne: []
                }
            } /* ,
            res1.hash*/
        );
        console.log(
            'OBJ2',
            (
                await getObjectByIdObj({
                    $type$: 'OneTest$CRDTRecipe',
                    id: 'id_value'
                })
            ).obj
        );
        console.log('###### OBJ3 ######');

        const res3 = await storeVersionedObjectCRDT(
            {
                $type$: 'OneTest$CRDTRecipe',
                id: 'id_value',
                str: 'arf2',
                listStrOne: ['c'],
                listStrApp: [],
                rule: {
                    rstr: 'rule.rstr_value',
                    rlistStrOne: []
                }
            },
            res2.hash
        );
        console.log(
            'OBJ3',
            (
                await getObjectByIdObj({
                    $type$: 'OneTest$CRDTRecipe',
                    id: 'id_value'
                })
            ).obj
        );
    });
});
