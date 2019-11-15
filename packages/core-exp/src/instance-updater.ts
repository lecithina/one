/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * **This is a module that is used with a Plan creation function.**
 * @private
 * @module
 */

import {Instance, Module, Person} from '@OneCoreTypes';

import {fromByteArray as fromByteArrayToBase64} from 'base64-js';
import {box, sign} from 'tweetnacl';
import {createError} from './errors';
import {InstanceOptions} from './instance';
import {VersionedObjectResult, WriteStorageApi} from './storage';
import {getObjectByIdHash, getObjectByIdObj} from './storage-versioned-objects';
import {calculateIdHashOfObj} from './util/object';
import {ensureRecipeObj} from './util/type-checks';
import {writeUTF8TextFile} from './system/storage-base';

/**
 * Use this module through {@link instance.module:ts.registerRecipes|instance.registerRecipes} for
 * your convenience. It provides the `instanceName` and `owner` from the active instance
 * and registers any given {@link Recipe|Recipes} with the currently running instance, which
 * this function does not do since you could create or update an inactive instance.
 * Note that recipes are *not* added to the runtime, since you might be updating an inactive
 * Instance object.
 * @static
 * @async
 * @param {WriteStorageApi} WriteStorage - Storage API object with write functions
 * @param {string} instanceName - A name given to the instance by the user
 * @param {Person} owner - The Person object of the instance owner
 * @param {Recipe[]} [recipes=[]]
 * @param {Module[]} [modules=[]]
 * @param {Map<OneObjectTypeNames,null|Set<string>>} [enabledReverseMapTypes=new Map()]
 * @returns {Promise<ObjectCreation[]>} Returns the result of creating the Instance object and,
 * if provided Recipe and Module objects. The Instance object creation result always is in the
 * first position and always exists. The {@link Person} object creation result is in second
 * place, but it only exist if the Person object had to be created. {@link Recipe} and
 * {@link Module} creation results only exist if any recipes or modules were provided.
 */
export async function createObjects(
    WriteStorage: WriteStorageApi,
    instanceName: InstanceOptions['instanceName'],
    owner: Person,
    recipes: InstanceOptions['recipes'] = [],
    modules: ReadonlyArray<Module> = [],
    enabledReverseMapTypes: InstanceOptions['enabledReverseMapTypes'] = new Map()
): Promise<VersionedObjectResult<Instance>> {
    const ownerIdHash = await calculateIdHashOfObj(owner);

    try {
        // This could be simplified to a version map query to save the seemingly useless loading
        // of the actual object, but this adds an additional type==='Person' check, and this is
        // a rare function call so cost is negligible.
        await getObjectByIdHash(ownerIdHash, 'Person');
    } catch (err) {
        if (err.name !== 'FileNotFoundError') {
            throw err;
        }

        // CRYPTO: TweetNaCl public/private key generation for the instance
        const ek = box.keyPair();
        const sk = sign.keyPair();

        await Promise.all([
            WriteStorage.storeUnversionedObject({
                type: 'PersonKeys',
                person: ownerIdHash,
                publicKey: fromByteArrayToBase64(ek.publicKey),
                publicSignKey: fromByteArrayToBase64(sk.publicKey)
            }),
            writeUTF8TextFile(
                fromByteArrayToBase64(ek.secretKey),
                `${ownerIdHash}.encrypt.key`,
                'private'
            ),
            writeUTF8TextFile(
                fromByteArrayToBase64(sk.secretKey),
                `${ownerIdHash}.sign.key`,
                'private'
            ),
            WriteStorage.storeVersionedObject(owner)
        ]);
    }

    let instanceObj: Instance | undefined;

    try {
        ({obj: instanceObj} = await getObjectByIdObj({
            type: 'Instance',
            name: instanceName,
            owner: ownerIdHash
        }));
    } catch (err) {
        if (err.name !== 'FileNotFoundError') {
            throw err;
        }

        // CRYPTO: TweetNaCl public/private key generation for the instance
        const ek = box.keyPair();
        const sk = sign.keyPair();

        instanceObj = {
            type: 'Instance',
            name: instanceName,
            owner: ownerIdHash,
            publicKey: fromByteArrayToBase64(ek.publicKey),
            publicSignKey: fromByteArrayToBase64(sk.publicKey),
            recipe: [],
            module: [],
            enabledReverseMapTypes
        };

        // TODO
        // secretKey: fromByteArrayToBase64(ek.secretKey),
        // secretSignKey: fromByteArrayToBase64(sk.secretKey),
        // await writeUTF8TextFile(fromByteArrayToBase64(ek.secretKey), '', 'private');
    }

    // These array properties are undefined if there were no values stored, because the
    // microdata format of ONE objects simply leaves out empty properties. Set them to an empty
    // array so that we don't have to check each time we access the property, for example when
    // adding a recipe or a new module.

    if (!Array.isArray(instanceObj.recipe)) {
        instanceObj.recipe = [];
    }

    if (!Array.isArray(instanceObj.module)) {
        instanceObj.module = [];
    }

    // Create caches used to remove duplicates, when newly added modules or recipes have already
    // been registered previously
    const existingRecipeObjHashes = new Set(instanceObj.recipe);
    const existingModuleObjHashes = new Set(instanceObj.module);

    const recipeCreation = await Promise.all(
        recipes.map(recipe => WriteStorage.storeVersionedObject(ensureRecipeObj(recipe)))
    );

    const moduleCreation = await Promise.all(
        modules.map(module => {
            // Unlike recipes (just above) which have a lot of rules that go beyond what is checked
            // by the regular ONE object to/from microdata conversion code modules are much more
            // simple. It is sufficient to test the "type" For the rest the built-in checks
            // using the "Module" recipe, applied when storing the object just below,are enough.
            if (module.type !== 'Module') {
                throw createError('INU-CRO1', {modules});
            }

            return WriteStorage.storeVersionedObject(module);
        })
    );

    instanceObj.recipe.push(
        ...recipeCreation
            .filter(result => !existingRecipeObjHashes.has(result.hash))
            .map(result => result.hash)
    );

    instanceObj.module.push(
        ...moduleCreation
            .filter(result => !existingModuleObjHashes.has(result.hash))
            .map(result => result.hash)
    );

    return await WriteStorage.storeVersionedObject(instanceObj);
}
