import {createMessageBus} from '../message-bus';
import {PLATFORMS} from '../platforms';

const StoreMessageBus = createMessageBus('NodeStorage');

StoreMessageBus.send('log', `KeyValueStore is unimplemented on ${PLATFORMS.REACT_NATIVE}`);

/**
 * NOT-IMPLEMENTED
 * Key Value Storage for {@link PLATFORMS.REACT_NATIVE}
 * @type {Storage}
 */
export const KeyValueStore: Storage = {
    setItem: _ => {
        StoreMessageBus.send(
            'log',
            `KeyValueStore setItem() is unimplemented on ${PLATFORMS.REACT_NATIVE}`
        );
    },
    getItem: _ => {
        StoreMessageBus.send(
            'log',
            `KeyValueStore getItem() is unimplemented on ${PLATFORMS.REACT_NATIVE}`
        );
        return null;
    },
    removeItem: _ => {
        StoreMessageBus.send(
            'log',
            `KeyValueStore removeItem() is unimplemented on ${PLATFORMS.REACT_NATIVE}`
        );
    },
    key: _ => {
        StoreMessageBus.send(
            'log',
            `KeyValueStore key() is unimplemented on ${PLATFORMS.REACT_NATIVE}`
        );
        return null;
    },
    clear: () => {
        StoreMessageBus.send(
            'log',
            `KeyValueStore clear() is unimplemented on ${PLATFORMS.REACT_NATIVE}`
        );
    },
    length: 0
};
