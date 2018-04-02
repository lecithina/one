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
    'NestedKeyValueMap'
    | 'KeyValueMap'
    | 'KeyValueMapItem'
    | 'ReferenceTest'
    | 'Matryoschka';

declare type AppUnversionedObjectTypes =
    OneTest$KeyValueMapObj
    | OneTest$NestedKeyValueMapObj
    | OneTest$ReferenceTestObj
    | OneTest$MatryoschkaObj;

declare type AppVersionedObjectTypeNames = 'ImapAccount' | 'Mailbox' | 'Email';

declare type AppVersionedObjectTypes =
    OneTest$ImapAccountObj
    | OneTest$MailboxObj
    | OneTest$EmailObj;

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
    type: 'KeyValueMap'
};

type OneTest$NestedReferenceTest = {
    type: 'NestedReferenceTest'
};

type OneTest$NestedKeyValueMapObj = {
    type: 'NestedKeyValueMap'
};

type OneTest$ImapAccountObj = {
    type: 'ImapAccount'
};

type OneTest$MailboxObj = {
    type: 'Mailbox'
};

type OneTest$EmailObj = {
    type: 'Email'
};

type OneTest$ReferenceTestObj = {
    type: 'ReferenceTest'
};

type OneTest$MatryoschkaObj = {
    type: 'Matryoschka'
};
