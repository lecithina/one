import {addRecipeToRuntime, hasRecipe} from '../lib/object-recipes';
import type {
    BLOB,
    CLOB,
    Instance,
    OneUnversionedObjectTypes,
    OneVersionedObjectTypes,
    Person,
    Recipe,
    RecipeRule,
    CRDTMetaData,
    OneCrdtMetaObjectTypeNames
} from '../lib/recipes';
import {ORDERED_BY} from '../lib/recipes';
import {generateCrdtRecipe, isCrdtMetaTypeName} from '../lib/crdt-recipes';
import type {
    AnyObjectCreation,
    UnversionedObjectResult,
    VersionedObjectResult
} from '../lib/storage';
import type {AnyObject} from '../lib/util/object';
import type {SHA256Hash, SHA256IdHash} from '../lib/util/type-checks';

declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        OneTest$KeyValueMap: OneTest$KeyValueMap;
        OneTest$NestedKeyValueMap: OneTest$NestedKeyValueMap;
        OneTest$NestedReferenceTest: OneTest$NestedReferenceTest;
        OneTest$UnversionedReferenceListTest: OneTest$UnversionedReferenceListTest;
        OneTest$UnversionedReferenceTest: OneTest$UnversionedReferenceTest;
        OneTest$TypeTest: OneTest$TypeTest;
        OneTest$ReferenceTest: OneTest$ReferenceTest;
        OneTest$Matryoschka: OneTest$Matryoschka;
        OneTest$TestUnversioned: OneTest$TestUnversioned;
        OneTest$ClobAttachment: OneTest$ClobAttachment;
        OneTest$BlobAttachment: OneTest$BlobAttachment;
        OneTest$ImploderRecipe: OneTest$ImploderRecipe;
        OneTest$Inherit1Recipe: OneTest$Inherit1Recipe;
        OneTest$Inherit2Recipe: OneTest$Inherit2Recipe;
        OneTest$CRDTMeta: OneTest$CRDTMeta;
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
        OneTest$VersionedReferenceListTest: Pick<
            OneTest$VersionedReferenceListTest,
            '$type$' | 'identifier'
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
        OneTest$VersionedReferenceListTest: OneTest$VersionedReferenceListTest;
    }

    export interface PlanResultTypes {
        '@module/CreateCRDTsTestObjects': {
            args: any;
            result: VersionedObjectResult<OneTest$CRDT | OneTest$NESTED_CRDT>;
        };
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

    export interface OneCrdtObjectInterfaces {
        OneTest$CRDT: OneTest$CRDT;
        OneTest$NESTED_CRDT: OneTest$NESTED_CRDT;
    }

    export interface OneCrdtIdObjectInterfaces {
        OneTest$CRDT: Pick<OneTest$CRDT, '$type$' | 'id'>;
        OneTest$NESTED_CRDT: Pick<OneTest$NESTED_CRDT, '$type$' | 'id'>;
    }

    export interface OneCrdtMetaObjectInterfaces {
        OneTest$CRDTMeta: OneTest$CRDTMeta;
        OneTest$NESTED_CRDTMeta: OneTest$NESTED_CRDTMeta;
    }

    export interface OneCrdtToMetaObjectInterfaces {
        OneTest$CRDT: OneTest$CRDTMeta;
        OneTest$NESTED_CRDT: OneTest$NESTED_CRDTMeta;
    }
}

export interface OneTest$CRDT {
    $type$: 'OneTest$CRDT';
    id: string;
    ref: SHA256Hash<OneTest$UnversionedReferenceTest>;
    str: string;
    num: number;
    listStrOne: string[];
    listStrApp: string[];
    listNumOne: number[];
    rule: {
        rstr: string;
        rlistStrOne: string[];
    };
}

export interface OneTest$NESTED_CRDT {
    $type$: 'OneTest$NESTED_CRDT';
    id: string;
    hashListStrOne: SHA256Hash[];
    idHashListStrOne: SHA256IdHash[];
    rule: {
        rstr: string;
        hashrlistStrOne: SHA256Hash[];
    };
}

export interface OneTest$CRDTMeta extends CRDTMetaData<OneTest$CRDT> {
    $type$: 'OneTest$CRDTMeta';
}

export interface OneTest$NESTED_CRDTMeta extends CRDTMetaData<OneTest$NESTED_CRDT> {
    $type$: 'OneTest$NESTED_CRDTMeta';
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

export interface OneTest$UnversionedReferenceListTest {
    $type$: 'OneTest$UnversionedReferenceListTest';
    reference: Array<SHA256Hash<OneTest$UnversionedReferenceListTest>>;
}

export interface OneTest$UnversionedReferenceTest {
    $type$: 'OneTest$UnversionedReferenceTest';
    ref?: SHA256Hash<OneTest$UnversionedReferenceTest>;
    arr: string[];
    str: string;
}

export interface OneTest$VersionedReferenceListTest {
    $type$: 'OneTest$VersionedReferenceListTest';
    identifier: string;
    name: string;
    reference: Array<SHA256IdHash<OneTest$VersionedReferenceListTest>>;
}

export interface OneTest$TypeTest {
    $type$: 'OneTest$TypeTest';
    string?: string[];
    boolean?: boolean[];
    number?: number[];
    integer?: number[];
    object?: AnyObject | string | number | boolean;
    map?: Array<Map<any, any>>;
    set?: Array<Set<any>>;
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

const SharedNamedRuleRef1: RecipeRule = {
    itemprop: 'inheritRuleProp1',
    object: [
        {
            itemprop: 'override1',
            inheritFrom: 'OneTest$Inherit1Recipe.namedRuleProp1'
        }
    ]
};
const SharedNamedRuleRef2: RecipeRule = {
    itemprop: 'inheritRuleProp2',
    object: [
        {
            itemprop: 'override2',
            inheritFrom: 'OneTest$Inherit2Recipe.namedRuleProp2'
        }
    ]
};

export const OneTest$NESTED_CRDTRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$NESTED_CRDT',
    rule: [
        {
            itemprop: 'id',
            type: {type: 'string', string: {}},
            isId: true
        },
        {
            itemprop: 'hashListStrOne',
            type: {
                type: 'bag',
                bag: {
                    item: {
                        type: 'referenceToObj',
                        referenceToObj: new Set(['OneTest$UnversionedReferenceListTest'])
                    }
                }
            }
        },
        {
            itemprop: 'idHashListStrOne',
            type: {
                type: 'bag',
                bag: {
                    item: {
                        type: 'referenceToId',
                        referenceToId: new Set(['OneTest$VersionedReferenceListTest'])
                    }
                }
            }
        },
        {
            itemprop: 'rule',
            object: [
                {
                    itemprop: 'rstr',
                    type: {type: 'string', string: {}}
                },
                {
                    itemprop: 'hashrlistStrOne',
                    type: {
                        type: 'bag',
                        bag: {
                            item: {
                                type: 'referenceToObj',
                                referenceToObj: new Set(['OneTest$UnversionedReferenceListTest'])
                            }
                        }
                    }
                }
            ]
        }
    ]
};

export const OneTest$CRDTRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$CRDT',
    rule: [
        {
            itemprop: 'id',
            type: {type: 'string', string: {}},
            isId: true
        },
        {
            itemprop: 'ref',
            type: {
                type: 'referenceToObj',
                referenceToObj: new Set(['OneTest$UnversionedReferenceTest'])
            }
        },
        {
            itemprop: 'str',
            type: {type: 'string', string: {}}
        },
        {
            itemprop: 'num',
            type: {type: 'number', number: {}}
        },
        {
            itemprop: 'listStrOne',
            type: {
                type: 'bag',
                bag: {
                    item: {
                        type: 'string',
                        string: {}
                    }
                }
            }
        },
        {
            itemprop: 'listStrApp',
            type: {
                type: 'array',
                array: {
                    item: {
                        type: 'string',
                        string: {}
                    }
                }
            }
        },
        {
            itemprop: 'listNumOne',
            type: {type: 'bag', bag: {item: {type: 'number', number: {}}}}
            // @todo Optional fields does not work for CRDTs - see src/crdt/LWWSet.ts
            // optional: true
        },
        {
            itemprop: 'rule',
            object: [
                {
                    itemprop: 'rstr',
                    type: {type: 'string', string: {}}
                },
                {
                    itemprop: 'rlistStrOne',
                    type: {
                        type: 'bag',
                        bag: {
                            item: {
                                type: 'string',
                                string: {}
                            }
                        }
                    }
                }
            ]
        }
    ]
};

export const RECIPES: Recipe[] = [
    {
        $type$: 'Recipe',
        name: 'OneTest$KeyValueMap',
        rule: [
            {
                itemprop: 'name'
            },
            {
                itemprop: 'keyJsType',
                optional: true
            },
            {
                itemprop: 'valueJsType',
                optional: true
            },
            {
                itemprop: 'item',
                type: {
                    type: 'array',
                    array: {
                        item: {
                            type: 'object',
                            object: [
                                {
                                    itemprop: 'key'
                                },
                                {
                                    itemprop: 'value',
                                    type: {
                                        type: 'array',
                                        array: {item: {type: 'string', string: {}}}
                                    }
                                }
                            ]
                        }
                    }
                }
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$NestedReferenceTest',
        rule: [
            // Test having the same itemprop "name" in different nesting levels
            {
                itemprop: 'name'
            },
            {
                itemprop: 'reference',
                type: {
                    type: 'bag',
                    bag: {
                        item: {
                            type: 'referenceToObj',
                            referenceToObj: new Set(['*'])
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'preorderedReferenceItem',
                type: {
                    type: 'array',
                    array: {
                        item: {
                            type: 'object',
                            object: [
                                // Tests having the same itemprop name more than once in a nested object,
                                // which is allowed if it is on different levels of the object
                                {
                                    itemprop: 'name'
                                },
                                {
                                    itemprop: 'nestedReference1',
                                    type: {
                                        type: 'bag',
                                        bag: {
                                            item: {
                                                type: 'referenceToObj',
                                                referenceToObj: new Set(['*'])
                                            }
                                        }
                                    }
                                }
                            ]
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'unorderedReferenceItem',
                type: {
                    type: 'bag',
                    bag: {
                        item: {
                            type: 'object',
                            object: [
                                {
                                    itemprop: 'name'
                                },
                                {
                                    itemprop: 'nestedReference2',
                                    type: {
                                        type: 'bag',
                                        bag: {
                                            item: {
                                                type: 'referenceToObj',
                                                referenceToObj: new Set(['*'])
                                            }
                                        }
                                    }
                                }
                            ]
                        }
                    }
                },
                optional: true
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$UnversionedReferenceTest',
        rule: [
            {
                itemprop: 'ref',
                type: {
                    type: 'referenceToObj',
                    referenceToObj: new Set(['OneTest$UnversionedReferenceTest'])
                }
            },
            {
                itemprop: 'arr',
                type: {
                    type: 'bag',
                    bag: {item: {type: 'string', string: {}}}
                }
            },
            {
                itemprop: 'str',
                type: {type: 'string', string: {}}
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$UnversionedReferenceListTest',
        rule: [
            {
                itemprop: 'reference',
                type: {
                    type: 'bag',
                    bag: {
                        item: {
                            type: 'referenceToObj',
                            referenceToObj: new Set(['OneTest$UnversionedReferenceListTest'])
                        }
                    }
                }
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$VersionedReferenceListTest',
        rule: [
            {
                itemprop: 'identifier',
                type: {type: 'string', string: {}},
                isId: true
            },
            {
                itemprop: 'name',
                type: {type: 'string', string: {}}
            },
            {
                itemprop: 'reference',
                type: {
                    type: 'bag',
                    bag: {
                        item: {
                            type: 'referenceToObj',
                            referenceToObj: new Set(['OneTest$VersionedReferenceListTest'])
                        }
                    }
                }
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$TypeTest',
        rule: [
            {
                itemprop: 'string',
                type: {
                    type: 'array',
                    array: {
                        item: {
                            type: 'string',
                            string: {regexp: /^[\w"'\s]*$/}
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'boolean',
                type: {
                    type: 'array',
                    array: {
                        item: {
                            type: 'boolean'
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'number',
                type: {
                    type: 'array',
                    array: {
                        item: {
                            type: 'number',
                            number: {}
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'integer',
                type: {
                    type: 'array',
                    array: {
                        item: {
                            type: 'integer',
                            integer: {}
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'object',
                type: {type: 'stringifiable'},
                optional: true
                // Setting "list" is not possible or useful - think about it, you've
                // got the array in JSON format as a result anyway...
            },
            {
                itemprop: 'map',
                type: {
                    type: 'array',
                    array: {
                        item: {
                            type: 'map',
                            map: {
                                key: {type: 'string', string: {}},
                                value: {type: 'string', string: {}}
                            }
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'set',
                type: {
                    type: 'array',
                    array: {
                        item: {
                            type: 'set',
                            set: {item: {type: 'stringifiable'}}
                        }
                    }
                },
                optional: true
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$Email',
        rule: [
            {
                itemprop: 'messageID',
                isId: true
            },
            {
                itemprop: 'from',
                // It is indeed possible for an email to have more than one From address.
                type: {
                    type: 'bag',
                    bag: {
                        item: {
                            type: 'referenceToId',
                            referenceToId: new Set(['Person'])
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'to',
                type: {
                    type: 'bag',
                    bag: {
                        item: {
                            type: 'referenceToId',
                            referenceToId: new Set(['Person'])
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'cc',
                type: {
                    type: 'bag',
                    bag: {
                        item: {
                            type: 'referenceToId',
                            referenceToId: new Set(['Person'])
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'date',
                type: {type: 'number', number: {}},
                optional: true
            },
            {
                itemprop: 'subject',
                type: {type: 'string', string: {}},
                optional: true
            },
            {
                itemprop: 'html',
                type: {type: 'referenceToClob'},
                optional: true
            },
            {
                itemprop: 'text',
                type: {type: 'referenceToBlob'},
                optional: true
            },
            {
                itemprop: 'attachment',
                type: {
                    type: 'bag',
                    bag: {
                        item: {
                            type: 'referenceToBlob'
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'rawEmail',
                type: {type: 'referenceToBlob'},
                optional: true
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$ImapAccount',
        rule: [
            {
                itemprop: 'email'
            },
            {
                itemprop: 'host',
                isId: true
            },
            {
                itemprop: 'user',
                isId: true
            },
            {
                itemprop: 'password'
            },
            {
                itemprop: 'port',
                type: {type: 'number', number: {}}
            },
            {
                itemprop: 'tls',
                type: {type: 'boolean'},
                optional: true
            },
            {
                itemprop: 'tlsOptions',
                type: {type: 'stringifiable'},
                optional: true
            },
            {
                itemprop: 'autotls',
                optional: true
            },
            {
                itemprop: 'xoauth',
                optional: true
            },
            {
                itemprop: 'xoauth2',
                optional: true
            },
            {
                itemprop: 'connTimeout',
                type: {type: 'number', number: {}},
                optional: true
            },
            {
                itemprop: 'authTimeout',
                type: {type: 'number', number: {}},
                optional: true
            },
            {
                itemprop: 'keepalive',
                type: {type: 'stringifiable'},
                optional: true
            },
            {
                itemprop: 'delimiter',
                optional: true
            },
            {
                itemprop: 'fetchChunkSize',
                type: {type: 'number', number: {}},
                optional: true
            },
            {
                itemprop: 'fetchChunkDelay',
                type: {type: 'number', number: {}},
                optional: true
            },
            {
                itemprop: 'mailbox',
                type: {
                    type: 'bag',
                    bag: {
                        item: {
                            type: 'referenceToId',
                            referenceToId: new Set(['OneTest$Mailbox'])
                        }
                    }
                },
                optional: true
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$Mailbox',
        rule: [
            {
                itemprop: 'account',
                isId: true
            },
            {
                itemprop: 'name',
                isId: true
            },
            {
                itemprop: 'uidValidity',
                type: {type: 'number', number: {}}
            },
            {
                itemprop: 'uidEmailBlobMap',
                type: {
                    type: 'referenceToObj',
                    referenceToObj: new Set(['OneTest$KeyValueMap'])
                },
                optional: true
            },
            {
                itemprop: 'email',
                type: {
                    type: 'bag',
                    bag: {
                        item: {
                            type: 'referenceToObj',
                            referenceToObj: new Set(['OneTest$Email'])
                        }
                    }
                },
                optional: true
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$ReferenceTest',
        rule: [
            {
                itemprop: 'versionedRef',
                type: {
                    type: 'bag',
                    bag: {
                        item: {
                            type: 'referenceToObj',
                            referenceToObj: new Set(['*'])
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'unversionedRef',
                type: {
                    type: 'bag',
                    bag: {
                        item: {
                            type: 'referenceToObj',
                            referenceToObj: new Set(['*'])
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'idRef',
                type: {
                    type: 'bag',
                    bag: {
                        item: {
                            type: 'referenceToObj',
                            referenceToObj: new Set(['*'])
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'clob',
                type: {
                    type: 'bag',
                    bag: {
                        item: {
                            type: 'referenceToClob'
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'blob',
                type: {
                    type: 'bag',
                    bag: {
                        item: {
                            type: 'referenceToBlob'
                        }
                    }
                },
                optional: true
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$VersionedReferenceTest',
        rule: [
            {
                itemprop: 'name',
                isId: true
            },
            {
                itemprop: 'versionedRef',
                type: {
                    type: 'array',
                    array: {
                        item: {
                            type: 'referenceToObj',
                            referenceToObj: new Set(['*'])
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'unversionedRef',
                type: {
                    type: 'array',
                    array: {
                        item: {
                            type: 'referenceToObj',
                            referenceToObj: new Set(['*'])
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'idRef',
                type: {
                    type: 'array',
                    array: {
                        item: {
                            type: 'referenceToId',
                            referenceToId: new Set(['*'])
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'clob',
                type: {
                    type: 'array',
                    array: {
                        item: {
                            type: 'referenceToClob'
                        }
                    }
                },
                optional: true
            },
            {
                itemprop: 'blob',
                type: {
                    type: 'array',
                    array: {
                        item: {
                            type: 'referenceToBlob'
                        }
                    }
                },
                optional: true
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$Matryoschka',
        rule: [
            {
                itemprop: 'name',
                optional: true
            },
            {
                itemprop: 'child',
                type: {
                    type: 'bag',
                    bag: {
                        item: {
                            type: 'referenceToObj',
                            referenceToObj: new Set(['OneTest$Matryoschka'])
                        }
                    }
                },
                optional: true
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$IdPropIsReference',
        rule: [
            // To be able to test ID properties that are Reference objects - and throw in arrays
            {
                itemprop: 'id1',
                isId: true,
                type: {
                    type: 'bag',
                    bag: {
                        item: {
                            type: 'referenceToObj',
                            referenceToObj: new Set(['Person'])
                        }
                    }
                }
            },
            // To be able to test references hidden in nested objects
            // TODO At this point ID properties cannot be nested objects
            // {
            //     itemprop: 'id2',
            //     isId: true,
            //     rule: [
            //         {
            //             itemprop: 'inner',
            //             referenceToObj: new Set(['Person']),
            //             list: ORDERED_BY.ONE
            //         }
            //     ]
            // },
            {
                itemprop: 'data',
                type: {type: 'bag', bag: {item: {type: 'stringifiable'}}}
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$TestVersioned',
        rule: [
            {
                itemprop: 'id',
                isId: true,
                // To be able to test a versioned type where an ID property is an array
                type: {type: 'bag', bag: {item: {type: 'stringifiable'}}}
            },
            {
                itemprop: 'data',
                type: {type: 'bag', bag: {item: {type: 'stringifiable'}}}
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$TestUnversioned',
        rule: [
            {
                itemprop: 'data',
                type: {type: 'bag', bag: {item: {type: 'stringifiable'}}}
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$ClobAttachment',
        rule: [
            {
                itemprop: 'dataType',
                type: {type: 'string', string: {}}
            },
            {
                itemprop: 'data',
                type: {type: 'referenceToClob'}
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$BlobAttachment',
        rule: [
            {
                itemprop: 'dataType',
                type: {type: 'string', string: {}}
            },
            {
                itemprop: 'data',
                type: {type: 'referenceToBlob'}
            }
        ]
    },
    // This especially tests the microdata-to-id-hash algorithm because there is a property with
    // the same name as an ID property (nested, to make that possible)
    {
        $type$: 'Recipe',
        name: 'OneTest$IdPropNestedNames',
        rule: [
            {
                itemprop: 'propertyName',
                type: {type: 'bag', bag: {item: {type: 'stringifiable'}}},
                isId: true
            },
            {
                itemprop: 'otherName',
                isId: true
            },
            {
                itemprop: 'nested',
                type: {
                    type: 'bag',
                    bag: {
                        item: {
                            type: 'object',
                            object: [
                                {
                                    itemprop: 'nestedItem',
                                    optional: true
                                },
                                {
                                    itemprop: 'propertyName'
                                }
                            ]
                        }
                    }
                }
            },
            {
                itemprop: 'thirdIdProp',
                type: {type: 'bag', bag: {item: {type: 'stringifiable'}}},
                isId: true
            }
        ]
    },

    {
        $type$: 'Recipe',
        name: 'OneTest$ImploderRecipe',
        rule: [
            {
                itemprop: 'prop1',
                type: {type: 'string', string: {}}
            },
            {
                itemprop: 'nestedObject',
                optional: true,
                type: {
                    type: 'array',
                    array: {
                        item: {
                            type: 'object',
                            object: [
                                {
                                    itemprop: 'nestedProp1',
                                    optional: true
                                },
                                {
                                    itemprop: 'nestedReference',
                                    type: {
                                        type: 'referenceToObj',
                                        referenceToObj: new Set(['*'])
                                    },
                                    optional: true
                                }
                            ]
                        }
                    }
                }
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$Inherit1Recipe',
        rule: [
            {
                itemprop: 'namedRuleProp1',
                object: [
                    {
                        itemprop: 'namedRuleItem1'
                    }
                ]
            },
            SharedNamedRuleRef1,
            SharedNamedRuleRef2
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$Inherit2Recipe',
        rule: [
            {
                itemprop: 'namedRuleProp2',
                object: [
                    {
                        itemprop: 'namedRuleItem2'
                    }
                ]
            },
            SharedNamedRuleRef1,
            SharedNamedRuleRef2
        ]
    },
    OneTest$CRDTRecipe,
    OneTest$NESTED_CRDTRecipe
];

export const VERSIONED_OBJECTS: string[] = RECIPES.reduce((arr: string[], recipe: Recipe) => {
    // "isId" must be on the top level and cannot be inherited, so the check is this simple
    if (recipe.rule.some(rule => rule.isId === true)) {
        arr.push(recipe.name);
    }

    return arr;
}, []);

/**
 * @returns {undefined}
 */
export function addTestTypes(): void {
    RECIPES.forEach(recipe => {
        if (!hasRecipe(recipe.name)) {
            addRecipeToRuntime(recipe);
        }
    });

    // // The meta-recipes must be generated after the other recipes have been added to the runtime
    // // because the recursive mechanism from the meta-recipe generation will try to load them.
    // const crdtRecipes: [{recipe: Recipe; metaRecipeName: OneCrdtMetaObjectTypeNames}] = [
    //     {recipe: OneTest$CRDTRecipe, metaRecipeName: 'OneTest$CRDTMeta'}
    // ];
    //
    // for (const crdtRecipe of crdtRecipes) {
    //     if (!isCrdtMetaTypeName(crdtRecipe.metaRecipeName)) {
    //         const recipe = generateCrdtRecipe(OneTest$CRDTRecipe, 'OneTest$CRDTMeta');
    //         console.log(recipe)
    //         if (!hasRecipe(recipe.name)) {
    //             addRecipeToRuntime(recipe);
    //         }
    //     }
    // }
}
