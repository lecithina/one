import {expect} from 'chai';
import {readFile} from 'fs/promises';
import * as StorageTestInit from './_helpers.js';
import TestModel from './utils/TestModel.js';
import {closeAndDeleteCurrentInstance} from '@refinio/one.core-exp/lib/instance.js';
import path from 'path';
import {statSync} from 'fs';
import TopicModel from '../lib/models/Chat/TopicModel.js';
import TopicRoom from '../lib/models/Chat/TopicRoom.js';
import type {BlobDescriptor} from '../lib/models/BlobCollectionModel.js';

function buildTestFile(): File {
    const filePath = './test/consent.pdf';
    const stats = statSync(filePath);

    return {
        lastModified: stats.ctimeMs,
        name: path.basename(filePath),
        size: stats.size,
        type: 'application/pdf',
        arrayBuffer: () => readFile(filePath)
    } as unknown as File;
}

describe('Consent', () => {
    const testModel = new TestModel('ws://localhost:8000');
    const topicModel = new TopicModel(testModel.channelManager, testModel.leuteModel);
    let topicRoom: TopicRoom;

    before(async () => {
        await StorageTestInit.init();
        await testModel.init(undefined);
        await topicModel.init();
        const everyoneTopic = await topicModel.createEveryoneTopic();
        topicRoom = new TopicRoom(everyoneTopic, testModel.channelManager, testModel.leuteModel);
    });
    after(async () => {
        await testModel.shutdown();
        await topicModel.shutdown();
        await closeAndDeleteCurrentInstance();
    });

    it('should receive a message', async function () {
        /** This test is not right because the event is broken. fixme
        const messagePromise: Promise<ObjectData<ChatMessage>> = new Promise(resolve => {
            topicRoom.onNewMessageReceived(msg => resolve(msg));
        });

        await topicRoom.sendMessage('the message');
        const message = await messagePromise;
        expect(message.data.text).to.equal('the message');
         */
    });

    it('should receive a message containing a BlobDescriptors', async function () {
        /** This test is not right because the event is broken. fixme
         const messagePromise: Promise<ObjectData<ChatMessage>> = new Promise(resolve => {
            topicRoom.onNewMessageReceived(msg => resolve(msg));
        });
        const file = buildTestFile();
        await topicRoom.sendMessageWithAttachmentAsFile('with attachment', [file]);
        const message = await messagePromise;
        expect(message.data.attachments?.length).to.not.equal(0);
        */
    });

    it.skip('should recover the file from BlobDescriptors', async function () {
        // TODO: retrieveAllMessagesWithAttachments method removed, update test
        const messages: any[] = []; // await topicRoom.retrieveAllMessagesWithAttachments();
        const messageWithAttachment = messages[1];

        expect(messageWithAttachment.data.attachments).to.not.be.undefined;
        const blobDescriptor = messageWithAttachment.data.attachments[0] as BlobDescriptor;

        expect(blobDescriptor.data instanceof ArrayBuffer);
    });
});

describe('Multi-topic with same participants (discriminator test)', () => {
    const testModel = new TestModel('ws://localhost:8000');
    const topicModel = new TopicModel(testModel.channelManager, testModel.leuteModel);
    let topic1Room: TopicRoom;
    let topic2Room: TopicRoom;
    let topicAlpha: any;
    let topicBeta: any;

    before(async () => {
        await StorageTestInit.init();
        await testModel.init(undefined);
        await topicModel.init();

        // Get the main identity to use as participant
        const myId = await testModel.leuteModel.myMainIdentity();

        // Create two topics with the SAME participants but different names/IDs
        // This uses the public createTopic API
        topicAlpha = await topicModel.createTopic(
            'Topic Alpha',
            [myId],
            'topic-alpha-id'
        );
        topicBeta = await topicModel.createTopic(
            'Topic Beta',
            [myId],
            'topic-beta-id'
        );

        topic1Room = new TopicRoom(topicAlpha, testModel.channelManager, testModel.leuteModel);
        topic2Room = new TopicRoom(topicBeta, testModel.channelManager, testModel.leuteModel);

        console.log('[Test] Created Topic Alpha:', topicAlpha.id, 'channel:', String(topicAlpha.channel).substring(0, 16));
        console.log('[Test] Created Topic Beta:', topicBeta.id, 'channel:', String(topicBeta.channel).substring(0, 16));
    });

    after(async () => {
        await testModel.shutdown();
        await topicModel.shutdown();
        await closeAndDeleteCurrentInstance();
    });

    it('should keep messages separate between topics with same participants', async function () {
        // Send different messages to each topic
        await topic1Room.sendMessage('Message for Topic Alpha');
        await topic2Room.sendMessage('Message for Topic Beta');

        // Retrieve messages from each topic
        const topic1Messages = await topic1Room.retrieveAllMessages();
        const topic2Messages = await topic2Room.retrieveAllMessages();

        console.log('[Test] Topic Alpha messages:', topic1Messages.length, topic1Messages.map(m => m.data.text));
        console.log('[Test] Topic Beta messages:', topic2Messages.length, topic2Messages.map(m => m.data.text));

        // Verify each topic only has its own messages
        expect(topic1Messages.length).to.equal(1);
        expect(topic2Messages.length).to.equal(1);

        expect(topic1Messages[0].data.text).to.equal('Message for Topic Alpha');
        expect(topic2Messages[0].data.text).to.equal('Message for Topic Beta');

        // Verify messages are NOT mixed (this was the bug before discriminator)
        const topic1HasBetaMessage = topic1Messages.some(m => m.data.text === 'Message for Topic Beta');
        const topic2HasAlphaMessage = topic2Messages.some(m => m.data.text === 'Message for Topic Alpha');

        expect(topic1HasBetaMessage).to.be.false;
        expect(topic2HasAlphaMessage).to.be.false;
    });

    it('should have different channel IDs for topics with same participants', async function () {
        // The channel references should be DIFFERENT because discriminator is different
        console.log('[Test] Topic Alpha channel:', topicAlpha.channel);
        console.log('[Test] Topic Beta channel:', topicBeta.channel);

        expect(topicAlpha.channel).to.not.equal(topicBeta.channel);
    });
});
