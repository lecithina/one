/* eslint-disable no-console, arrow-parens, no-await-in-loop */

/*
 * If you want to adjust the directory you will have to do it here and in chumSyncTestBob
 * Conf.NAME.initialDataObj.directory
 */

import {createObjects as createAccessObjects} from '../lib/access';
import {closeInstance} from '../lib/instance';
import {start as startLogger} from '../lib/logger';
import type {BLOB, CLOB, Plan} from '../lib/recipes';
import type {
    FileCreation,
    PlanOptions,
    UnversionedObjectResult,
    VersionedObjectResult,
    WriteStorageApi
} from '../lib/storage';
import {createManyObjectsThroughPurePlan, VERSION_UPDATES} from '../lib/storage';
import {SET_ACCESS_MODE} from '../lib/storage-base-common';
import {storeUnversionedObject} from '../lib/storage-unversioned-objects';
import {storeVersionedObject} from '../lib/storage-versioned-objects';
import {createRandomString} from '../lib/system/crypto-helpers';
import {listAllIdHashes, storeUTF8Clob} from '../lib/system/storage-base';
import {createFileWriteStream} from '../lib/system/storage-streams';
import type {SHA256Hash} from '../lib/util/type-checks';
import {isInteger, isString} from '../lib/util/type-checks-basic';
// import {createCryptoHash} from '../lib/system/crypto-helpers';
import {CONFIGURATION} from './_chum-sync-common';
import {createCodeModule, init, objWithNumberValuesToReadableStr} from './_helpers';
import type {OneTest$Email, OneTest$KeyValueMap, OneTest$ReferenceTest} from './_register-types';

const FAKE_STORAGE_WRITE_API = {
    storeUnversionedObject,
    createFileWriteStream,
    storeVersionedObject: obj => storeVersionedObject(obj, '0'.repeat(64) as SHA256Hash<Plan>),
    storeUTF8Clob,
    // createManyObjectsThroughPureSubPlan<M extends string>(
    //     planOptions: PlanOptions<M>,
    //     ...args: readonly any[]
    // ): Promise<PlanReturnTypeMany<M>>;
    createManyObjectsThroughPureSubPlan: <M extends string>(
        planOptions: PlanOptions<M>,
        ...args: readonly any[]
    ) => createManyObjectsThroughPurePlan(planOptions, args)
} as WriteStorageApi;

/* ========================================================================================
 * LEAF NODE OBJECTS
 * ======================================================================================== */

async function createTestFiles(
    WriteStorage: WriteStorageApi,
    moduleCreateRandomString: typeof createRandomString,
    depth: number = 1000,
    previousLastRoot?: UnversionedObjectResult<OneTest$ReferenceTest>
): Promise<UnversionedObjectResult<OneTest$ReferenceTest>> {
    function createRandKVMapObj(): Promise<UnversionedObjectResult<OneTest$KeyValueMap>> {
        return WriteStorage.storeUnversionedObject({
            $type$: 'OneTest$KeyValueMap',
            name: `Demo Map ${Math.floor(Math.random() * 10000)}`,
            keyJsType: 'string',
            valueJsType: 'string',
            item: Array.from({length: Math.floor(Math.random() * 26) + 2}, (_x, i) => ({
                key: String(i * 10),
                value: [String(i * 100)]
            }))
        });
    }

    async function createRandEmailObj(
        versionCount: number = 1
    ): Promise<VersionedObjectResult<OneTest$Email>> {
        const messageId = await moduleCreateRandomString(64);

        // To create "many" for ID references; will not run when creating only 1 email object
        for (let i = 0; i < versionCount - 1; i++) {
            // eslint-disable-next-line no-await-in-loop
            await WriteStorage.storeVersionedObject({
                $type$: 'OneTest$Email',
                messageID: messageId,
                date: Date.now() - Math.floor(Math.random() * 10000),
                // eslint-disable-next-line no-await-in-loop
                subject: await moduleCreateRandomString(100)
            });
        }

        // The only object created when versionCount is 1. When creating many, any of them can
        // be returned, because the ID hash is the same.
        return await WriteStorage.storeVersionedObject({
            $type$: 'OneTest$Email',
            messageID: messageId,
            date: Date.now() - Math.floor(Math.random() * 10000),
            subject: await moduleCreateRandomString(100)
        });
    }

    async function createRandomBlob(): Promise<FileCreation<BLOB>> {
        const blob1Stream = WriteStorage.createFileWriteStream();
        blob1Stream.promise.catch(err => console.log(err));

        for (let i = 1; i < Math.floor(Math.random() * 32) + 2; i++) {
            const uint8Array = new Uint8Array(256);

            for (let j = 0; j < uint8Array.byteLength; j++) {
                uint8Array[j] = (i * j) % 255;
            }

            blob1Stream.write(uint8Array.buffer);
        }

        return await blob1Stream.end();
    }

    async function createRandomClob(): Promise<FileCreation<CLOB>> {
        return await WriteStorage.storeUTF8Clob(
            await moduleCreateRandomString(Math.floor(Math.random() * 2049) + 100)
        );
    }

    let lastRoot: UnversionedObjectResult<OneTest$ReferenceTest> | undefined = previousLastRoot;

    for (let i = 0; i < depth; i++) {
        lastRoot = await WriteStorage.storeUnversionedObject({
            $type$: 'OneTest$ReferenceTest',
            versionedRef: Math.random() < 0.6 ? [(await createRandEmailObj()).hash] : undefined,
            unversionedRef: lastRoot ? [lastRoot.hash] : [(await createRandKVMapObj()).hash],
            idRef:
                Math.random() < 0.01
                    ? [(await createRandEmailObj(Math.floor(Math.random() * 100))).idHash]
                    : undefined,
            blob: Math.random() < 0.1 ? [(await createRandomBlob()).hash] : undefined,
            clob: Math.random() < 0.1 ? [(await createRandomClob()).hash] : undefined
        });
    }

    if (lastRoot === undefined) {
        throw new Error('lastRoot is undefined, "depth": ' + depth);
    }

    return lastRoot;
}

// const MessageBus = createMessageBus('test:large-db-create-files');

// startLogger({includeInstanceName: true, types: ['log', 'alert', 'error']});
startLogger({includeInstanceName: true, types: ['alert', 'error']});

let reportInterval: undefined | NodeJS.Timeout;

async function setupStorage(dir: string, nrOfTrees: number, depthOfTrees: number): Promise<void> {
    if (!isString(dir) || !isInteger(nrOfTrees) || !isInteger(depthOfTrees)) {
        throw new Error('Function requires a string and two numeric parameters');
    }

    await init({
        email: CONFIGURATION.alice.initialDataObj.email,
        name: CONFIGURATION.alice.initialDataObj.instanceName,
        dbKey: dir,
        deleteDb: false,
        initiallyEnabledReverseMapTypes: []
    });

    // Crude method to prevent recreating already existing files - to spare SSDs from
    // getting many useless writes
    const idHashes = await listAllIdHashes();

    if (idHashes.length > 20) {
        console.log('Test files already exist');
        return;
    }

    const [, bobCreationResult] = await createManyObjectsThroughPurePlan(
        {
            module: '@one/identity',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
        },
        CONFIGURATION.alice.person,
        CONFIGURATION.bob.person
    );

    const fileCreationCode = `'use strict;'
            module.exports.createObjects = ${createTestFiles.toString()}`;

    await createCodeModule('LargeTestFileCreation', fileCreationCode);

    console.log(
        'TEST FILE CREATION [START]: ',
        objWithNumberValuesToReadableStr(process.memoryUsage())
    );

    reportInterval = setInterval(() => {
        console.log('ALICE: ', objWithNumberValuesToReadableStr(process.memoryUsage()));
    }, 1000);

    const testFileCreationStart = Date.now();

    /* ===================================================================
     * Each iteration creates a new deep graph that has to be iterated
     * over by the chum-exporter: EDIT NR OF ITERATIONS
     * =================================================================== */
    for (let nrAccessibleGraphs = 0; nrAccessibleGraphs < nrOfTrees; nrAccessibleGraphs++) {
        // const root = await createSingleObjectThroughPurePlan(
        //     {
        //         module: '@module/LargeTestFileCreation',
        //         versionMapPolicy: {'*': VERSION_UPDATES.ALWAYS}
        //     },
        //     createRandomString,
        //     /* ===================================================================
        //      * EDIT GRAPH DEPTH HERE
        //      * =================================================================== */
        //     15000
        // );

        // await createSingleObjectThroughPurePlan({module: '@one/access'}, [
        //     {
        //         object: root.hash,
        //         person: [bobIdRef],
        //         group: [],
        //         mode: SET_ACCESS_MODE.REPLACE
        //     }
        // ]);
        // WriteStorage: WriteStorageApi, accessRequests: SetAccessParam[]
        const root = await createTestFiles(
            FAKE_STORAGE_WRITE_API,
            createRandomString,
            depthOfTrees
        );

        await createAccessObjects(FAKE_STORAGE_WRITE_API, [
            {
                object: root.hash,
                person: [bobCreationResult.idHash],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);
    }

    clearInterval(reportInterval);

    console.log(
        `TEST FILE CREATION [DONE]: ${Math.round((Date.now() - testFileCreationStart) / 1000)} s\n`,
        objWithNumberValuesToReadableStr(process.memoryUsage())
    );

    closeInstance();
}

async function run(): Promise<void> {
    await setupStorage(CONFIGURATION.alice.initialDataObj.directory + '-large-deep', 10, 2500);
    await setupStorage(CONFIGURATION.alice.initialDataObj.directory + '-large-shallow', 2500, 10);
}

run()
    .then(console.log)
    .catch(err => {
        if (reportInterval !== undefined) {
            clearInterval(reportInterval);
        }

        console.error(err);
    });
