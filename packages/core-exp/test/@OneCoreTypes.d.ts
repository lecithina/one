/* eslint-disable no-undef */
declare module '@OneCoreTypes' {
    export interface PlanResultTypes {
        '@module/CreateObjGraphIteratorTestObjs': {
            args: any;
            result: Array<VersionedObjectResult<OneTest$VersionedReferenceTest>>;
        };
        '@module/ImploderTestFileCreation': {
            args: any;
            result: [
                VersionedObjectResult<Person>,
                VersionedObjectResult<Person>,
                VersionedObjectResult<Person>,
                VersionedObjectResult<OneTest$Email>,
                UnversionedObjectResult<OneTest$ImploderRecipe>
            ];
        };
        '@module/LargeTestFileCreation': {
            args: any;
            result: UnversionedObjectResult<OneTest$NestedReferenceTest>;
        };
        '@module/MicrodataToIdHashTestObjsCreation': {
            args: any;
            result: [
                VersionedObjectResult<Person>,
                VersionedObjectResult<Person>,
                VersionedObjectResult<Person>,
                VersionedObjectResult<OneTest$Email>,
                VersionedObjectResult<Instance>,
                VersionedObjectResult<OneTest$TestVersioned>,
                VersionedObjectResult<OneTest$VersionedReferenceTest>,
                VersionedObjectResult<OneTest$IdPropNestedNames>,
                VersionedObjectResult<OneTest$IdPropNestedNames>,
                UnversionedObjectResult<OneTest$TestUnversioned>
            ];
        };
        '@module/StorageBaseTestCreateTestObjects': {
            args: any;
            result: [
                UnversionedObjectResult<OneTest$KeyValueMap>,
                VersionedObjectResult<OneTest$Email>,
                UnversionedObjectResult<OneTest$ReferenceTest>
            ];
        };
        '@module/StorageBaseTestCreateUnversionedSingleTest': {
            args: any;
            result: Array<UnversionedObjectResult<OneTest$TestUnversioned>>;
        };
        '@module/StorageReverseMapReferenceTestPlan': {
            args: any;
            result: [
                UnversionedObjectResult<OneTest$KeyValueMap>,
                VersionedObjectResult<Person>,
                UnversionedObjectResult<OneTest$ReferenceTest>
            ];
        };
        '@module/ExploderTestFileCreation': {
            args: any;
            result: [
                VersionedObjectResult<Person>,
                VersionedObjectResult<Person>,
                VersionedObjectResult<Person>,
                VersionedObjectResult<OneTest$Email>
            ];
        };
        '@module/ChumSyncAliceTest': {
            args: any;
            result: void;
        };
        '@module/StorageBaseTestCreateRandomPerson': {
            args: any;
            result: VersionedObjectResult<OneTest$Email>;
        };
        '@module/WebsocketPromisifierTestFileCreation': {
            args: any;
            result: UnversionedObjectResult<OneTest$ReferenceTest>;
        };
        '@module/ExploderExplodeObj': {
            args: any;
            result: AnyObjectCreation;
        };
    }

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
        OneTest$ImploderRecipe: OneTest$ImploderRecipe;
        OneTest$Inherit1Recipe: OneTest$Inherit1Recipe;
        OneTest$Inherit2Recipe: OneTest$Inherit2Recipe;
    }

    export interface OneIdObjectInterfaces {
        OneTest$Email: Pick<OneTest$Email, '$type$' | 'messageID'>;
        OneTest$ImapAccount: Pick<OneTest$ImapAccount, '$type$' | 'host' | 'user'>;
        OneTest$Mailbox: Pick<OneTest$Mailbox, '$type$' | 'account' | 'name'>;
        OneTest$VersionedReferenceTest: Pick<OneTest$VersionedReferenceTest, '$type$' | 'name'>;
        OneTest$IdPropIsReference: Pick<OneTest$IdPropIsReference, '$type$' | 'id1'>;
        OneTest$TestVersioned: Pick<OneTest$TestVersioned, '$type$' | 'id'>;
        OneTest$IdPropNestedNames: Pick<
            OneTest$IdPropNestedNames,
            '$type$' | 'propertyName' | 'thirdIdProp'
        >;
    }

    export interface OneVersionedObjectInterfaces {
        OneTest$Email: OneTest$Email;
        OneTest$ImapAccount: OneTest$ImapAccount;
        OneTest$Mailbox: OneTest$Mailbox;
        OneTest$VersionedReferenceTest: OneTest$VersionedReferenceTest;
        OneTest$IdPropIsReference: OneTest$IdPropIsReference;
        OneTest$TestVersioned: OneTest$TestVersioned;
        OneTest$IdPropNestedNames: OneTest$IdPropNestedNames;
    }

    export interface OneTest$KeyValueMap {
        $type$: 'OneTest$KeyValueMap';
        name: string;
        keyJsType?: string;
        valueJsType?: string;
        item: Array<{key: string; value: any[]}>;
    }

    export interface OneTest$NestedKeyValueMap {
        $type$: 'OneTest$NestedKeyValueMap';
    }

    export interface OneTest$NestedReferenceTest {
        $type$: 'OneTest$NestedReferenceTest';
        name: string;
        reference?: SHA256Hash[];
        preorderedReferenceItem?: Array<{
            name: string;
            nestedReference1: SHA256Hash[];
        }>;
        unorderedReferenceItem?: Array<{
            name: string;
            nestedReference2: SHA256Hash[];
        }>;
    }

    export interface OneTest$TypeTest {
        $type$: 'OneTest$TypeTest';
        string?: string[];
        boolean?: boolean[];
        number?: number[];
        object?: AnyObject;
        Map?: Array<Map<any, any>>;
        Set?: Array<Set<any>>;
    }

    export interface OneTest$Email {
        $type$: 'OneTest$Email';
        messageID: string;
        subject?: string;
        from?: Array<SHA256IdHash<Person>>;
        to?: Array<SHA256IdHash<Person>>;
        cc?: Array<SHA256IdHash<Person>>;
        date?: number;
        html?: SHA256Hash<CLOB>;
        text?: SHA256Hash<BLOB>;
        rawEmail?: SHA256Hash<BLOB>;
        attachment?: Array<SHA256Hash<BLOB>>;
    }

    export interface OneTest$ImapAccount extends AnyObject {
        $type$: 'OneTest$ImapAccount';
        host: string;
        user: string;
        email?: string;
    }

    export interface OneTest$Mailbox extends AnyObject {
        $type$: 'OneTest$Mailbox';
        account: string;
        name: string;
    }

    export interface OneTest$ReferenceTest {
        $type$: 'OneTest$ReferenceTest';
        versionedRef?: Array<SHA256Hash<OneVersionedObjectTypes>>;
        unversionedRef?: Array<SHA256Hash<OneUnversionedObjectTypes>>;
        idRef?: SHA256IdHash[];
        clob?: Array<SHA256Hash<CLOB>>;
        blob?: Array<SHA256Hash<BLOB>>;
    }

    export interface OneTest$VersionedReferenceTest {
        $type$: 'OneTest$VersionedReferenceTest';
        name: string;
        versionedRef?: Array<SHA256Hash<OneVersionedObjectTypes>>;
        unversionedRef?: Array<SHA256Hash<OneUnversionedObjectTypes>>;
        idRef?: SHA256IdHash[];
        clob?: string[];
        blob?: string[];
    }

    export interface OneTest$Matryoschka {
        $type$: 'OneTest$Matryoschka';
        name?: string;
        child?: Array<SHA256Hash<OneTest$Matryoschka> | OneTest$Matryoschka>;
    }

    export interface OneTest$IdPropIsReference {
        $type$: 'OneTest$IdPropIsReference';
        id1: Array<SHA256IdHash<any> | {$type$: 'Person'; email: string}>;
        /*
        id2: Array<{inner: SHA256Hash | {$type$: 'Person', email: string}}>;
         */
        data: string[];
    }

    export interface OneTest$TestVersioned {
        $type$: 'OneTest$TestVersioned';
        id: string[];
        data: string[];
    }

    export interface OneTest$TestUnversioned {
        $type$: 'OneTest$TestUnversioned';
        data: string[];
        // This type is also used to create "Recipe" objects on the fly, where the contents does
        // not matter
        [key: string]: any;
    }

    export interface OneTest$ClobAttachment {
        $type$: 'OneTest$ClobAttachment';
        dataType: string;
        data: SHA256Hash<CLOB>;
    }

    export interface OneTest$BlobAttachment {
        $type$: 'OneTest$BlobAttachment';
        dataType: string;
        data: SHA256Hash<BLOB>;
    }

    export interface OneTest$IdPropNestedNames {
        $type$: 'OneTest$IdPropNestedNames';
        propertyName: string[];
        otherName: string;
        nested: Array<{
            nestedItem?: string;
            propertyName: string;
        }>;
        thirdIdProp: string[];
    }

    export interface OneTest$ImploderRecipe {
        $type$: 'OneTest$ImploderRecipe';
        prop1: string;
        nestedObject?: Array<{
            nestedProp1?: string;
            nestedReference?: SHA256Hash<any>;
        }>;
    }

    export interface OneTest$Inherit1Recipe {
        $type$: 'OneTest$Inherit1Recipe';
        namedRuleProp1: {
            namedRuleItem1: string;
        };
        inheritRuleProp1: {
            override1: {
                namedRuleItem1: string;
            };
        };
        inheritRuleProp2: {
            override2: {
                namedRuleItem2: string;
            };
        };
    }

    export interface OneTest$Inherit2Recipe {
        $type$: 'OneTest$Inherit2Recipe';
        namedRuleProp2: {
            namedRuleItem2: string;
        };
        inheritRuleProp1: {
            override1: {
                namedRuleItem1: string;
            };
        };
        inheritRuleProp2: {
            override2: {
                namedRuleItem2: string;
            };
        };
    }
}
