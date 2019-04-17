// =========================================================================================
// Add your own ONE object types
// =========================================================================================

declare opaque type SHA256Hash: string;

// You MUST declare all four types. If you don't have any types to put into one of them use the
// special Flow type "empty" (without quotes).

// The four union types MUST be declared in a library file - they must be global for Flow, since
// the ONE code (obviously) cannot have any "import type" statements pointing to the code of the
// application using ONE as a library.
// However, everything else, for example the definitions of the ONE object types for the unions,
// can be imported from anywhere else in your project or elsewhere.

// You can import ONE types to use in your ONE object definitions, for example the SHA-256 type
// (just an alias to "string" but helps show the meaning of variables or properties).
// Here is an example statement when an app includes the ONE library in node_modules/One:
// import type {JsTypeStrings, ReferenceObjUnion, SHA256Hash} from One/lib/object-recipes';

declare type AppUnversionedObjectTypeNames =
    'OneTest$KeyValueMap'
    | 'OneTest$NestedKeyValueMap'
    | 'OneTest$NestedReferenceTest'
    | 'OneTest$TypeTest'
    | 'OneTest$ReferenceTest'
    | 'OneTest$Matryoschka'
    | 'OneTest$TestUnversioned'
    | 'OneTest$ClobAttachment'
    | 'OneTest$BlobAttachment';

declare type AppUnversionedObjectTypes =
    OneTest$KeyValueMapObj
    | OneTest$NestedKeyValueMapObj
    | OneTest$NestedReferenceTestObj
    | OneTest$TypeTestObj
    | OneTest$ReferenceTestObj
    | OneTest$MatryoschkaObj
    | OneTest$TestUnversionedObj
    | OneTest$ClobAttachmentObj
    | OneTest$BlobAttachmentObj;

declare type AppVersionedObjectTypeNames =
    'OneTest$ImapAccount'
    | 'OneTest$Mailbox'
    | 'OneTest$Email'
    | 'OneTest$IdPropIsReference'
    | 'OneTest$VersionedReferenceTest'
    | 'OneTest$TestVersioned';

declare type AppVersionedObjectTypes =
    OneTest$ImapAccountObj
    | OneTest$MailboxObj
    | OneTest$EmailObj
    | OneTest$IdPropIsReference
    | OneTest$VersionedReferenceTestObj
    | OneTest$TestVersionedObj;

// Here you have the option to specify the ID objects of the versioned objects, which is the
// same as the versioned object (obviously) - except that you can leave out all non-ID
// properties. If they are all declared "optional" there is no real difference (even if you end
// up sending too many properties to ONE, it ignors non-ID properties when dealing with ID
// objects). However, if you choose to declare your mandatory but non-ID properties as mandatory
// instead of as optional you either superfluously have to include those mandatory (but non-ID!)
// properties each time you want to use an ID object (e.g. Storage.getObjectByIdObject(idObj)),
// or you create an extra type for the ID object which you include right here.
declare type AppVersionedIdObjectTypes = AppVersionedObjectTypes;

// These are the types we define and use for the ONE test suite. They don't have properties
// because the test files don't have type annotations, but the "type" property is used by Flow
// to recognize the individual object types in various union types.

type OneTest$KeyValueMapObj = {
    type: 'OneTest$KeyValueMap'
};

type OneTest$NestedKeyValueMapObj = {
    type: 'OneTest$NestedKeyValueMap'
};

type OneTest$NestedReferenceTestObj = {
    type: 'OneTest$NestedReferenceTest'
};

type OneTest$TypeTestObj = {
    type: 'OneTest$TypeTest'
};

type OneTest$EmailObj = {
    type: 'OneTest$Email',
    messageID: string,
    subject?: string,
    from?: Array<{type: 'ReferenceToId', idHash: string}>,
    to?: Array<{type: 'ReferenceToId', idHash: string}>,
    date?: number,
    html?: {type: 'ReferenceToClob', hash: string},
    text?: {type: 'ReferenceToBlob', hash: string},
    rawEmail?: {type: 'ReferenceToBlob', hash: string},
    attachment?: Array<{type:'ReferenceToBlob', hash: string}>
};

type OneTest$ImapAccountObj = {
    type: 'OneTest$ImapAccount'
};

type OneTest$MailboxObj = {
    type: 'OneTest$Mailbox'
};

type OneTest$ReferenceTestObj = {
    type: 'OneTest$ReferenceTest'
};

type OneTest$VersionedReferenceTestObj = {
    type: 'OneTest$VersionedReferenceTest',
    name: string,
    versionedRef?: Array<{type: 'Reference', hash: string}>,
    unversionedRef?: Array<{type: 'Reference', hash: string}>,
    idRef?: Array<{type: 'ReferenceToId', idHash: string}>,
    clob?: Array<string>,
    blob?: Array<string>
};

type OneTest$MatryoschkaObj = {|
    type: 'OneTest$Matryoschka',
    name?: string,
    child?: Array<{type: 'Reference', hash: string} | OneTest$MatryoschkaObj>
|};

type OneTest$IdPropIsReference = {|
    type: 'OneTest$IdPropIsReference',
    id1: Array<{type: 'Reference', hash: string} | {type: 'Person', email: string}>,
    id2: Array<{inner: {type: 'Reference', hash: string} | {type: 'Person', email: string}}>,
    data: Array<string>
|};

type OneTest$TestVersionedObj = {|
    type: 'OneTest$TestVersioned',
    id: Array<string>,
    data: Array<string>
|};

type OneTest$TestUnversionedObj = {|
    type: 'OneTest$TestUnversioned',
    data: Array<string>
|};

type OneTest$ClobAttachmentObj = {|
    type: 'OneTest$ClobAttachment',
    dataType: string,
    data: {type: 'ReferenceToClob', hash: string}
|};

type OneTest$BlobAttachmentObj = {|
    type: 'OneTest$BlobAttachment',
    dataType: string,
    data: {type: 'ReferenceToBlob', hash: string}
|};
