/* eslint-disable no-console, arrow-parens, @typescript-eslint/no-var-requires,
  @typescript-eslint/explicit-function-return-type,@typescript-eslint/no-unsafe-call */

/*******************************************************************
 *
 *  THESE TESTS ALSO TEST READ- AND WRITE-STREAMS
 *
 *******************************************************************/

import {expect} from 'chai';

import {getInstanceIdHash} from '../lib/instance';
import {start} from '../lib/logger';
import {PLATFORMS} from '../lib/platforms';
import type {Instance} from '../lib/recipes';
import type {UnversionedObjectResult, WriteStorageApi} from '../lib/storage';
import {
    createFileReadStream,
    createSingleObjectThroughPurePlan,
    VERSION_UPDATES
} from '../lib/storage';
import type {SimpleReadStream} from '../lib/storage-base-common';
import {platform} from '../lib/system/platform';
import * as StorageStreams from '../lib/system/storage-streams';
import {createWebSocket} from '../lib/system/websocket';
import * as PromiseUtils from '../lib/util/promise';
import type {SHA256Hash, SHA256IdHash} from '../lib/util/type-checks';
import type {
    EncryptedConnectionInterface,
    WebSocketPromiseBasedInterface,
    WebsocketPromisifierAPI
} from '../lib/websocket-promisifier';
import {createWebsocketPromisifier} from '../lib/websocket-promisifier';

import * as StorageTestInit from './_helpers';
import type {OneTest$ReferenceTest} from './_register-types';

// eslint-disable-next-line no-var, @typescript-eslint/no-unused-vars
declare var WorkerGlobalScope: any;

// The SHA-256 of a zero-length file is this constant
const ZERO_LENGTH_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

// Just requiring the module starts the server at its default values so that it can run as a
// standalone script as well.
// const isBrowser =
//     (typeof window !== 'undefined' && getObjTypeName(window) === 'Window') ||
//     (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope);
// @ts-ignore - To TS this will always be either true or false when it checks the values
const isBrowser = platform === PLATFORMS.BROWSER;

// THIS IS WRITTEN IN THIS CONVOLUTED WAY to prevent SystemJS (browser) from trying to load
// those modules when it looks for imported modules with static parsing. The comm.server has to
// be started manually on localhost:8000 when running this test on the browser.
const commServerModule = '../lib/tools/communication-server.js';
const CommunicationServer = isBrowser ? undefined : require(commServerModule);

start({types: ['error']});

class TestConnection implements EncryptedConnectionInterface {
    webSocket: WebSocket;
    webSocketPB: WebSocketPromiseBasedInterface;
    switchToEvents: boolean = false;
    private textEncoder: TextEncoder;

    constructor(webSocket: WebSocket) {
        this.textEncoder = new TextEncoder();
        this.webSocket = webSocket;
        this.webSocketPB = {webSocket: this.webSocket};
        this.webSocket.addEventListener('message', (messageEvent: MessageEvent) => {
            if (!(messageEvent.data instanceof ArrayBuffer)) {
                console.error('Received data must be binary.');
            }
            this.emit('message', messageEvent.data);
        });
    }

    public close(_reason?: string) {
        this.webSocket.close();
    }

    public async sendMessage(data: string): Promise<void> {
        this.webSocket.send(this.textEncoder.encode(data));
    }

    public async sendBinaryMessage(data: Uint8Array) {
        this.webSocket.send(data);
    }
}

// Unique ID for the comm.server group in case the comm.server is used by more than one instance
const UUID = Math.random().toString(36).substring(2) + new Date().getTime().toString(36);

const MESSAGE_TYPES = {
    GET_OBJECT: 2,
    DO_MATH: 3,
    DO_NOTHING: 4,
    WAIT: 5
} as const;

// Produce text and binary files for the websocket-stream tests
const moduleCodeForWsTestFileCreation =
    `
'use strict;'

module.exports.createObjects = ` +
    async function createObjects(WriteStorage: WriteStorageApi) {
        const clobResult /** FileCreation*/ = await WriteStorage.storeUTF8Clob(
            `
5.3 Somatosensory Neurons have Receptive Fields

Each subcortical somatosensory neuron responds to modality-specific stimuli applied to a specific
region of the body or face.

For example, an axon in the medial lemniscus (i.e., the fiber tract) that responds to tactile
stimulation of the right index finger pad will not respond to tactile stimulation of any other
area in the hand, body or face. The stimulated area producing the response is called the neuron’s
receptive field (Figure 5.3). The neuron’s receptive field can also be defined anatomically as
that area of the sense organ (i.e., skin, muscles or joints) innervated directly or indirectly by
the neuron. Consequently, a somatosensory neuron can be described to channel information about
stimulus location - as well as stimulus modality. Furthermore, the size of a neuron’s receptive
field is related to the body area innervated/represented. The receptive fields of neurons
innervating/representing the finger pads, lips, and tongue are the smallest, whereas those of
neurons innervating/representing the shoulders, back and legs are the largest. For greater
accuracy in locating the point of stimulus contact or movement, smaller cutaneous receptive fields
are required. For fine motor control, as in playing the piano or speaking, small proprioceptive
receptive fields are required.

`.repeat(100)
        );

        const blobStream = WriteStorage.createFileWriteStream();

        blobStream.promise.catch(err => console.log(err));

        for (let i = 0; i < 16; i++) {
            const uint8Array = new Uint8Array(64 * 1002); // ca. 1 MB - but not exactly

            for (let j = 0; j < uint8Array.byteLength; j++) {
                uint8Array[j] = Math.floor(Math.random() * 255) + 1;
            }

            blobStream.write(uint8Array.buffer);
        }

        const blobResult = await blobStream.end();

        const zeroBlob = await WriteStorage.storeArrayBufferAsBlob(new ArrayBuffer(0));

        return WriteStorage.storeUnversionedObject({
            $type$: 'OneTest$ReferenceTest',
            clob: [clobResult.hash],
            blob: [blobResult.hash, zeroBlob.hash]
        });
    }.toString();

/**
 * The purpose of this function is to silence TypeScript without using "@ts-ignore"
 * @param {*} obj
 * @param {number} [idx=0]
 * @returns {SHA256Hash}
 */
function getHashFromResult(obj: any[] | undefined, idx = 0): SHA256Hash {
    if (!Array.isArray(obj)) {
        throw new Error('Not an array');
    }

    if (idx > obj.length) {
        throw new Error(`Index too big: idx: ${idx}, array length: ${obj.length}`);
    }

    if (typeof obj[idx] === undefined) {
        throw new Error('No such index #0');
    }

    return obj[idx];
}

function getObjectThroughStream(
    hash: SHA256Hash,
    encoding: undefined | 'base64' | 'utf8'
): SimpleReadStream<typeof encoding> {
    return createFileReadStream(hash, encoding);
}

function doMath(n: number) {
    return n * n;
}

async function doNothing() {
    await PromiseUtils.wait(10);
}

async function wait(t: number) {
    await PromiseUtils.wait(t);
}

describe('WebSocket promisifier and Streams tests', () => {
    let WS1: WebsocketPromisifierAPI;
    let WS2: WebsocketPromisifierAPI;

    let fileCreationResult: UnversionedObjectResult<OneTest$ReferenceTest>;

    let instanceIdHash: SHA256IdHash<Instance>;

    const commServerUrl = 'ws://127.0.0.1:8000/';
    const connectionPartnerPubKey = 'tests-' + UUID;

    const fakeWritestorageApiObj = {
        createFileWriteStream: StorageStreams.createFileWriteStream
    } as WriteStorageApi;

    before(async () => {
        if (CommunicationServer !== undefined) {
            CommunicationServer.stop();
            CommunicationServer.start({silent: true});
        }

        await StorageTestInit.init();

        const instance = getInstanceIdHash();

        if (instance !== undefined) {
            instanceIdHash = instance;
        }

        await StorageTestInit.createCodeModule(
            'WebsocketPromisifierTestFileCreation',
            moduleCodeForWsTestFileCreation
        );

        fileCreationResult = await createSingleObjectThroughPurePlan({
            module: '@module/WebsocketPromisifierTestFileCreation',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE}
        });
    });

    beforeEach(async () => {
        WS1 = createWebsocketPromisifier(fakeWritestorageApiObj, instanceIdHash);
        WS2 = createWebsocketPromisifier(fakeWritestorageApiObj, instanceIdHash);

        WS2.addService(0, MESSAGE_TYPES.GET_OBJECT, getObjectThroughStream);
        WS2.addService(0, MESSAGE_TYPES.DO_MATH, doMath);
        WS2.addService(0, MESSAGE_TYPES.DO_NOTHING, doNothing);
        WS2.addService(0, MESSAGE_TYPES.WAIT, wait);

        await Promise.all([
            WS1.connect(commServerUrl, connectionPartnerPubKey, 3000),
            WS2.connect(commServerUrl, connectionPartnerPubKey, 3000)
        ]).catch(err => {
            console.log('\nMake sure the communication server is running at localhost:8000\n');
            console.log(err);
            throw err;
        });

        WS1.promise.catch(err => {
            console.log(
                'Client #1 unexpected early close event:',
                err.code,
                '"' + err.message + '"'
            );
        });

        WS2.promise.catch(err => {
            console.log(
                'Client #2 unexpected early close event:',
                err.code,
                '"' + err.message + '"'
            );
        });
    });

    afterEach(async () => {
        WS1.close();
        WS2.close();

        try {
            // const [WS1stats, WS2stats] =
            await Promise.all([WS1.promise, WS2.promise]);
            // console.log(
            //     JSON.stringify(WS1stats, null, 4),
            //     JSON.stringify(WS2stats, null, 4),
            //     '\n'
            // );
        } catch (err) {
            console.log(err);
        }
    });

    after(() => {
        if (CommunicationServer !== undefined) {
            CommunicationServer.stop();
        }

        return StorageTestInit.deleteTestDB();
    });

    it('should fail to register 3rd client', async () => {
        let error = {
            message: '',
            code: 0
        };

        const wsObj = createWebsocketPromisifier(fakeWritestorageApiObj, instanceIdHash);

        try {
            await wsObj.connect(commServerUrl, connectionPartnerPubKey);
        } catch (err) {
            error = err;
        }

        expect(error.message).to.include('WSP-ONCL:');
        expect(error.message).to.include('Group full');
        expect(error.code).to.equal(4001);
    });

    it('should have created a WS object for clients 1 and 2', () => {
        expect(typeof WS1).to.equal('object');
        expect(typeof WS1.send).to.equal('function');
        expect(typeof WS1.close).to.equal('function');
        expect(typeof WS1.stats).to.equal('object');
        expect(typeof WS1.stats.sent).to.equal('number');
        expect(typeof WS1.stats.received).to.equal('number');
        expect(typeof WS2).to.equal('object');
        expect(typeof WS2.send).to.equal('function');
        expect(typeof WS2.close).to.equal('function');
        expect(typeof WS2.stats).to.equal('object');
        expect(typeof WS2.stats.sent).to.equal('number');
        expect(typeof WS2.stats.received).to.equal('number');
    });

    it('should execute simple requests on the remote site', async () => {
        const result = await WS1.send(MESSAGE_TYPES.DO_MATH, 12);
        expect(result).to.equal(144);
    });

    it('should get utf8 text file through a stream from the remote site', async () => {
        const result = await WS1.send(
            MESSAGE_TYPES.GET_OBJECT,
            getHashFromResult(fileCreationResult.obj.clob),
            'utf8'
        );
        expect(result).to.deep.equal({
            hash: getHashFromResult(fileCreationResult.obj.clob),
            status: 'exists'
        });
    });

    it('should get binary file through a stream from the remote site', async () => {
        const result = await WS1.send(
            MESSAGE_TYPES.GET_OBJECT,
            getHashFromResult(fileCreationResult.obj.blob)
        );

        expect(result).to.deep.equal({
            hash: getHashFromResult(fileCreationResult.obj.blob),
            status: 'exists'
        });
    });

    it('should get zero-length binary file through a stream from the remote site', async () => {
        expect(getHashFromResult(fileCreationResult.obj.blob, 1)).to.equal(ZERO_LENGTH_SHA256);

        const result = await WS1.send(MESSAGE_TYPES.GET_OBJECT, ZERO_LENGTH_SHA256);

        expect(result).to.deep.equal({
            hash: ZERO_LENGTH_SHA256,
            status: 'exists'
        });
    });

    it('should get binary file through a base64 stream from the remote site', async () => {
        const result = await WS1.send(
            MESSAGE_TYPES.GET_OBJECT,
            getHashFromResult(fileCreationResult.obj.blob),
            'base64'
        );
        expect(result).to.deep.equal({
            hash: getHashFromResult(fileCreationResult.obj.blob),
            status: 'exists'
        });
    });

    it('should work with a server function that returns nothing', async () => {
        const result = await WS1.send(MESSAGE_TYPES.DO_NOTHING);
        expect(result).to.equal(undefined);
    });

    it('should pass a load test with lots of parallel requests and streams', async function test1() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(42000);

        const NR_TESTS = 50;

        const fileStreams = [];
        const maths = [];

        for (let i = 0; i < NR_TESTS; i++) {
            fileStreams.push(
                WS1.send(
                    MESSAGE_TYPES.GET_OBJECT,
                    getHashFromResult(fileCreationResult.obj.blob)
                ).catch(err => err)
            );
            fileStreams.push(
                WS1.send(
                    MESSAGE_TYPES.GET_OBJECT,
                    getHashFromResult(fileCreationResult.obj.blob),
                    'base64'
                ).catch(err => err)
            );
            maths.push(WS1.send(MESSAGE_TYPES.DO_MATH, i).catch(err => err));
        }

        const fileStreamResults = await Promise.all(fileStreams);

        fileStreamResults.forEach(result => {
            expect(result).to.deep.equal({
                hash: getHashFromResult(fileCreationResult.obj.blob),
                status: 'exists'
            });
        });

        // Creates an array with n elements and ascending values ranging from 0..n
        function range(n: number) {
            return Array.from({length: n}, (_value, key) => key);
        }

        const mathResults = await Promise.all(maths);

        expect(mathResults).to.deep.equal(range(NR_TESTS).map(n => doMath(n)));
    });

    it.skip('should pong', async function test2() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(80000);
        await WS1.send(MESSAGE_TYPES.WAIT, 60000);
        expect(true).to.be.true;
    });

    it('should close the connection', async () => {
        WS1.close();
        WS2.close();

        const result1 = await WS1.promise.catch(ignore => ({
            sent: undefined,
            received: undefined
        }));
        const result2 = await WS2.promise.catch(ignore => ({
            sent: undefined,
            received: undefined
        }));

        expect(typeof result1.sent).to.equal('number');
        expect(typeof result1.received).to.equal('number');
        expect(typeof result2.sent).to.equal('number');
        expect(typeof result2.received).to.equal('number');
    });

    it('should apply a connection timeout', async function test3() {
        // eslint-disable-next-line no-invalid-this
        this.timeout(4000);

        const extraWS = createWebsocketPromisifier(fakeWritestorageApiObj, instanceIdHash);

        try {
            await extraWS.connect('ws://127.0.0.1:8000/', 'connecion-timoeut-test-' + UUID, 500);
        } catch (err) {
            expect(err.code, err).to.equal(4012);
        }

        try {
            await extraWS.promise;
        } catch (err) {
            expect(err.code, err).to.equal(4012);
        }

        extraWS.close();
    });
});
