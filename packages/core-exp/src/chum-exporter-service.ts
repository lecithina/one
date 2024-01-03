/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

// NOTE: ALL PARAMETERS ARE OF TYPE "unknown" - the data comes from the network and needs to be
// checked!

export type RunFindAccessibleObjectsFn = (options: unknown) => Promise<string>;
export type SendRecipeFn = (type: unknown) => Promise<string>;
export type SendBlobFn = (data: unknown, encoding?: unknown) => Promise<SimpleReadStream>;
export type SendObjectFn = (data: unknown) => Promise<string>;
export type AcknowledgeFn = (data: unknown) => void;

import {
    getAccessibleRootHashes,
    getChildren,
    getChildrenForIdObject,
    isAccessibleBy,
    isIdAccessibleBy
} from './accessManager.js';
import {MESSAGE_TYPES} from './chum-base.js';
import {isCrdtTypeName} from './crdt-recipes.js';
import {getCrdtMetaObjectAsMicrodata} from './crdt.js';
import {createError} from './errors.js';
import {createMessageBus} from './message-bus.js';
import {parseHeader} from './microdata-to-object.js';
import type {
    BLOB,
    CLOB,
    OneCrdtObjectTypes,
    OneObjectTypes,
    OneVersionedObjectTypes,
    Person
} from './recipes.js';
import type {SimpleReadStream} from './storage-base-common.js';
import {readUTF8TextFile} from './system/storage-base.js';
import {createFileReadStream} from './system/storage-streams.js';
import type {AnyFunction} from './util/function.js';
import {createRethrowingAsyncErrorWrapper} from './util/function.js';
import {ID_OBJ_MICRODATA_START, MICRODATA_START} from './util/object.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';
import {ensureHash, ensureIdHash} from './util/type-checks.js';
import type {WebsocketPromisifierAPI} from './websocket-promisifier.js';

const MessageBus = createMessageBus('chum-exporter-service-functions');

export class ExporterService {
    private readonly ws: WebsocketPromisifierAPI;
    private readonly remotePersonId: SHA256IdHash<Person>;
    private readonly services: Array<[number, AnyFunction]>;

    onError?: (err: Error) => void;
    onBlobSent?: (hash: SHA256Hash<BLOB>) => void;
    onClobSent?: (hash: SHA256Hash<CLOB>) => void;
    onObjectSent?: (hash: SHA256Hash) => void;
    onIdObjectSent?: (hash: SHA256IdHash) => void;

    onFin?: () => void;

    constructor(ws: WebsocketPromisifierAPI, remotePersonId: SHA256IdHash<Person>) {
        this.ws = ws;
        this.remotePersonId = remotePersonId;
        this.services = [
            [MESSAGE_TYPES.GET_ACCESSIBLE_ROOTS, this.getAccessibleRoots],
            [MESSAGE_TYPES.GET_OBJECT_CHILDREN, this.getObjectChildren],
            [MESSAGE_TYPES.GET_ID_OBJECT_CHILDREN, this.getIdObjectChildren],
            [MESSAGE_TYPES.GET_OBJECT, this.getObject],
            [MESSAGE_TYPES.GET_ID_OBJECT, this.getIdObject],
            [MESSAGE_TYPES.GET_BLOB, this.getBlob],
            [MESSAGE_TYPES.GET_CRDT_META_OBJECT, this.getCrtdMetaObject],
            [MESSAGE_TYPES.FIN, this.handleFin]
        ];
    }

    start(): void {
        const serviceFnErrorWrapper = createRethrowingAsyncErrorWrapper((error: Error) => {
            this.onError && this.onError(error);
        });

        for (const [serviceId, serviceFn] of this.services) {
            this.ws.addService(serviceId, serviceFnErrorWrapper(serviceFn.bind(this)));
        }
    }

    stop(): void {
        this.ws.connId = -1;

        for (const [serviceId] of this.services) {
            this.ws.removeService(serviceId);
        }
    }

    private async getAccessibleRoots(): Promise<string> {
        MessageBus.send('debug', `[${this.ws.connId}] GET_ACCESSIBLE_ROOTS`);

        const result = JSON.stringify(await getAccessibleRootHashes(this.remotePersonId));

        MessageBus.send('debug', `[${this.ws.connId}] GET_ACCESSIBLE_ROOTS DONE: ${result}`);

        return result;
    }

    private async getObjectChildren(data: unknown): Promise<string> {
        MessageBus.send('debug', `[${this.ws.connId}] GET_OBJECT_CHILDREN ${data}`);

        const hash = ensureHash<OneObjectTypes>(data);

        if (!(await isAccessibleBy(this.remotePersonId, hash))) {
            throw createError('TBD-CODE4');
        }

        const result = JSON.stringify(await getChildren(hash));

        MessageBus.send('debug', `[${this.ws.connId}] GET_OBJECT_CHILDREN DONE: ${result}`);

        return result;
    }

    private async getIdObjectChildren(data: unknown): Promise<string> {
        MessageBus.send('debug', `[${this.ws.connId}] GET_ID_OBJECT_CHILDREN ${data}`);

        const idHash = ensureIdHash<OneVersionedObjectTypes>(data);

        if (!(await isIdAccessibleBy(this.remotePersonId, idHash))) {
            throw createError('TBD-CODE5');
        }

        const result = JSON.stringify(await getChildrenForIdObject(idHash));

        MessageBus.send('debug', `[${this.ws.connId}] GET_OBJECT_CHILDREN DONE: ${result}`);

        return result;
    }

    private async getObject(data: unknown): Promise<string> {
        MessageBus.send('debug', `[${this.ws.connId}] GET_OBJECT ${data}`);

        // RECEIVES NETWORK DATA (type enforced below)
        const hash = ensureHash<OneObjectTypes>(data);

        // TODO: check access
        if (!(await isAccessibleBy(this.remotePersonId, hash))) {
            throw createError('CES-SENDO1', {hash});
        }

        const microdata = await readUTF8TextFile(hash);

        if (!microdata.startsWith(MICRODATA_START)) {
            throw createError('CES-SENDO3', {hash});
        }

        this.onObjectSent && this.onObjectSent(hash);

        return microdata;
    }

    private async getIdObject(data: unknown): Promise<string> {
        MessageBus.send('debug', `[${this.ws.connId}] GET_ID_OBJECT ${data}`);

        const idHash = ensureIdHash(data);

        // TODO: check access
        if (!(await isIdAccessibleBy(this.remotePersonId, idHash))) {
            throw createError('CES-SENDIDO1', {idHash});
        }

        const microdata = await readUTF8TextFile(idHash);

        if (!microdata.startsWith(ID_OBJ_MICRODATA_START)) {
            throw createError('CES-SENDIDO3');
        }

        this.onIdObjectSent && this.onIdObjectSent(idHash);

        return microdata;
    }

    private async getBlob(data: unknown, encoding: unknown): Promise<SimpleReadStream> {
        MessageBus.send('debug', `[${this.ws.connId}] GET_BLOB ${data}`);

        // TODO Prevent misuse - no sending of text files as BLOB, no sending of ONE object
        //  microdata (at all)

        // RECEIVES NETWORK DATA
        const hash = ensureHash<BLOB | CLOB>(data);

        // Requests for BLOBs: undefined (normal case)
        // Requests for CLOBs and ONE objects: utf8
        if (encoding !== 'utf8' && encoding !== undefined) {
            throw createError('CES-SENDB1', {encoding});
        }

        if (!(await isAccessibleBy(this.remotePersonId, hash))) {
            throw createError('CES-SENDB2', {hash});
        }

        const stream = createFileReadStream(hash, encoding);

        // This runs in parallel (no "await"): Ignore stream errors, we are only interested in the
        // success event. Stream errors are handled in websocket-request-handler's
        // readStreamHandler, which informs the recipient.
        stream.promise
            .finally(() => {
                encoding === 'utf8'
                    ? this.onClobSent && this.onClobSent(hash as SHA256Hash<CLOB>)
                    : this.onBlobSent && this.onBlobSent(hash as SHA256Hash<BLOB>);
            })
            // stream promise failure is handled elsewhere, but we need to handle
            // rejections of the new Promise created by the finally() method
            .catch((_ignore: any) => undefined);

        return stream;
    }

    private async getCrtdMetaObject(data: unknown): Promise<string> {
        MessageBus.send('debug', `[${this.ws.connId}] GET_CRDT_META_OBJECT ${data}`);

        // RECEIVES NETWORK DATA (type enforced below)
        const hash = ensureHash<OneObjectTypes>(data);

        if (!(await isAccessibleBy(this.remotePersonId, hash))) {
            throw createError('CESCM-SENDO1', {hash});
        }

        // Get the type from the file of the crdt object and check that the object is a crdt object.
        const microdata = await readUTF8TextFile(hash);

        if (!microdata.startsWith(MICRODATA_START)) {
            throw createError('CESCM-SENDO3');
        }

        const type = parseHeader(undefined, {
            html: microdata,
            isIdObj: false,
            position: 0
        });

        if (!isCrdtTypeName(type)) {
            throw createError('CESCM-SENDO4', {hash});
        }

        // Get the metadata end send it over
        const metadata = await getCrdtMetaObjectAsMicrodata(
            hash as SHA256Hash<OneCrdtObjectTypes>,
            type
        );

        this.onObjectSent && this.onObjectSent(metadata.hash);

        return metadata.microdata;
    }

    private handleFin(): void {
        this.onFin && this.onFin();
    }
}
