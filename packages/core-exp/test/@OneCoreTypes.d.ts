declare module '@OneCoreTypes' {

    export interface OneUnversionedObjectInterfaces {
        OneTest$KeyValueMap: OneTest$KeyValueMap;
        OneTest$NestedKeyValueMap: OneTest$NestedKeyValueMap;
        OneTest$NestedReferenceTest: OneTest$NestedReferenceTest;
        OneTest$TypeTest: OneTest$TypeTest;
        OneTest$ReferenceTest: OneTest$ReferenceTest;
        OneTest$Matryoschka: OneTest$Matryoschka;
        OneTest$TestUnversioned: OneTest$TestUnversioned;
        OneTest$ClobAttachment: OneTest$ClobAttachment;
        OneTest$BlobAttachment: OneTest$BlobAttachment;
    }

    export interface OneIdObjectInterfaces {
    }

    export interface OneVersionedObjectInterfaces {
        OneTest$Email: OneTest$Email;
        OneTest$ImapAccount: OneTest$ImapAccount;
        OneTest$Mailbox: OneTest$Mailbox;
        OneTest$VersionedReferenceTest: OneTest$VersionedReferenceTest;
        OneTest$IdPropIsReference: OneTest$IdPropIsReference;
        OneTest$TestVersioned: OneTest$TestVersioned;
    }

    export interface OneTest$KeyValueMap {
        type: 'OneTest$KeyValueMap';
        name: string;
        keyJsType?: string;
        valueJsType?: string;
        item: Array<{key: string, value: any[]}>
    }

    export interface OneTest$NestedKeyValueMap {
        type: 'OneTest$NestedKeyValueMap';
    }

    export interface OneTest$NestedReferenceTest {
        type: 'OneTest$NestedReferenceTest';
    }

    export interface OneTest$TypeTest {
        type: 'OneTest$TypeTest';
        string?: string[];
        boolean?: boolean[];
        number?: number[];
        object?: AnyObject;
        Map?: Map<any, any>[];
        Set?: Set<any>[];
    }

    export interface OneTest$Email {
        type: 'OneTest$Email';
        messageID: string;
        subject?: string;
        from?: Array<ReferenceToId>;
        to?: Array<ReferenceToId>;
        date?: number;
        html?: ReferenceToClob;
        text?: ReferenceToBlob;
        rawEmail?: ReferenceToBlob;
        attachment?: Array<ReferenceToBlob>;
    }

    export interface OneTest$ImapAccount extends AnyObject {
        type: 'OneTest$ImapAccount';
    }

    export interface OneTest$Mailbox extends AnyObject {
        type: 'OneTest$Mailbox';
    }

    export interface OneTest$ReferenceTest {
        type: 'OneTest$ReferenceTest';
        versionedRef?: Reference[];
        unversionedRef?: Reference[];
        idRef?: ReferenceToId[];
        clob?: ReferenceToClob[];
        blob?: ReferenceToBlob[];
    }

    export interface OneTest$VersionedReferenceTest {
        type: 'OneTest$VersionedReferenceTest';
        name: string;
        versionedRef?: Array<{type: 'Reference', hash: string}>;
        unversionedRef?: Array<{type: 'Reference', hash: string}>;
        idRef?: Array<{type: 'ReferenceToId', idHash: string}>;
        clob?: string[];
        blob?: string[];
    }

    export interface OneTest$Matryoschka {
        type: 'OneTest$Matryoschka';
        name?: string;
        child?: Array<{type: 'Reference', hash: string} | OneTest$Matryoschka>;
    }

    export interface OneTest$IdPropIsReference {
        type: 'OneTest$IdPropIsReference';
        id1: Array<{type: 'Reference', hash: string} | {type: 'Person', email: string}>;
        id2: Array<{inner: {type: 'Reference', hash: string} | {type: 'Person', email: string}}>;
        data: string[];
    }

    export interface OneTest$TestVersioned {
        type: 'OneTest$TestVersioned';
        id: string[];
        data: string[];
    }

    export interface OneTest$TestUnversioned {
        type: 'OneTest$TestUnversioned';
        data: string[];
    }

    export interface OneTest$ClobAttachment {
        type: 'OneTest$ClobAttachment';
        dataType: string;
        data: {type: 'ReferenceToClob', hash: string};
    }

    export interface OneTest$BlobAttachment {
        type: 'OneTest$BlobAttachment';
        dataType: string;
        data: {type: 'ReferenceToBlob', hash: string};
    }

}
