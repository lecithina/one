/* eslint-disable no-mixed-operators */
/**
 * @author Sebastian Șandru <sebastian@refinio.net>
 *
 * Updated for new channel model where channel identity is based on participants only.
 * Owner is metadata at the channel level, not part of channel identity.
 */

import {expect} from 'chai';

import {closeAndDeleteCurrentInstance} from '@refinio/one.core-exp/lib/instance.js';
import type {HashGroup, Person} from '@refinio/one.core-exp/lib/recipes.js';
import {
    getObjectByIdHash,
    storeVersionedObject
} from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import {storeUnversionedObject} from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import {calculateIdHashOfObj} from '@refinio/one.core-exp/lib/util/object.js';
import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import type ChannelManager from '../lib/models/ChannelManager.js';
import type {ChannelRegistry} from '../lib/recipes/ChannelRecipes.js';
import * as StorageTestInit from './_helpers.js';
import TestModel from './utils/TestModel.js';
import {wait} from '@refinio/one.core-exp/lib/util/promise.js';
import {createTestIdentity} from './utils/createTestIdentity.js';

let channelManager: ChannelManager;
let testModel: TestModel;
const howMany = 20;

// Test persons and their participant hashes
let person1: SHA256IdHash<Person>;
let person2: SHA256IdHash<Person>;
let person3: SHA256IdHash<Person>;
let personNoOwner: SHA256IdHash<Person>;

let firstHash: SHA256Hash<HashGroup<Person>>;
let secondHash: SHA256Hash<HashGroup<Person>>;
let thirdHash: SHA256Hash<HashGroup<Person>>;
let noOwnerHash: SHA256Hash<HashGroup<Person>>;

// Channel hashes array for iteration tests
let channelHashes: SHA256Hash<HashGroup<Person>>[];

/**
 * Helper to create a HashGroup and return its hash
 */
async function createParticipantsHash(
    participants: SHA256IdHash<Person>[]
): Promise<SHA256Hash<HashGroup<Person>>> {
    const hashGroup: HashGroup<Person> = {
        $type$: 'HashGroup',
        person: new Set(participants)
    };
    const result = await storeUnversionedObject(hashGroup);
    return result.hash;
}

async function getChannelRegistry() {
    const registryIdHash: SHA256IdHash<ChannelRegistry> = await calculateIdHashOfObj({
        $type$: 'ChannelRegistry',
        id: 'ChannelRegistry'
    });
    return await getObjectByIdHash(registryIdHash);
}

describe('Channel Iterators test', () => {
    before(async () => {
        await StorageTestInit.init();

        // Create test persons
        const id1 = await createTestIdentity('test1@example.com');
        const id2 = await createTestIdentity('test2@example.com');
        const id3 = await createTestIdentity('test3@example.com');
        const idNoOwner = await createTestIdentity('noowner@example.com');

        person1 = id1.person;
        person2 = id2.person;
        person3 = id3.person;
        personNoOwner = idNoOwner.person;

        // Create participant hashes
        firstHash = await createParticipantsHash([person1]);
        secondHash = await createParticipantsHash([person2]);
        thirdHash = await createParticipantsHash([person3]);
        noOwnerHash = await createParticipantsHash([personNoOwner]);

        channelHashes = [firstHash, secondHash, thirdHash];

        const model = new TestModel('ws://localhost:8000');
        await model.init(undefined);
        testModel = model;
        channelManager = model.channelManager;
    });

    after(async () => {
        await testModel.shutdown();
        await closeAndDeleteCurrentInstance();
    });

    it('should create channels and init channelManager', async () => {
        await channelManager.createChannel([person1]);
        await channelManager.createChannel([person2]);
        await channelManager.createChannel([person3]);
    });

    it('should get zero objects by iterator', async () => {
        for (const participants of channelHashes) {
            let iterCount = 0;
            for await (const _ of channelManager.objectIterator({participants})) {
                ++iterCount;
            }
            expect(iterCount).to.be.equal(0);
        }
    });

    it('should get zero objects by getObjects', async () => {
        for (const participants of channelHashes) {
            const retrievedObjects = await channelManager.getObjects({participants});
            expect(retrievedObjects).to.have.length(0);
        }
    });

    it('should add data to created channels', async () => {
        await Promise.all(
            channelHashes.map(async (participants: SHA256Hash<HashGroup<Person>>) => {
                for (let i = 0; i < howMany; i++) {
                    await channelManager.postToChannel(participants, {
                        $type$: 'BodyTemperature',
                        temperature: Math.random()
                    });
                }
            })
        );
        await wait(100);
        const channelRegistry = Array.from((await getChannelRegistry()).obj.channels.keys());
        // 3 from channelHashes.length
        // 1 from Models which create their channel on Model.init
        const numberOfCreatedChannels = 3 + 1;
        expect(channelRegistry).to.have.length(numberOfCreatedChannels);
    }).timeout(20000);

    it('should get objects', async () => {
        for (const participants of channelHashes) {
            const retrievedObjects = await channelManager.getObjects({participants});
            expect(retrievedObjects).to.have.length(howMany);
        }
    });

    it('should add data to a NO OWNER channel and retrieve them', async () => {
        await channelManager.createChannel([personNoOwner], null);
        await channelManager.postToChannel(
            noOwnerHash,
            {
                $type$: 'BodyTemperature',
                temperature: Math.random()
            },
            null
        );
        const retrievedObjects = await channelManager.getObjects({participants: noOwnerHash});
        expect(retrievedObjects).to.have.length(1);
    });

    it('should add more data to channels', async () => {
        // Add another batch of data to each channel
        await Promise.all(
            channelHashes.map(async (participants: SHA256Hash<HashGroup<Person>>) => {
                for (let i = 0; i < howMany; i++) {
                    await channelManager.postToChannel(participants, {
                        $type$: 'BodyTemperature',
                        temperature: Math.random()
                    });
                }
            })
        );
        await wait(100);

        // Each channel should now have howMany * 2 items
        for (const participants of channelHashes) {
            const retrievedObjects = await channelManager.getObjects({participants});
            expect(retrievedObjects).to.have.length(howMany * 2);
        }
    }).timeout(20000);

    /** Tests for getObjects **/

    it('should test getObjects returns all data', async () => {
        for (const participants of channelHashes) {
            const retrievedObjects = await channelManager.getObjects({participants});
            expect(retrievedObjects).to.have.length(howMany * 2);
        }
    });

    it('should test getObjects with queryOptions.from', async () => {
        for (const participants of channelHashes) {
            const retrievedObjects = await channelManager.getObjects({participants});
            const from = retrievedObjects[retrievedObjects.length / 2].creationTime;

            const objectsFrom = await channelManager.getObjects({
                participants,
                from: new Date(from)
            });
            expect(objectsFrom).to.have.length((howMany * 2) / 2);
        }
    });

    it('should test getObjects with queryOptions.from and queryOptions.to', async () => {
        for (const participants of channelHashes) {
            const retrievedObjects = await channelManager.getObjects({participants});
            const from = retrievedObjects[retrievedObjects.length / 2].creationTime;
            const to = retrievedObjects[retrievedObjects.length - 2].creationTime;
            const objectsFrom = await channelManager.getObjects({
                participants,
                from: from,
                to: to
            });
            expect(objectsFrom).to.have.length((howMany * 2) / 2 - 1);
        }
    });

    it('should test getObjects with queryOptions.count', async () => {
        const count = 10;

        for (const participants of channelHashes) {
            const retrievedObjects = await channelManager.getObjects({
                participants,
                count: count
            });
            expect(retrievedObjects).to.have.length(count);
        }
    });

    it('should test getObjects with queryOptions.count, queryOptions.from and queryOptions.to', async () => {
        const count = 10;

        for (const participants of channelHashes) {
            const retrievedObjects = await channelManager.getObjects({participants});
            const from = retrievedObjects[retrievedObjects.length / 2].creationTime;
            const to = retrievedObjects[retrievedObjects.length - 2].creationTime;

            const objectsFromTo = await channelManager.getObjects({
                participants,
                count: count,
                from: from,
                to: to
            });
            expect(objectsFromTo).to.have.length(count);
        }
    });

    /** Tests for getObjectsWithType **/

    it('should test getObjectsWithType with specific type', async () => {
        for (const participants of channelHashes) {
            const retrievedObjects = await channelManager.getObjectsWithType('BodyTemperature', {
                participants
            });
            expect(retrievedObjects).to.have.length(howMany * 2);
        }
    });

    it('should test getObjectsWithType with specific type and queryOptions.from', async () => {
        for (const participants of channelHashes) {
            const retrievedObjects = await channelManager.getObjectsWithType('BodyTemperature', {
                participants
            });
            const from = retrievedObjects[retrievedObjects.length / 2].creationTime;

            const objectsFrom = await channelManager.getObjectsWithType('BodyTemperature', {
                participants,
                from: from
            });
            expect(objectsFrom).to.have.length((howMany * 2) / 2);
        }
    });

    it('should test getObjectsWithType with specific type and queryOptions.from and queryOptions.to', async () => {
        for (const participants of channelHashes) {
            const retrievedObjects = await channelManager.getObjectsWithType('BodyTemperature', {
                participants
            });
            const from = retrievedObjects[retrievedObjects.length / 2].creationTime;
            const to = retrievedObjects[retrievedObjects.length - 2].creationTime;
            const objectsFrom = await channelManager.getObjectsWithType('BodyTemperature', {
                participants,
                from: from,
                to: to
            });
            expect(objectsFrom).to.have.length((howMany * 2) / 2 - 1);
        }
    });

    it('should test getObjectsWithType with specific type and queryOptions.count', async () => {
        const count = 10;

        for (const participants of channelHashes) {
            const retrievedObjects = await channelManager.getObjectsWithType('BodyTemperature', {
                participants,
                count: count
            });
            expect(retrievedObjects).to.have.length(count);
        }
    });

    it('should test getObjectsWithType with specific type and queryOptions.count, queryOptions.from and queryOptions.to', async () => {
        const count = 10;

        for (const participants of channelHashes) {
            const retrievedObjects = await channelManager.getObjectsWithType('BodyTemperature', {
                participants
            });
            const from = retrievedObjects[retrievedObjects.length / 2].creationTime;
            const to = retrievedObjects[retrievedObjects.length - 2].creationTime;

            const objectsFromTo = await channelManager.getObjectsWithType('BodyTemperature', {
                participants,
                count: count,
                from: from,
                to: to
            });
            expect(objectsFromTo).to.have.length(count);
        }
    });

    it('should test getObjectsWithType with non-matching type returns empty', async () => {
        for (const participants of channelHashes) {
            const retrievedObjects = await channelManager.getObjectsWithType('Person' as any, {
                participants
            });
            expect(retrievedObjects).to.have.length(0);
        }
    });
});
