// =========================================================================================
// Add your own ONE object types
// =========================================================================================

// These are the types we define and use for the ONE test suite

declare type AppUnversionedObjectTypeNames = 'ReferenceTest' | 'Matryoschka';
declare type AppUnversionedObjectTypes = ReferenceTestObj | MatryoschkaObj;
declare type AppVersionedObjectTypeNames = 'ImapAccount' | 'Mailbox' | 'Email';
declare type AppVersionedObjectTypes = ImapAccountObj | MailboxObj | EmailObj;

type ImapAccountObj = {
    type: 'ImapAccount'
};

type MailboxObj = {
    type: 'Mailbox'
};

type EmailObj = {
    type: 'Email'
};

type ReferenceTestObj = {
    type: 'ReferenceTest'
};

type MatryoschkaObj = {
    type: 'Matryoschka'
};

