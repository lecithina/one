/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires, @typescript-eslint/no-var-requires */

import type {ChumApi, ChumSyncOptions} from '../lib/chum-sync.js';
import {createChum} from '../lib/chum-sync.js';
import type {Instance, Person} from '../lib/recipes.js';

// string values because the debug output is much easier to read
export const FUNCTION = {
    init: 'init',
    deleteTestDB: 'delete TestDb',
    emptyChum: 'run empty Chum',
    grantAccess: 'grant access',
    checkExistence: 'check existence',
    createObj: 'create object',
    getAllVersionMapEntries: 'get all version-map entries',
    onGoingChum: 'forever Chum',
    reportMemoryUsage: 'report memory usage'
} as const;

export const CONFIGURATION = {
    testConnection: {
        host: 'localhost',
        port: 8000
    },
    alice: {
        person: {
            $type$: 'Person',
            email: 'alice@mail.com'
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
            email: 'bob@mail.com'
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
