// @flow
'use strict';

/*::
import type {WebsocketPromisifierAPI} from '../lib/websocket-promisifier.js.flow';
 */

const chai = require('chai');
const expect = chai.expect;

// The communication server must be available on ws://localhost:8000

const WSPromisifier = require('../lib/websocket-promisifier.js');
const PromiseHelpers = require('../lib/promise-helpers.js');

// Unique ID for the comm.server group in case the comm.server is used by more than one instance
const UUID = Math.random().toString(36).substring(2) + (new Date()).getTime().toString(36);

// Produce text and binary files for the websocket-stream tests
const FILES = {
    utf8: `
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
 
`.repeat(1000),
    binary: new ArrayBuffer(1024 * 1024)  // 1 MB
};

const uint8Array = new Uint8Array(FILES.binary);

for (let i = 0; i < uint8Array.byteLength; i++) {
    uint8Array[i] = Math.floor(Math.random() * 255) + 1;
}

const MESSAGE_TYPES = {
    LIST_ACCESSIBLE_OBJECTS: 1,
    GET_OBJECT: 2,
    DO_MATH: 3
};

const listAccessibleObjects = function ()/*: Promise<string[]>*/ {
    return PromiseHelpers
    .wait(1)
    .then(() => Object.keys(FILES));
};

const getObject = function (id/*: string*/)/*: Promise<string | ArrayBuffer>*/ {
    return PromiseHelpers
    .wait(1)
    .then(() => FILES[id]);
};

const doMath = function (n/*: number */)/*: number*/ {
    return n * n;
};

describe('WebSocket promisifier tests', () => {
    // CLIENT #1

    let WS1/*: WebsocketPromisifierAPI */;

    it('should have created a WS object for clients 1 and 2', async () => {
        [WS1, WS2] = await Promise.all(
            [
                WSPromisifier.connectAndRegisterServices(
                    'ws://localhost:8000/',
                    'tests-' + UUID,
                    new Map([
                        [MESSAGE_TYPES.LIST_ACCESSIBLE_OBJECTS, listAccessibleObjects],
                        [MESSAGE_TYPES.GET_OBJECT, getObject],
                        [MESSAGE_TYPES.DO_MATH, doMath]
                    ])
                ),
                WSPromisifier.connectAndRegisterServices(
                    'ws://localhost:8000/',
                    'tests-' + UUID,
                    new Map([
                        [MESSAGE_TYPES.LIST_ACCESSIBLE_OBJECTS, listAccessibleObjects],
                        [MESSAGE_TYPES.GET_OBJECT, getObject],
                        [MESSAGE_TYPES.DO_MATH, doMath]
                    ])
                )
            ]
        );

        expect(typeof WS2).to.equal('object');
        expect(typeof WS1).to.equal('object');
    });


    // CLIENT #2

    let WS2/*: WebsocketPromisifierAPI */;

    it('should have created a WS object for client 2', async () => {
    });

});
