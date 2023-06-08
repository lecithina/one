/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires, @typescript-eslint/no-var-requires */

import type {ChumApi, ChumSyncOptions} from '../lib/chum-sync.js';
import {createChum} from '../lib/chum-sync.js';
import type {Instance, Person} from '../lib/recipes.js';

export const SERVICE = {
    error: 0, // Reverse: Bob => Alice
    init: 1,
    deleteTestDB: 2,
    emptyChum: 3,
    onGoingChum: 4,
    grantAccess: 5,
    checkExistence: 6,
    createObj: 7,
    getAllVersionMapEntries: 8,
    reportMemoryUsage: 9
} as const;

export const CONFIGURATION = {
    testConnection: {
        host: 'localhost',
        port: 8000
    },
    alice: {
        person: {
            $type$: 'Person',
            email: 'alice@mail.com',
            name: 'Alice'
        } as Person,
        instance: {
            $type$: 'Instance',
            name: 'MainAlice'
        } as Instance,
        initialDataObj: {
            email: 'alice@mail.com',
            instanceName: 'MainAlice'
        }
    },
    bob: {
        person: {
            $type$: 'Person',
            email: 'bob@mail.com',
            name: 'Bob'
        } as Person,
        instance: {
            $type$: 'Instance',
            name: 'MainBob'
        } as Instance,
        initialDataObj: {
            email: 'bob@mail.com',
            instanceName: 'MainBob'
        }
    }
} as const;

// Mimics one.models startChum() function's try/catch of chum-sync, specifically that it closes
// the connection if the chum promise rejects
export function startTestChum(options: ChumSyncOptions): ChumApi {
    const chum = createChum(options);

    chum.promise.catch(err => {
        options.connection.close(String(err));
    });

    return chum;
}
