import type {Instance} from '../recipes';
import {KeyValueStore} from '../system/key-value-store';
import {calculateIdHashOfObj} from './object';
import {stringify} from './sorted-stringify';
import type {SHA256IdHash} from './type-checks';

const INSTANCES_STORE_KEY = 'instances';

/**
 *
 * @param {string} name
 * @param {string} email
 * @returns {Promise<boolean>}
 */
export async function doesInstanceExists(name: string, email: string): Promise<boolean> {
    const content = KeyValueStore.getItem(INSTANCES_STORE_KEY);

    if (content === null) {
        return false;
    }

    const instanceIdHash = await calculateIdHashOfObj({
        $type$: 'Instance',
        name,
        owner: await calculateIdHashOfObj({$type$: 'Person', email})
    });

    const instances: Array<SHA256IdHash<Instance>> = JSON.parse(content);

    const foundInstance = instances.find(idHash => idHash === instanceIdHash);

    return foundInstance !== undefined;
}

/**
 *
 * @param {SHA256IdHash<Instance>} idHash
 */
export function persistInstanceIdHash(idHash: SHA256IdHash<Instance>): void {
    const content = KeyValueStore.getItem(INSTANCES_STORE_KEY);

    if (content === null) {
        KeyValueStore.setItem('instances', stringify([idHash]));
    } else {
        const instances: Array<SHA256IdHash<Instance>> = JSON.parse(content);
        instances.push(idHash);
        KeyValueStore.setItem('instances', stringify(instances));
    }
}
