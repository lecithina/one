import {AuthenticatedContact, UnversionedObjectResult} from '@OneCoreTypes';
import {WriteStorageApi} from './storage';

/**
 * Store the authenticated contact object.
 * @param {WriteStorageApi} WriteStorage
 * @param {AuthenticatedContact} authenticatedContact
 * @returns {Promise<UnversionedObjectResult<AuthenticatedContact>>}
 */
export async function createObjects(
    WriteStorage: WriteStorageApi,
    authenticatedContact: AuthenticatedContact
): Promise<UnversionedObjectResult<AuthenticatedContact>> {
    return await WriteStorage.storeUnversionedObject(authenticatedContact);
}
