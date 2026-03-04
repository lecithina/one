import {expect} from 'chai';

import {MESSAGE_TYPES} from '../../lib/chum-base.js';
import {ExporterClient} from '../../lib/chum-importer-exporterclient.js';
import {convertObjToMicrodata} from '../../lib/object-to-microdata.js';
import type {OneVersionedObjectTypes} from '../../lib/recipes.js';
import {onVersionedObj} from '../../lib/storage-versioned-objects.js';
import {createCryptoHash} from '../../lib/system/crypto-helpers.js';
import type {SHA256Hash} from '../../lib/util/type-checks.js';
import type {WebsocketPromisifierAPI} from '../../lib/websocket-promisifier.js';
import * as StorageHelpers from './_helpers.js';

describe('ExporterClient.fetchObject', () => {
    beforeEach(async () => {
        await StorageHelpers.init();
    });

    afterEach(async () => {
        await StorageHelpers.remove();
    });

    it('does not dispatch onVersionedObj before version heads exist', async () => {
        const versionedObject: OneVersionedObjectTypes = {
            $type$: 'OneTest$Email',
            messageID: `test-${Date.now()}`
        };

        const microdata = convertObjToMicrodata(versionedObject);
        const hash = await createCryptoHash<OneVersionedObjectTypes>(microdata);

        let eventDispatched = false;

        const disconnect = onVersionedObj.addListener(result => {
            if (result.hash === hash) {
                eventDispatched = true;
            }
        });

        try {
            const ws = createGetObjectOnlyWs(hash, microdata);
            const client = new ExporterClient(ws);

            await client.fetchObject(hash);
        } finally {
            disconnect();
        }

        expect(eventDispatched).to.equal(false);
    });
});

function createGetObjectOnlyWs(
    expectedHash: SHA256Hash,
    microdata: string
): WebsocketPromisifierAPI {
    return {
        connId: 1,
        promise: Promise.resolve(),
        send: async (messageType: number, hash?: SHA256Hash): Promise<string> => {
            expect(messageType).to.equal(MESSAGE_TYPES.GET_OBJECT);
            expect(hash).to.equal(expectedHash);
            return microdata;
        }
    } as unknown as WebsocketPromisifierAPI;
}
