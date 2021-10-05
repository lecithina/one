import type {Instance} from '../recipes';
import {KeyValueStore} from '../system/key-value-store';
import {stringify} from './sorted-stringify';
import type {SHA256IdHash} from './type-checks';

export const INSTANCES_STORE_KEY = 'instances';

/**
 * Persist the given instance id hash into the {@link KeyValueStore} under the {@link INSTANCES_STORE_KEY} key
 * @param {SHA256IdHash<Instance>} idHash
 */
export function persistInstanceIdHash(idHash: SHA256IdHash<Instance>): void {
    const content = KeyValueStore.getItem(INSTANCES_STORE_KEY);

    if (content === null) {
        KeyValueStore.setItem(INSTANCES_STORE_KEY, stringify([idHash]));
    } else {
        const instances: Array<SHA256IdHash<Instance>> = JSON.parse(content);
        instances.push(idHash);
        KeyValueStore.setItem(INSTANCES_STORE_KEY, stringify(instances));
    }
}
