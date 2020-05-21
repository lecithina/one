"use strict";

var _chai = require("chai");

var _logger = require("../lib/logger");

var _storage = require("../lib/storage");

var StorageStreams = require("../lib/system/storage-streams");

var PromiseUtils = require("../lib/util/promise");

var _typeChecksBasic = require("../lib/util/type-checks-basic");

var _websocketPromisifier = require("../lib/websocket-promisifier");

var _instance = require("../lib/instance");

var StorageTestInit = require("./_helpers");

const isBrowser = typeof window !== 'undefined' && (0, _typeChecksBasic.getObjTypeName)(window) === 'Window' || typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope;
const commServerModule = '../lib/tools/communication-server.js';
const CommunicationServer = isBrowser ? undefined : require(commServerModule);
(0, _logger.start)({
  types: ['error']
});
const UUID = Math.random().toString(36).substring(2) + new Date().getTime().toString(36);

const moduleCodeForWsTestFileCreation = `
'use strict;'

module.exports.createObjects = ` + async function createObjects(WriteStorage) {
  const clobResult = await WriteStorage.storeUTF8Clob(`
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

`.repeat(100));
  const blobStream = WriteStorage.createFileWriteStream();
  blobStream.promise.catch(err => console.log(err));

  for (let i = 0; i < 16; i++) {
    const uint8Array = new Uint8Array(64 * 1002);

    for (let j = 0; j < uint8Array.byteLength; j++) {
      uint8Array[j] = Math.floor(Math.random() * 255) + 1;
    }

    blobStream.write(uint8Array.buffer);
  }

  const blobResult = await blobStream.end();
  return WriteStorage.storeUnversionedObject({
    type: 'OneTest$ReferenceTest',
    clob: [clobResult.hash],
    blob: [blobResult.hash]
  });
}.toString();

function getHashFromResult(obj) {
  if (!Array.isArray(obj)) {
    throw new Error('Not an array');
  }

  if (typeof obj[0] === undefined) {
    throw new Error('No such index #0');
  }

  return obj[0];
}

const MESSAGE_TYPES = {
  GET_OBJECT: 2,
  DO_MATH: 3,
  DO_NOTHING: 4,
  WAIT: 5
};
describe('WebSocket promisifier and Streams tests', () => {
  let WS1;
  let WS2;
  let fileCreationResult;
  let instanceIdHash;

  function getObjectThroughStream(hash, encoding) {
    return (0, _storage.createFileReadStream)(hash, encoding);
  }

  function doMath(n) {
    return n * n;
  }

  async function doNothing() {
    await PromiseUtils.wait(10);
  }

  async function wait(t) {
    await PromiseUtils.wait(t);
  }

  const commServerUrl = 'ws://127.0.0.1:8000/';
  const connectionPartnerPubKey = 'tests-' + UUID;
  const fakeWritestorageApiObj = {
    createFileWriteStream: StorageStreams.createFileWriteStream
  };
  before(async () => {
    if (CommunicationServer !== undefined) {
      CommunicationServer.stop();
      CommunicationServer.start({
        silent: true
      });
    }

    await StorageTestInit.init();
    const instance = (0, _instance.getInstanceIdHash)();

    if (instance !== undefined) {
      instanceIdHash = instance;
    }

    await StorageTestInit.createCodeModule('WebsocketPromisifierTestFileCreation', moduleCodeForWsTestFileCreation);
    fileCreationResult = await (0, _storage.createSingleObjectThroughPurePlan)({
      module: '@module/WebsocketPromisifierTestFileCreation',
      versionMapPolicy: {
        '*': _storage.VERSION_UPDATES.NONE
      }
    });
  });
  beforeEach(async () => {
    WS1 = (0, _websocketPromisifier.createWebsocketPromisifier)(fakeWritestorageApiObj, instanceIdHash);
    WS2 = (0, _websocketPromisifier.createWebsocketPromisifier)(fakeWritestorageApiObj, instanceIdHash);
    WS2.addService(0, MESSAGE_TYPES.GET_OBJECT, getObjectThroughStream);
    WS2.addService(0, MESSAGE_TYPES.DO_MATH, doMath);
    WS2.addService(0, MESSAGE_TYPES.DO_NOTHING, doNothing);
    WS2.addService(0, MESSAGE_TYPES.WAIT, wait);
    await Promise.all([WS1.connect(commServerUrl, connectionPartnerPubKey, 3000), WS2.connect(commServerUrl, connectionPartnerPubKey, 3000)]).catch(err => {
      console.log('\nMake sure the communication server is running at localhost:8000\n');
      console.log(err);
      throw err;
    });
    WS1.promise.catch(err => {
      console.log('Client #1 unexpected early close event:', err.code, '"' + err.message + '"');
    });
    WS2.promise.catch(err => {
      console.log('Client #2 unexpected early close event:', err.code, '"' + err.message + '"');
    });
  });
  afterEach(async () => {
    WS1.close();
    WS2.close();

    try {
      await Promise.all([WS1.promise, WS2.promise]);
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
    const wsObj = (0, _websocketPromisifier.createWebsocketPromisifier)(fakeWritestorageApiObj, instanceIdHash);

    try {
      await wsObj.connect(commServerUrl, connectionPartnerPubKey);
    } catch (err) {
      error = err;
    }

    (0, _chai.expect)(error.message).to.include('WSP-ONCL:');
    (0, _chai.expect)(error.message).to.include('is already full');
    (0, _chai.expect)(error.code).to.equal(4001);
  });
  it('should have created a WS object for clients 1 and 2', () => {
    (0, _chai.expect)(typeof WS1).to.equal('object');
    (0, _chai.expect)(typeof WS1.send).to.equal('function');
    (0, _chai.expect)(typeof WS1.close).to.equal('function');
    (0, _chai.expect)(typeof WS1.stats).to.equal('object');
    (0, _chai.expect)(typeof WS1.stats.sent).to.equal('number');
    (0, _chai.expect)(typeof WS1.stats.received).to.equal('number');
    (0, _chai.expect)(typeof WS2).to.equal('object');
    (0, _chai.expect)(typeof WS2.send).to.equal('function');
    (0, _chai.expect)(typeof WS2.close).to.equal('function');
    (0, _chai.expect)(typeof WS2.stats).to.equal('object');
    (0, _chai.expect)(typeof WS2.stats.sent).to.equal('number');
    (0, _chai.expect)(typeof WS2.stats.received).to.equal('number');
  });
  it('should execute simple requests on the remote site', async () => {
    const result = await WS1.send(MESSAGE_TYPES.DO_MATH, 12);
    (0, _chai.expect)(result).to.equal(144);
  });
  it('should get utf8 text file through a stream from the remote site', async () => {
    const result = await WS1.send(MESSAGE_TYPES.GET_OBJECT, getHashFromResult(fileCreationResult.obj.clob), 'utf8');
    (0, _chai.expect)(result).to.deep.equal({
      hash: getHashFromResult(fileCreationResult.obj.clob),
      status: 'exists'
    });
  });
  it('should get binary file through a stream from the remote site', async () => {
    const result = await WS1.send(MESSAGE_TYPES.GET_OBJECT, getHashFromResult(fileCreationResult.obj.blob));
    (0, _chai.expect)(result).to.deep.equal({
      hash: getHashFromResult(fileCreationResult.obj.blob),
      status: 'exists'
    });
  });
  it('should get binary file through a base64 stream from the remote site', async () => {
    const result = await WS1.send(MESSAGE_TYPES.GET_OBJECT, getHashFromResult(fileCreationResult.obj.blob), 'base64');
    (0, _chai.expect)(result).to.deep.equal({
      hash: getHashFromResult(fileCreationResult.obj.blob),
      status: 'exists'
    });
  });
  it('should work with a server function that returns nothing', async () => {
    const result = await WS1.send(MESSAGE_TYPES.DO_NOTHING);
    (0, _chai.expect)(result).to.equal(undefined);
  });
  it('should pass a load test with lots of parallel requests and streams', async function test1() {
    this.timeout(42000);
    const NR_TESTS = 50;
    const fileStreams = [];
    const maths = [];

    for (let i = 0; i < NR_TESTS; i++) {
      fileStreams.push(WS1.send(MESSAGE_TYPES.GET_OBJECT, getHashFromResult(fileCreationResult.obj.blob)).catch(err => err));
      fileStreams.push(WS1.send(MESSAGE_TYPES.GET_OBJECT, getHashFromResult(fileCreationResult.obj.blob), 'base64').catch(err => err));
      maths.push(WS1.send(MESSAGE_TYPES.DO_MATH, i).catch(err => err));
    }

    const fileStreamResults = await Promise.all(fileStreams);
    fileStreamResults.forEach(result => {
      (0, _chai.expect)(result).to.deep.equal({
        hash: getHashFromResult(fileCreationResult.obj.blob),
        status: 'exists'
      });
    });

    function range(n) {
      return Array.from({
        length: n
      }, (_value, key) => key);
    }

    const mathResults = await Promise.all(maths);
    (0, _chai.expect)(mathResults).to.deep.equal(range(NR_TESTS).map(n => doMath(n)));
  });
  it.skip('should pong', async function test2() {
    this.timeout(80000);
    await WS1.send(MESSAGE_TYPES.WAIT, 60000);
    (0, _chai.expect)(true).to.be.true;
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
    (0, _chai.expect)(typeof result1.sent).to.equal('number');
    (0, _chai.expect)(typeof result1.received).to.equal('number');
    (0, _chai.expect)(typeof result2.sent).to.equal('number');
    (0, _chai.expect)(typeof result2.received).to.equal('number');
  });
  it('should apply a connection timeout', async function test3() {
    this.timeout(4000);
    const extraWS = (0, _websocketPromisifier.createWebsocketPromisifier)(fakeWritestorageApiObj, instanceIdHash);

    try {
      await extraWS.connect('ws://127.0.0.1:8000/', 'connecion-timoeut-test-' + UUID, 500);
    } catch (err) {
      (0, _chai.expect)(err.code, err).to.equal(4012);
    }

    try {
      await extraWS.promise;
    } catch (err) {
      (0, _chai.expect)(err.code, err).to.equal(4012);
    }

    extraWS.close();
  });
});