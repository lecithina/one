import {createError} from '../errors';

export const KeyValueStore: Storage = {
    setItem: _ => {
        throw createError('DUMMY');
    },
    getItem: _ => {
        throw createError('DUMMY');
    },
    removeItem: _ => {
        throw createError('DUMMY');
    },
    key: _ => {
        throw createError('DUMMY');
    },
    clear: () => {
        throw createError('DUMMY');
    },
    length: (() => {
        throw createError('DUMMY');
    })()
};
