/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * This module defines the core ONE object types. It has the type definitions as well as the
 * recipes.
 *
 * **The module deliberately does not import any other module.** This ensures that there are no
 * cyclic imports (type imports don't count, they don't exist at runtime).
 * @module
 */

/**
 * A meta-type defined in `one.core/[src|lib]/@OneObjectInterfaces.d.ts` in module namespace
 * `"@OneObjectInterfaces"` that can be extended through TypeScript's
 * {@link https://www.typescriptlang.org/docs/handbook/declaration-merging.html|*declaration merging*} feature to include ONE object definitions defined through recipes of the application.
 *
 * In order to add your own project's unversioned ONE object types create similar .d.ts
 * file, declare a module namespace `@OneObjectInterfaces` and export an interface declaration for
 * `OneUnversionedObjectInterfaces` just as in the one.core file. If you tell `tsc`
 * (TypeScript server) via your `tsconfig.json` to include both one.core's and your own
 * definition files it will merge the declarations into one.
 *
 * To extend this structure have a look at file `one.core/@OneObjectInterfaces.d.ts` and do what
 * was
 * one there to add ONE object types defined for the one.core tests for your own application
 * types.
 *
 * This interface contains the names (as keys) and TypeScript interface types (as values) of
 * all unversioned objects.
 *
 * **Important:** The string keys for each entry must be exactly the ONE object type name as
 * used in the "`name`" property of the recipe for that type.
 * @global
 * @typedef {object} OneUnversionedObjectInterfaces
 * @property {ONE-object-interface-type} type-name - Use the same string literal as used for
 * the "type" property in your ONE object(s) as key and the TypeScript interface definition
 * name as the value
 */
declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces extends OneCrdtMetaObjectInterfaces {
        Keys: Keys;
        Plan: Plan;
    }
}

/**
 * A meta-type defined in `one.core/@OneObjectInterfaces.d.ts` in module namespace
 * `"@OneObjectInterfaces"` that can be extended through TypeScript's
 * {@link https://www.typescriptlang.org/docs/handbook/declaration-merging.html|*declaration merging*} feature to include ONE object definitions defined through recipes of the application.
 *
 * In order to add your own project's ID ONE object types create similar .d.ts file,
 * declare a module namespace `@OneObjectInterfaces` and export an interface declaration for
 * `OneIdObjectInterfaces` just as in the one.core file. If you tell `tsc` (TypeScript
 * server) via your `tsconfig.json` to include both one.core's and your own definition files
 * it will merge the declarations into one.
 *
 * This interface contains the names (as keys) and TypeScript interface types (as values) of
 * all ID objects. Unless you need to refer to the ID object types by name it probably is
 * best to use TypeScript's built-in `Pick<T, K>` helper to pick the ID object properties
 * from the full versioned object types. Usually only the latter will have named interfaces.
 * If necessary, in .ts code files you can always refer to ID object interfaces using
 * `OneIdObjectInterfaces[TypeId]`, where `TypeId` is the appropriate string key. For key
 * names one.core follows the rule to take the name of the versioned object type and append
 * "Id", for example.
 *
 * **Note** that ID object interfaces are special and must be used explicitly, they are not
 * part in any of the unions or merged definitions of ONE object types.
 * Except for in rare places ID object types are not to be permitted even when the
 * respective versioned object types are, because the ID object types may miss properties
 * that are not ID properties but still non-optional. ID objects are only used to calculate
 * ID hashes and never written, nor should they be used for processing.
 *
 * That is why the name (key) you choose for the ID object type may be arbitrary, it is not
 * used as type name. Only the values are used, i.e. the ID object declarations.
 *
 * This key/value interface still is necessary, the declarations cannot just be written
 * directly to `OneIdObjectTypes`: Declaration merging of ID object types declared for the
 * application requires this key/value structure.
 * @global
 * @typedef {object} OneIdObjectInterfaces
 * @property {ONE-object-interface-type} type-name - Use the same string literal as used for
 * the "$type$" property in your ONE object(s) as key and the TypeScript interface definition
 * name as the value
 */
declare module '@OneObjectInterfaces' {
    // eslint-disable-next-line no-undef -- OneCrdtIdObjectInterfaces *is* defined
    export interface OneIdObjectInterfaces extends OneCrdtIdObjectInterfaces {
        Access: Pick<Access, '$type$' | 'object'>;
        AccessMutable: Pick<Access, '$type$' | 'object'>;
        Chum: Pick<Chum, '$type$' | 'name' | 'instance' | 'person'>;
        Group: Pick<Group, '$type$' | 'name'>;
        IdAccess: Pick<IdAccess, '$type$' | 'id'>;
        Instance: Pick<Instance, '$type$' | 'name' | 'owner'>;
        Module: Pick<Module, '$type$' | 'name'>;
        Person: PersonId;
        Recipe: Pick<Recipe, '$type$' | 'name'>;
        MetaObjectList: Pick<MetaObjectList, 'object' | '$type$'>;
    }
}

/**
 * A meta-type defined in `one.core/@OneObjectInterfaces.d.ts` in module namespace
 * `"@OneObjectInterfaces"` that can be extended through TypeScript's
 * {@link https://www.typescriptlang.org/docs/handbook/declaration-merging.html|*declaration merging*} feature to include ONE object definitions defined through recipes of the application.
 *
 * In order to add your own project's versioned ONE object types create similar .d.ts
 * file, declare a module namespace `@OneObjectInterfaces` and export an interface declaration for
 * `OneVersionedObjectInterfaces` just as in the one.core file. If you tell `tsc`
 * (TypeScript server) via your `tsconfig.json` to include both one.core's and your own
 * definition files it will merge the declarations into one.
 *
 * This interface contains the names (as keys) and TypeScript interface types (as values) of
 * all versioned objects.
 *
 * **Important:** The string keys for each entry must be exactly the ONE object type name as
 * used in the "`name`" property of the recipe for that type.
 * @global
 * @typedef {object} OneVersionedObjectInterfaces
 * @property {ONE-object-interface-type} type-name - Use the same string literal as used for
 * the "$type$" property in your ONE object(s) as key and the TypeScript interface definition
 * name as the value
 */
declare module '@OneObjectInterfaces' {
    export interface OneVersionedObjectInterfaces extends OneCrdtObjectInterfaces {
        Access: Access;
        AccessMutable: Access;
        Chum: Chum;
        Group: Group;
        IdAccess: IdAccess;
        Instance: Instance;
        Module: Module;
        Person: Person;
        Recipe: Recipe;
        MetaObjectList: MetaObjectList;
    }
}

/**
 * Defined in one.core's `@OneObjectInterfaces.d.ts` file, this is the result of merging the
 * declarations of {@link OneUnversionedObjectInterfaces}, {@link OneVersionedObjectInterfaces}.
 *
 * This is a key/value map object where the keys are *all* valid ONE object type names, and the
 * values are the interface type (i.e. ONE object) definitions.
 *
 * ID object interface definitions are not included in this map because except for in rare
 * places ID object types are not to be permitted even when the respective versioned object
 * types are, because the ID object types may miss properties that are not ID properties but
 * still non-optional. ID objects are only used to calculate ID hashes and never written,
 * nor should they be used for processing.
 * @global
 * @typedef {object} OneObjectInterfaces
 */
export type OneObjectInterfaces = OneUnversionedObjectInterfaces & OneVersionedObjectInterfaces;

/**
 * This union is obtained by extracting all keys from {@link OneUnversionedObjectInterfaces}.
 * @global
 * @typedef {"Keys" | "Plan" | AllYourUnversionedTypeNames} OneUnversionedObjectTypeNames
 */
export type OneUnversionedObjectTypeNames = keyof OneUnversionedObjectInterfaces;

/**
 * This union is obtained by extracting all values from {@link OneUnversionedObjectInterfaces}.
 * @global
 * @typedef {Keys | Plan | AllYourUnversionedTypes} OneUnversionedObjectTypes
 */
export type OneUnversionedObjectTypes =
    OneUnversionedObjectInterfaces[keyof OneUnversionedObjectInterfaces];

/**
 * This union is obtained by extracting all keys from {@link OneVersionedObjectInterfaces}.
 * @global
 * @typedef {
 *     "Access" | "AccessMutable" | "Chum" | "Group" | "Instance" | "Module" | "Person" |
 *     "Recipe" |
 *     AllYourVersionedTypeNames
 * } OneVersionedObjectTypeNames
 */
export type OneVersionedObjectTypeNames = keyof OneVersionedObjectInterfaces;

/**
 * This union is obtained by extracting all values from {@link OneVersionedObjectInterfaces}.
 * @global
 * @typedef {
 *     Access | Chum | Group | IdAccess | Instance | Module | Person | Recipe |
 *     AllYourVersionedTypes
 * } OneVersionedObjectTypes
 */
export type OneVersionedObjectTypes =
    OneVersionedObjectInterfaces[keyof OneVersionedObjectInterfaces];

/**
 * This union is obtained by extracting all values from {@link OneIdObjectInterfaces}.
 * @global
 * @typedef {
 *   AccessId | ChumId | GroupId | InstanceId | ModuleId | PersonId | RecipeId |
 *   AllYourIdObjectTypes
 * } OneIdObjectTypes
 */
export type OneIdObjectTypes = OneIdObjectInterfaces[keyof OneIdObjectInterfaces];

/**
 * The union of all "`name`" property values of all {@link Recipe}s used by one.core and the
 * application. The type is created as union of {@link OneUnversionedObjectTypeNames} and
 * {@link OneVersionedObjectTypeNames}.
 * @global
 * @typedef {OneUnversionedObjectTypeNames|OneVersionedObjectTypeNames} OneObjectTypeNames
 */
export type OneObjectTypeNames = OneUnversionedObjectTypeNames | OneVersionedObjectTypeNames;

/**
 * Static strings: One of {@link OneObjectTypeNames} or "`BINARY`" for binary (BLOB) files that
 * are not ONE objects (which are UTF-8 too). The storage function `getFileType` uses this type,
 * while Chums use {@OneObjectTypeNamesAndBinaryAndUTF8} because they don't check the filesystem
 * but get their type information from object recipes, which have a different marker for BLOBS
 * and (UTF8) CLOBs.
 * @global
 * @typedef {(OneObjectTypeNames|'BINARY')} OneObjectTypeNamesAndBinary
 */
export type OneObjectTypeNamesAndBinary = OneObjectTypeNames | 'BLOB';

/**
 * The union of all interfaces of ONE object types used by one.core and the application. The
 * type is created as union of {@link OneUnversionedObjectTypes} and
 * {@link OneVersionedObjectTypes}.
 * @global
 * @typedef {OneUnversionedObjectTypes | OneVersionedObjectTypes} OneObjectTypes
 */
export type OneObjectTypes = OneUnversionedObjectTypes | OneVersionedObjectTypes;

/**
 * The ID object of a Person with only "email" as the sole ID property of {@link Person}
 * objects.
 * @typedef {object} PersonId
 * @property {'Person'} $type$
 * @property {string} email
 */
export type PersonId = Pick<Person, '$type$' | 'email'>;

/**
 * ONE microdata object properties can store one of these types:
 *
 * - string  (default)
 * - boolean
 * - number
 * - integer
 * - regexp (A regular Expression object)
 * - object (includes arrays)
 *
 * Conversion from and to the types is performed upon writing and reading ONE microdata objects:
 *
 * When reading microdata and creating a Javascript object representation of the ONE object
 * the strings will be converted to these types if the respective rule for the item has type
 * information. By default, everything remains a string.
 *
 * @global
 * @typedef {("string"|"boolean"|"number"|"integer"|'regexp'|"object"|"Map"|"Set")} ValueTypeStrings
 */
export type ValueTypeStrings = 'string' | 'boolean' | 'number' | 'integer' | 'regexp' | 'object';

/**
 * This is a *virtual type* representing BLOB files. It is used as a generic parameter type
 * for {@link SHA256Hash} and {@link SHA256IdHash}.
 * @global
 * @typedef {object} BLOB
 */
export interface BLOB {
    _: 'BLOB';
}

/**
 * This is a *virtual type* representing CLOB (UTF-8 text) files. It is used as a generic
 * parameter type for {@link SHA256Hash} and {@link SHA256IdHash}.
 * @global
 * @typedef {object} CLOB
 */
export interface CLOB {
    _: 'CLOB';
}

/**
 * The union of all "`name`" property values of all {@link Recipe}s used by one.core and the
 * application plus 'BLOB' for binary objects and 'CLOB' for UTF-8 objects.
 * @global
 * @typedef {OneObjectTypeNames|BLOB|CLOB} HashTypes
 */
export type HashTypes = OneObjectTypes | BLOB | CLOB;

/**
 * There are two Access objects that are identical in structure and purpose except for in name:
 * 'Access' points to immutable graphs, 'AccessMutable' points to mutable graphs that contain at
 * least one ID object link.
 *
 * Since ID object links point to *all* versions of an object instead of a concrete one it is
 * possible to add new versions even after the access was granted.
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     $type$: 'Access',
 *     object: hash,
 *     grant: [grantHash1, grantHash2]
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemscope itemtype="//refin.io/Access">
 *   <a itemprop="object" href="${hash}">${hash}</a>
 *   <a itemprop="grant" href="${grantHash}">${grantHash}</a>
 *   <a itemprop="grant" href="${grantHash}">${grantHash}</a>
 * </span>
 * ```
 * @global
 * @typedef {object} Access
 * @property {('Access'|'AccessMutable')} type Fixed string 'Access' or 'AccessMutable'
 * depending on if the directed graph of ONE objects it points to contains any ID object links.
 * @property {SHA256Hash} object A versioned or unversioned object link to a concrete
 * versioned or unversioned object that the access rights are being set for.
 * @property {SHA256IdHash[]} [person] An array of ID references to Person objects.
 * @property {SHA256IdHash[]} [group] An array of ID references to Group objects. *Only
 * the latest version* of a group is granted access!
 */
export interface Access {
    $type$: 'Access' | 'AccessMutable';
    object: SHA256Hash;
    person: Array<SHA256IdHash<Person>>;
    group: Array<SHA256IdHash<Group>>;
}

/**
 * Same as {@link Access|Access object} but instead of a reference to a concrete object it
 * has a reference to an ID object of a versioned object and grants access to all current *and
 * future* versions of the object.
 * @global
 * @typedef {object} IdAccess
 * @property {'IdAccess'} $type$ Fixed string 'IdAccess' (which is mutable, since the ID
 *     reference also points to any future versions of the object) depending on if the directed
 *     graph of ONE objects it points to contains any ID object links.
 * @property {SHA256IdHash} id A reference to all versions of an ID object that the access
 * rights are being set for.
 * @property {SHA256IdHash[]} [person] An array of ID references to Person objects.
 * @property {SHA256IdHash[]} [group] An array of ID references to Group objects. *Only
 * the latest version* of a group is granted access!
 */
export interface IdAccess {
    $type$: 'IdAccess';
    id: SHA256IdHash;
    person: Array<SHA256IdHash<Person>>;
    group: Array<SHA256IdHash<Group>>;
}

/**
 * This type is included in {@link Chum} objects as well as used internally.
 * The numbers are without network overhead. The number of sent requests always includes the
 * connect request, so after communication finished both parties will have sent one more request
 * than they themselves received, since the connect request is to the communication server!
 * @global
 * @typedef {object} WebsocketStatistics
 * @property {number} sent Total number of application bytes sent thus far
 * @property {number} received Total number of application bytes received thus far
 * @property {number} requestsSentTotal Total number of requests made thus far
 * @property {number} requestsReceivedTotal Total number of requests received thus far
 * @property {number} requestsReceivedInvalid Total number of requests received that had to be
 * ignored because they were either unparsable (invalid JSON) or otherwise unusable
 */
export interface WebsocketStatistics {
    sent: number;
    received: number;
    requestsSentTotal: number;
    requestsReceivedTotal: number;
    requestsReceivedInvalid: number;
}

/**
 * A Chum object defines a filter for exchanging data with other instances.
 * Initially it only filters by persons.
 *
 * ### Example
 *
 * ```html
 * <span itemscope itemtype="//refin.io/Chum">
 *   <span itemprop="name">ThisChumsName</span>
 *   <span itemprop="instance">${name1}</span>
 *   <span itemprop="instance">${name2}</span>
 *   <span itemprop="person">${hash1}</span>
 *   <span itemprop="person">${hash2}</span>
 *   <span itemprop="highestRemoteTimestamp">${timestamp1}</span>
 *   ...
 * </span>
 * ```
 * @global
 * @typedef {object} Chum
 * @property {'Chum'} $type$ - Fixed string 'Chum'
 * @property {string} name
 * @property {string[]} instance - A pair of instance names
 * @property {SHA256IdHash[]} person - A pair of Person ID hashes. The first one is the one the
 * local instance (owner of the Chum object) used for authentication to the remote instance,
 * the second one is the one the remote instance used to do the same for the local instance.
 * @property {number} highestRemoteTimestamp - A numeric timestamp specifying a date-time on
 * the remote system. We can be sure to have all objects accessible to us created or made
 * accessible to us before that time. NOTE: If older objects are made accessible to us it
 * will be through an object created at a later time. Since this cutoff date-time specifies
 * the root node of an accessible directed graph, which by necessity (hash links!) has to be
 * created after all others, we get older objects linked from such a root node in any case.
 * This timestamp is only used to filter root nodes.
 * @property {SHA256Hash[]} AtoBObjects - Record of all transfers from A to B
 * @property {Array<SHA256Hash>} AtoBOther - Record of all transfers from A to B
 * @property {SHA256Hash[]} BtoAObjects - Record of all transfers from B to A
 * @property {Array<SHA256Hash>} BtoAOther - Record of all transfers from B to A
 * @property {Error[]} errors - Record of exceptions encountered while running
 * @property {Set<SHA256Hash>} [unacknowledged] - List of hashes of files sent for which we did
 * not receive an acknowledgement that it was successfully stored by the importer.
 * **NOTE:** These hashes don't cause any reverse map entries to be created - this field is
 * somewhat optional and "FYI". The main fields are the other transfers-recording fields.
 * @property {WebsocketStatistics} [statistics] - Data about the exchange such as bytes
 * sent/received
 */
export interface Chum {
    $type$: 'Chum';
    name: string;
    instance: [string, string];
    person: [SHA256IdHash<Person>, undefined | SHA256IdHash<Person>];
    highestRemoteTimestamp: number;
    AtoBObjects: SHA256Hash[];
    BtoAObjects: SHA256Hash[];
    AtoBOther: Array<SHA256Hash<BLOB | CLOB>>;
    BtoAOther: Array<SHA256Hash<BLOB | CLOB>>;
    errors: Error[];
    unacknowledged?: Set<SHA256Hash<HashTypes>>;
    statistics?: WebsocketStatistics;
}

/**
 * {@link Access|Access} objects link to `Group` objects to grant access rights.
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     $type$: 'Group',
 *     name: name,
 *     person: [Person1-idHash, Person2-idHash]
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemprop="item" itemscope itemtype="//refin.io/Group">
 *   <span itemprop="name">${name}</span>
 *   <span itemprop="person">${Person1-ID-hash}</span>
 *   <span itemprop="person">${Person2-ID-hash}</span>
 * </span>
 * ```
 * @global
 * @typedef {object} Group
 * @property {'Group'} $type$ - Fixed string 'Group'
 * @property {string} name
 * @property {SHA256IdHash[]} person
 *
 */
export interface Group {
    $type$: 'Group';
    name: string;
    person: Array<SHA256IdHash<Person>>;
}

/**
 * An Instance object describes one instance of the app. Multiple instances can co-exist on
 * one, and even in the same disk space. Both instances would share the same directory and
 * much of their respective data.
 *
 * The encryption key pair is generated by TweetNaCl.js and is stored in two Base 64 encoded
 * strings:
 *  - Base 64 character set: {@link https://tools.ietf.org/html/rfc4648#section-4}
 *  - Base 64 length: {@link https://stackoverflow.com/q/13378815/544779}
 *  - TweetNaCl length is n=32 bytes
 *  - Base 64 encoded length: Math.ceil(4 * n/3) => 43, plus trailing "=" padding character
 *  for a total length of 44 characters.
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     $type$: 'Instance',
 *     name: 'InstanceName',
 *     owner: personIdHash,
 *     publicKey: blobHash,
 *     secretKey: blobHash,
 *     module: [moduleHash]
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemscope itemtype="//refin.io/Instance">
 *   <span itemscope="name">InstanceName</span>
 *   <span itemprop="owner">${personIdHash}</span>
 *   <span itemprop="publicKey">${publicKey}</span>
 *   <a itemprop="module" href="${moduleHash}">${module1-hash}</a>
 * </span>
 * ```
 * @global
 * @typedef {object} Instance
 * @property {'Instance'} $type$
 * @property {string} name - The name of the instance chosen by the user
 * @property {SHA256IdHash} owner - A reference to a Person ID object
 * @property {SHA256Hash[]} recipe - A list of ONE object recipes
 * @property {SHA256Hash[]} module - A list of code modules
 * @property {Map<OneObjectTypeNames,null|Set<string>>} enabledReverseMapTypes - A Map
 * object with ONE object type names as keys and an array of "itemprop" properties from the
 * recipe for that particular ONE object type for which  reverse maps should be written. For
 * all other types and/or properties not mentioned in this Map reverse map entries are not
 * created.
 */
export interface Instance {
    $type$: 'Instance';
    name: string;
    owner: SHA256IdHash<Person>;
    recipe: Array<SHA256Hash<Recipe>>;
    module: Array<SHA256Hash<Module>>;
    enabledReverseMapTypes: Map<OneObjectTypeNames, null | Set<string>>;
}

/**
 * This object stores the *public* encryption and sign keys for a given {@link Instance} or
 * {@link Person} ID. The secret keys are stored in a special non-shared private storage area.
 * @global
 * @typedef {object} Keys
 * @property {'Keys'} $type$
 * @property {SHA256IdHash} owner
 * @property {string} publicKey
 * @property {string} publicSignKey
 */
export interface Keys {
    $type$: 'Keys';
    owner: SHA256IdHash<Instance | Person>;
    publicKey: string;
    publicSignKey?: string;
}

/**
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     $type$: 'Module',
 *     name: '@module/imap-mailbox-handler',
 *     version: '1.0',
 *     requires: [
 *         '@module/imap-promisifier.js',
 *         '@one/message-bus.js',
 *         '@one/storage.js'
 *     ],
 *     code: clobHash
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemscope itemtype="//refin.io/Module">
 *   <span itemprop="name">@module/imap-mailbox-handler</span>
 *   <span itemprop="version">1.0</span>
 *   <span itemprop="requires">@module/imap-promisifier.js</span>
 *   <span itemprop="requires">lib/message-bus.js</span>
 *   <span itemprop="requires">lib/storage.js</span>
 *   <span itemprop="code">${CLOB-hash}</span>
 * </span>
 * ```
 * @global
 * @typedef {object} Module
 * @property {'Module'} $type$
 * @property {string} name The name that will be used by other modules to request this module
 * @property {string[]} [provides]
 * @property {string[]} [requires] The modules called from this module, extracted from
 * require() or import calls from its code
 * @property {string} [version] An optional version string
 * @property {SHA256Hash} [code] Link to a UTF-8 CLOB with the Javascript code for this module
 */
export interface Module {
    $type$: 'Module';
    name: string;
    provides?: string[];
    requires?: string[];
    version?: string;
    code?: SHA256Hash<CLOB>;
}

/**
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     $type$: 'Person',
 *     email: 'members@gmx.net',
 *     name: 'Foo Test'
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemscope itemtype="//refin.io/Person">
 *   <span itemprop="email">members@gmx.net</span>
 * </span>
 * ```
 * @global
 * @typedef {object} Person
 * @property {'Person'} $type$
 * @property {string} email - A person-identifying unique email address
 * @property {string} [name]
 */
export interface Person {
    $type$: 'Person';
    email: string;
    name?: string;
}

/**
 * This is part of {@link Plan|Plan} objects. The objects are created individually and
 * only later added to a {@link Plan|Plan} object, which is why there is this separate
 * type instead of adding this object to the {@link Plan|Plan} type.
 * @global
 * @typedef {object} BlobCreationResult
 * @property {SHA256Hash} reference - Hash-link to the BLOB file
 * @property {FileCreationStatus} status - The file is new, or it already existed
 */
export interface BlobCreationResult {
    reference: SHA256Hash<BLOB>;
    status: FileCreationStatus;
}

/**
 * This is part of {@link Plan|Plan} objects. The objects are created individually and
 * only later added to a {@link Plan|Plan} object, which is why there is this separate
 * type instead of adding this object to the {@link Plan|Plan} type.
 * @global
 * @typedef {object} ClobCreationResult
 * @property {SHA256Hash} reference - Link to the BLOB file
 * @property {FileCreationStatus} status - The file is new, or it already existed
 */
export interface ClobCreationResult {
    reference: SHA256Hash<CLOB>;
    status: FileCreationStatus;
}

/**
 * Plan is an *unversioned* object.
 *
 * When a Plan starts it is written into temporary storage. When the Plan is finished the now
 * complete Plan object is written into regular object storage, using the hash of the initial
 * Plan object. This way Plan objects can be found only knowing the initial starting conditions
 * of a Plan, without having to know the outcome and results.
 *
 * ### Example
 *
 * Javascript representation of a temporary initial Plan object written to temporary storage
 * before a Plan is started:
 *
 * ```javascript
 * const obj = {
 *     $type$: 'Plan',
 *     parameters: ['214bc57....585644c949233e'],
 *     moduleName: '@module/email-blob-parser',
 *     moduleHash: hash,
 *     namedDependency: ['@one/system/storage-streams.js', 'mailparser'],
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemscope itemtype="//refin.io/Plan">
 *   <span itemprop="parameters">["214bc57....585644c949233e"]</span>
 *   <span itemprop="moduleName">@module/email-blob-parser</span>
 *   <a itemprop="moduleHash" href="${hash}">${hash}</a>
 *   <span itemprop="namedDependency">lib/system/storage-streams.js</span>
 *   <span itemprop="namedDependency">mailparser</span>
 * </span>
 * ```
 *
 * If there is a Plan in temporary storage the Plan either is still being executed, or it did
 * not finish. If there is a Plan object in regular object storage it contains links to the
 * objects previously created by the Plan.
 *
 * ### Example
 *
 * Example for a final Plan object in regular object storage, written after a Plan was
 * completed:
 *
 * ```html
 * <span itemscope itemtype="//refin.io/Plan">
 *   <span itemprop="parameters">["214bc57....585644c949233e"]</span>
 *   <span itemprop="moduleName">@module/email-blob-parser</span>
 *   <a itemprop="moduleHash" href="${hash}">${hash}</a>
 *   <span itemprop="namedDependency">lib/system/storage-streams.js</span>
 *   <span itemprop="namedDependency">mailparser</span>
 *   <span itemprop="startTime">1498556726286</span>
 *   <span itemprop="endTime">1498556726932</span>
 *   <span itemprop="objectVersioned">
 *     <a itemprop="object" data-type="id" href="${hash}">${hash}</a>
 *     <span itemprop="objType">Person</span>
 *     <span itemprop="status">exists</span>
 *     <span itemprop="timestamp">1521709477991</span>
 *   </span>
 *   <span itemprop="objectVersioned">
 *     <a itemprop="object" data-type="id" href="${hash}">${hash}</a>
 *     <span itemprop="objType">Person</span>
 *     <span itemprop="status">exists</span>
 *     <span itemprop="timestamp">1521709478112</span>
 *   </span>
 *   <span itemprop="objectVersioned">
 *     <a itemprop="object" data-type="obj" href="${hash}">${hash}</a>
 *     <span itemprop="objType">OneTest$Email</span>
 *     <span itemprop="status">new</span>
 *     <span itemprop="timestamp">1521709477991</span>
 *   </span>
 *   <span itemprop="clob">
 *     <span itemprop="hash">${hash}</span>
 *     <span itemprop="status">new</span>
 *   </span>
 *   <span itemprop="clob">
 *     <span itemprop="hash">${hash}</span>
 *     <span itemprop="status">new</span>
 *   </span>
 *   <span itemprop="returns">${hash}</span>
 * </span>
 * ```
 * @global
 * @typedef {object} Plan
 * @property {'Plan'} $type$
 * @property {string} parameters The (deterministic) JSON-stringified parameters the Plan was
 * called with
 * @property {string} [impureParam] Functions run as *impure Plans* use external state that is
 *     only available after the function has been started, because it is obtained from an
 *     external source. Pure Plans on the other hand are idempotent and always create the exact
 *     same result
 * (i.e. objects) when called with the exact same parameters. Since we cannot represent the at
 * Plan object creation still unknown external state we add this *dummy property*, which
 * is a timestamp combined with a random number as string. The random part serves two purposes:
 * For one, the timestamp only has millisecond resolution, and it is plausible that there could
 * be calls to the same Plan within the same millisecond. Second, timestamps may not be
 * completely accurate all the time. If time is adjusted it is possible to end up with the same
 * timestamp again. Inclusion of this property into the Plan object leads to the creation of
 * a different Plan object and subsequent execution of the Plan module's code for the exact
 *     same
 * Plan module and parameters. Pure Plans, where this parameter remains undefined, instead
 * return an already existing result if the same Plan is called again.
 * @property {string} moduleName The name of the module the Plan was called to execute
 * @property {SHA256Hash} [moduleHash] Points to the Module object representing the code. This
 * is only set if the requested module is a versioned ONE module loaded from ONE storage.
 * @property {SHA256Hash[]} moduleDependency Module dependencies loaded from
 * {@link Module|Module} objects in ONE storage found by recursing into the modules loaded by
 * the Plan module
 * @property {string[]} namedDependency Module dependencies not loaded from ONE storage,
 * such as node.js or `npm` modules. We only have their name but no hash.
 * @property {number} startTime - Timestamp in milliseconds taken when the Plan was started,
 * just before writing the Plan object
 *
 * @property {number} [endTime] - Timestamp in milliseconds taken when the Plan was finished,
 * just before writing the final Plan object (*Only present finished Plans*)
 * @property {SHA256Hash[]} [child] - Array of hashes pointing to Plan objects of sub-Plans of
 * this Plan. (*Only present finished Plans*)
 *
 * @property {object} [object] - Array of objects pointing to all objects created by this Plan.
 * (*Only present finished Plans*)
 * @property {SHA256Hash} object.reference - Instead of the actual object as in
 * {@link VersionedObjectResult} here we have a versioned object reference with the hash
 * and the ID hash.
 * @property {OneObjectTypeNames} object.type - Since we don't have the actual object as in
 * {@link VersionedObjectResult} object where the type is available on the `type` property the
 * ONE object type name of the created object is stored in this property.
 * @property {FileCreationStatus} object.status - The object is completely new (no previous
 * version either), a new version was created, or the exact same version already existed.
 * @property {SHA256IdHash} [object.idHash] - The ID hash if it is a versioned object.
 * @property {number} [object.timestamp] - Timestamp of the version map entry, if this is data
 * for a versioned object
 *
 * @property {BlobCreationResult[]} [blob] - Array of hashes pointing to all BLOB files
 * created by this Plan. **Note:** The order may be randomly determined by the asynchronous
 * object creation. (*Only present finished Plans*)
 * @property {ClobCreationResult[]} [clob] - Array of hashes pointing to all CLOB (UTF-8)
 * text files created by this Plan. **Note:** The order may be randomly determined by the
 * asynchronous object creation. (*Only present finished Plans*)
 * @property {Error[]} [errors] (*Only present finished Plans*)
 * @property {SHA256Hash} [returns] - Array of hashes of those objects actually returned by the
 *     Plan module's object creation function. (*Only present finished Plans*)
 * **Note:** If this array is ordered or random because of the asynchronous nature of object
 * creation (if nothing else is, at least the writes are) depends on the module's code. WE
 * ASSUME IT IS ORDERED (i.e. we will keep the order we get from the module).
 */
export interface Plan {
    $type$: 'Plan';
    // The top-placed parameters are available before the Plan is started and are used to
    // calculate the hash of the Plan object
    parameters: string;
    impureParam?: string;
    moduleName: string;
    moduleHash?: SHA256Hash<Module>;
    moduleDependency?: Array<SHA256Hash<Module>>;
    namedDependency?: string[];
    // This property is not used to compute the Plan hash
    startTime?: number;
    // From here on all properties are only present in finished Plans
    endTime?: number;
    child?: Array<SHA256Hash<Plan>>;
    object?: ObjectCreationResult[];
    blob?: BlobCreationResult[];
    clob?: ClobCreationResult[];
    errors?: undefined | Error[];
    returns?: SHA256Hash[];
}

/**
 * This is part of {@link Plan|Plan} objects. The objects are created individually and
 * only later added to a {@link Plan|Plan} object, which is why there is this separate
 * type instead of adding this object to the {@link Plan|Plan} type.
 * @private
 * @typedef {object} ObjectCreationResult
 * @property {SHA256Hash} reference - Instead of the actual object as in
 * {@link VersionedObjectResult} here we have a versioned object reference with the hash
 * and the ID hash
 * @property {OneObjectTypeNames} type - Since we don't have the actual object as in
 * {@link VersionedObjectResult} where the type is available on the `type` property the ONE
 * object type name of the created object is stored in this property
 * @property {FileCreationStatus} status - The object is completely new (no previous
 * version either), a new version was created, or the exact same version already existed
 * @property {SHA256IdHash} [idHash] - The ID hash if it is a versioned object
 * @property {number} [timestamp] - Timestamp of the version map entry, if this is data for a
 * versioned object
 */
export interface ObjectCreationResult<T extends OneObjectTypes = OneObjectTypes> {
    reference: SHA256Hash<T>;
    type: OneObjectTypeNames;
    status: FileCreationStatus;
    idHash?: void | SHA256IdHash;
    timestamp?: void | number;
}

/**
 * The array of rules determines the properties of the ONE object and their order (in the
 * written microdata representation).
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     $type$: 'Recipe',
 *     name: ONE-object-type-name,
 *     version: 1,
 *     rule: [
 *         {
 *             itemprop: property1-name
 *             isId: true
 *             valueType: 'number'
 *         },
 *         {
 *             itemprop: property2-name,
 *             regexp: /^[\w]*+$/
 *         },
 *         {
 *             itemprop: property3-name
 *             valueType: 'Map'
 *         },
 *         {
 *             itemprop: property4-name
 *             referenceToObj: new Set(['*'])
 *         }
 *     ]
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemscope itemtype="//refin.io/Recipe">
 *   <span itemprop="name">${ONE-object-type-name}</span>
 *   <span itemprop="rule">
 *     <span itemprop="itemprop">${property1-name}</span>
 *     <span itemprop="isId">true</span>
 *     <span itemprop="valueType">number</span>
 *   </span>
 *   <span itemprop="rule">
 *     <span itemprop="itemprop">${property2-name}</span>
 *   </span>
 *   <span itemprop="rule">
 *     <span itemprop="itemprop">${property3-name}</span>
 *     <span itemprop="valueType">Map</span>
 *   </span>
 *   <span itemprop="rule">
 *     <span itemprop="itemprop">${property4-name}</span>
 *     <span itemprop="referenceToObj">['*']</span>
 *   </span>
 * </span>
 * ```
 * @global
 * @typedef {object} Recipe
 * @property {'Recipe'} $type$
 * easily load a specific version of this versioned Recipe object.
 * @property {string} name The type-string constant identifying this ONE object type
 * @property {RecipeRule[]} rule Array of rules
 */
export interface Recipe {
    $type$: 'Recipe';
    name: OneObjectTypeNames;
    rule: RecipeRule[];
}

/**
 * The recipe-rule property "inheritFrom" can be either a string (common inheritance) or an
 * object (inheritance with additional options). This is the type of the object in the latter case.
 * @global
 * @typedef {object} RuleInheritanceWithOptions
 * @property {string} rule - The rule to inherit from as "." separated path Recipe.itemprop
 * @property {string[]} exclude - List of *itemprop* to exclude when inheriting from the rule
 */
export interface RuleInheritanceWithOptions {
    rule: string;
    exclude: string[];
}

/**
 * This object is part of {@link Recipe} but has an extra type because the rule objects  appear
 * on their own in parts of the code, where those rules are given to functions to process parts
 * of ONE objects.
 *
 * NOTE: If this type is updated don't forget to also update function `ensureRecipeRule()` in
 * <PROJECT_HOME>/src/util/recipe-checks.js
 * @global
 * @typedef {object} RecipeRule
 * @property {string} itemprop - Create a microdata span tag with attribute "itemprop".
 * Equivalent to the "key" in a Javascript object literal. The equivalent of the "value"
 * is, again similar to a JS object, either another object (recursion: see "referenceToObj"
 * below) or an actual value (string).
 * @property {boolean} [isId=false] - Whether this is an ID field for this type. If not present
 * "false" is assumed.
 * @property {ValueType} [type] - The Javascript type of this property: After
 * reading microdata everything is a "string". Setting this to {@link ValueType}
 * lets the Microdata => (JS) Object converter know that it has to convert the strings to these
 * types. The default is "string", because everything already is a string anyway when stored as
 * HTML microdata.
 * @property {RecipeRule[]} [object] - An array of {@link RecipeRule} rules for a nested data
 * property. It works just like including a full ONE object on a `referenceToObj` enabled
 * property but without using an actual ONE object, only the data.
 * @property {(string|RuleInheritanceWithOptions)} [inheritFrom] - Inherit properties from the
 * given rule. The current rule inherits all properties of the linked rule and can override them
 * or add to them with its own properties. In the simple case it is a string of the for
 * Recipe[.itemprop].itemprop pointing to an itemprop in any known recipe. Recipe resolution
 * happens at runtime, when "inheritFrom" is encountered for the first time in a recipe rule.
 * The second case with options requires an object of the form {@link RuleInheritanceWithOptions}.
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     itemprop: propertyValue,
 *     isId: true,
 *     list: 'array',
 *     valueType: {number: {max: 1000}}
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * // Part of a "Recipe" object: Array of RecipeRule in property "rule"
 * ...
 *   <span itemprop="rule">
 *     <span itemprop="itemprop">${propertyValue}</span>
 *     <span itemprop="isId">true</span>
 *     <span itemprop="valueType">"{\"number\":{\"max\":1000}}"</span>
 *   </span>
 * ...
 * ```
 */
export interface RecipeRule {
    itemprop: string;
    optional?: boolean;
    isId?: boolean;
    type?: ValueType;
    inheritFrom?: string | RuleInheritanceWithOptions;
    object?: RecipeRule[];
}

/**
 * This object is part of {@link ValueType} and describes the value type of a String.
 * @property {{regexp?: RegExp}} [string]
 */
interface StringValue {
    type: 'StringValue';
    string: {regexp?: RegExp};
}

/**
 * This object is part of {@link ValueType} and describes the value type of an Integer.
 * @property {{max?: number, min?: number}} [integer]
 */
interface IntegerValue {
    type: 'IntegerValue';
    integer: {max?: number; min?: number};
}

/**
 * This object is part of {@link ValueType} and describes the value type of a Number.
 * @property {{max?: number, min?: number}} [number]
 */
interface NumberValue {
    type: 'NumberValue';
    number: {max?: number; min?: number};
}

/**
 * This object is part of {@link ValueType} and describes the value type of a Boolean.
 * @property {true} [boolean]
 */
interface BooleanValue {
    type: 'BooleanValue';
    boolean: true;
}

/**
 * This object is part of {@link ValueType} and describes the value type of a {@link SHA256Hash} of
 * an object.
 * @property {Set<OneObjectTypeNames | '*'>} [referenceToObj] - Includes another recipe as a
 * sub-item. Create microdata span tag for complex data with attributes `itemscope` and
 * `itemtype="//refin.io/{THIS TYPE}"`. The actual values are placed in inner span tags
 * with an itemprop attributeSHA256IdHash. This is a list of acceptable types to include. The
 * itemprop` either is a hash link, or in imploded microdata those objects themselves are
 * included. If the list includes the type string '*' the meaning is "any type".
 */
interface ReferenceToObjValue {
    type: 'ReferenceToObjValue';
    referenceToObj: Set<OneObjectTypeNames | '*'>;
}

/**
 * This object is part of {@link ValueType} and describes the value type of a {@link
 * SHA256IdHash} of an object.
 * @property {Set<OneVersionedObjectTypeNames | '*'>} [referenceToId] - Same as `referenceToObj`
 * but the hash link points to an ID hash.
 */
interface ReferenceToIdValue {
    type: 'ReferenceToIdValue';
    referenceToId: Set<OneVersionedObjectTypeNames | '*'>;
}

/**
 * This object is part of {@link ValueType} and describes the value type of a {@link SHA256Hash} of
 * a {@link CLOB}.
 * @property {true} [referenceToClob] - Same as `referenceToObj` but the hash link
 *     points to a CLOB (UTF-8) hash. It also is just a boolean value.
 */
interface ReferenceToClobValue {
    type: 'ReferenceToClobValue';
    referenceToClob: true;
}

/**
 * This object is part of {@link ValueType} and describes the value type of a {@link SHA256Hash} of
 * a {@link BLOB}.
 * @property {true} [referenceToBlob] - Same as `referenceToObj` but the hash link
 *     points to a BLOB hash. It also is just a boolean value.
 */
interface ReferenceToBlobValue {
    type: 'ReferenceToBlobValue';
    referenceToBlob: true;
}

/**
 * This object is part of {@link ValueType} and describes the value type of a Map Object.
 * @property {{key: PrimiteValueTypes | ReferenceValueTypes, value: ValueType}} [map]
 */
interface MapValue {
    type: 'MapValue';
    map: {key: PrimiteValueTypes | ReferenceValueTypes; value: ValueType};
}

/**
 * This object is part of {@link ValueType} and describes the value type of a Bag Object.
 * A "bag" is a data-structure that implements a multiset, which is a set
 * that allows multiple (duplicates). This is ordered by ONE.
 *
 * @todo app doesn't care about the order = ORDERED_BY.ONE
 *
 * @property {{item: ValueType}} [bag]
 */
interface BagValue {
    type: 'BagValue';
    bag: {item: ValueType};
}

/**
 * This object is part of {@link ValueType} and describes the value type of an Array Object.
 * @property {{item: ValueType}} [map]
 *
 * @todo app cares about the order = ORDERED_BY.APP
 */
interface ArrayValue {
    type: 'ArrayValue';
    array: {item: ValueType};
}

/**
 * This object is part of {@link ValueType} and describes the value type of a Set Object.
 * @property {{item: ValueType}} [set]
 */
interface SetValue {
    type: 'SetValue';
    set: {item: ValueType};
}

/**
 * This object is part of {@link ValueType} and describes the value type of an ONE Object.
 * @property {{item: ValueType}} [set]
 */
interface ObjectValue {
    type: 'ObjectValue';
    object: RecipeRule[];
}

interface StringifiableValue {
    type: 'StringifiableValue';
}

type PrimiteValueTypes =
    | StringValue
    | IntegerValue
    | NumberValue
    | BooleanValue
    | StringifiableValue;

type ReferenceValueTypes =
    | ReferenceToObjValue
    | ReferenceToIdValue
    | ReferenceToClobValue
    | ReferenceToBlobValue;

type ValueType =
    | StringValue
    | IntegerValue
    | NumberValue
    | BooleanValue
    | StringifiableValue
    | ReferenceToObjValue
    | ReferenceToIdValue
    | ReferenceToClobValue
    | ReferenceToBlobValue
    | MapValue
    | BagValue
    | ArrayValue
    | SetValue
    | ObjectValue;

/**
 * This type stores a collection of metadata objects for a specific object (version).
 *
 * Example:
 * If you have an object with hash AB34... and you want to get metaobject (e.g. creation
 * time or crdt metadata objects) you can get the corresponding metaobject list that holds
 * all metadata objects pointing to object AB34...
 *
 * ```
 * const metaObjectList = await getObjectByIdObj({
 *     $type$: 'MetaObjectList',
 *     object: 'AB34...'
 * });
 *
 * // the metaobjects are available via
 * const objs = metaObjectList.obj.metaobjects;
 * ```
 *
 * We should add convenience functions to get metaobjects of a specific type for a specific
 * object.
 */
export interface MetaObjectList {
    $type$: 'MetaObjectList';
    object: SHA256Hash<OneObjectTypes>;
    metaobject: Array<SHA256Hash<OneUnversionedObjectTypes>>;
}

// ######## CRDT Types ########

/**
 * Interface that lists all crdt capable versioned one objects.
 *
 * This interface is very similar to OneVersionedObjectInterfaces. The only difference is,
 * that this interface collects the one types that use CRDTs for synchronization. All types
 * that appear here are automatically inheritied by OneVersionedObjectInterfaces.
 */
declare module '@OneObjectInterfaces' {
    export interface OneCrdtObjectInterfaces {
        CrdtDummy: CrdtDummy;
    }
}

/**
 * The id types for the OneCrdtObjectInterfaces.
 */
declare module '@OneObjectInterfaces' {
    export interface OneCrdtIdObjectInterfaces {
        CrdtDummy: Pick<CrdtDummy, 'id' | '$type$'>;
    }
}

/**
 * The types of all crdt capable versioned objects.
 */
export type OneCrdtObjectTypes = OneCrdtObjectInterfaces[keyof OneCrdtObjectInterfaces];

/**
 * The type names of all crdt capable versioned objects.
 */
export type OneCrdtObjectTypeNames = keyof OneCrdtObjectInterfaces;

/**
 * This type only exists, so that the OneCrdtObjectInterfaces is initially not empty.
 *
 * The empty interface poses sometimes a problem. If you have a useful crdt capable object
 * in one.core, you can remove this. We don't register the recipe of this object, so that
 * nobody attempts to use it.
 */
export interface CrdtDummy {
    $type$: 'CrdtDummy';
    id: string;
}

/**
 * See CrdtDummy type for explanation why this type exists.
 */
export interface CrdtDummyMeta extends CRDTMetaData<CrdtDummy> {
    $type$: 'CrdtDummyMeta';
}

// ######## CRDT Metadata Types ########

/**
 * The typescript interface for crdt metadata objects.
 */
export interface CRDTMetaData<T extends OneCrdtObjectTypes> {
    $type$: OneCrdtToMetaObjectInterfaces[T['$type$']]['$type$'];
    data: SHA256Hash<T>; // Pointer to the data
    crdt: Record<string, any>; // The crdt metadata.
    source?: 'local' | 'remote'; // A source string that let's us distinguish between remote and
    // local merges. It is mostly for debugging prposes.
}

/**
 * This interface defines the metadata types for the crdt types.
 *
 * These types are the types that store the crdt metadata for the object that are specified
 * in OneCrdtObjectInterfaces. So there is a 1:1 relationship between them.
 */
declare module '@OneObjectInterfaces' {
    export interface OneCrdtMetaObjectInterfaces {
        CrdtDummyMeta: CrdtDummyMeta;
    }
}

/**
 * This interface maps the crdt types to its metadata type.
 */
declare module '@OneObjectInterfaces' {
    export interface OneCrdtToMetaObjectInterfaces {
        CrdtDummy: CrdtDummyMeta;
    }
}

/**
 * The types of all crdt metadata objects.
 */
export type OneCrdtMetaObjectTypes = OneCrdtMetaObjectInterfaces[keyof OneCrdtMetaObjectInterfaces];

/**
 * The type names of all crdt metadata objects.
 */
export type OneCrdtMetaObjectTypeNames = keyof OneCrdtMetaObjectInterfaces;

import type {
    OneIdObjectInterfaces,
    OneUnversionedObjectInterfaces,
    OneVersionedObjectInterfaces,
    OneCrdtToMetaObjectInterfaces,
    OneCrdtObjectInterfaces,
    OneCrdtMetaObjectInterfaces
} from '@OneObjectInterfaces';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks';
import type {FileCreationStatus} from './storage';

/**
 * The allowed values for {@link RecipeRule}'s property `list` for list properties (i.e. more
 * than one value for the given `itemprop`). Leave the property undefined if the value is not a
 * list but a single value.
 *
 * Background/reason: The same elements but a different order will produce a different SHA-256
 * hash of the content! Here is when you tell one that this is what is intended or not.
 *
 * - `ORDERED_BY.ONE`: When converting an array of values to microdata the result will be
 * alphabetically ordered to impose a reproducible order, in order to guarantee that the same
 * unordered "bag" of data produces the exact same microdata and the exact same SHA-256 hash.
 * This means that an array of the exact same elements in different order is going to lead to a
 * microdata representation that is always the same. IT also means that when reading the ONE
 * object back from storage the order will be whatever the alphabetical sorting of the microdata
 * elements produced, which may be different from the original order when the data was saved.
 *
 * - `ORDERED_BY.APP`: When converting the array of values the order is left as-is. This means
 * that an array of the exact same elements in different order is going to lead to a microdata
 * representation that is different, which leads to a different SHA-256 hash.
 * @static
 * @type {object}
 * @property {'orderedByONE'} ONE
 * @property {'orderedByApp'} APP
 */
export const ORDERED_BY = {
    ONE: 'orderedByONE',
    APP: 'orderedByApp'
} as const;

/**
 * Declare the private ONE storage for RECIPES. They describe how objects are built and are used
 * to create the Javascript, JSON and the microdata representations of ONE objects.
 *
 * Note: The examples for each ONE object type recipe are **with newlines and indentation** for
 * readability. The actual output will not have spaces or newlines!
 * @static
 * @type {Recipe[]}
 */
export const CORE_RECIPES: readonly Recipe[] = [
    {
        $type$: 'Recipe',
        name: 'Access',
        rule: [
            {
                itemprop: 'object',
                type: {type: 'ReferenceToObjValue', referenceToObj: new Set(['*'])},
                isId: true
            },
            {
                // Reference to ID hashes of persons
                itemprop: 'person',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ReferenceToIdValue',
                            referenceToId: new Set(['Person'])
                        }
                    }
                }
            },
            {
                // References to ID hashes of groups
                itemprop: 'group',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ReferenceToIdValue',
                            referenceToId: new Set(['Group'])
                        }
                    }
                }
            }
        ]
    },

    // EXACT SAME AS 'Access', only the name is different
    {
        $type$: 'Recipe',
        name: 'AccessMutable',
        rule: [
            {
                itemprop: 'object',
                type: {
                    type: 'ReferenceToObjValue',
                    referenceToObj: new Set(['*'])
                },
                isId: true
            },
            {
                itemprop: 'person',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ReferenceToIdValue',
                            referenceToId: new Set(['Person'])
                        }
                    }
                }
            },
            {
                itemprop: 'group',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ReferenceToIdValue',
                            referenceToId: new Set(['Group'])
                        }
                    }
                }
            }
        ]
    },

    {
        $type$: 'Recipe',
        name: 'IdAccess',
        rule: [
            {
                itemprop: 'id',
                type: {
                    type: 'ReferenceToIdValue',
                    referenceToId: new Set(['*'])
                },
                isId: true
            },
            {
                itemprop: 'person',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ReferenceToIdValue',
                            referenceToId: new Set(['Person'])
                        }
                    }
                }
            },
            {
                itemprop: 'group',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ReferenceToIdValue',
                            referenceToId: new Set(['Group'])
                        }
                    }
                }
            }
        ]
    },

    {
        $type$: 'Recipe',
        name: 'Chum',
        rule: [
            {
                // Every chum is identified by a name.
                // <span itemprop="name">some-name</span>
                itemprop: 'name',
                isId: true
            },
            {
                // Names of the two instances that can exchange data via this chum.
                // <span itemprop="instance">instance name</span>
                itemprop: 'instance',
                isId: true,
                type: {
                    type: 'BagValue',
                    bag: {
                        item: {
                            type: 'StringValue',
                            string: {}
                        }
                    }
                } // always 2
            },
            {
                // Person hash of the two persons who can exchange data via this Chum.
                // Also used to authenticate the remote user.
                // <span itemprop="person">personHash</span>
                itemprop: 'person',
                isId: true,
                type: {
                    type: 'BagValue',
                    bag: {
                        item: {
                            type: 'StringValue',
                            string: {regexp: /^(undefined|[0-9a-f]{64})$/}
                        }
                    }
                } // Our type "SHA256Hash"
            },
            {
                // Milliseconds-since 1/1/1970 timestamp
                // <span itemprop="highestRemoteTimestamp">timestamp</span>
                itemprop: 'highestRemoteTimestamp',
                type: {
                    type: 'IntegerValue',
                    integer: {}
                }
            },
            // The transfer lists cannot be saved as "array of two" (pairs) because they already
            // are arrays (list:'orderedByONE'), and saving them as JSON-encoded strings is not
            // possible since that would prevent the reverse-map updates for the reference links
            // as well as any other hash-link based functionality.
            {
                // References a ONE Object (versioned, unversioned or by ID)
                itemprop: 'AtoBObjects',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ReferenceToObjValue',
                            referenceToObj: new Set(['*'])
                        }
                    }
                }
            },
            {
                // References a ONE Object (versioned, unversioned or by ID)
                itemprop: 'BtoAObjects',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ReferenceToObjValue',
                            referenceToObj: new Set(['*'])
                        }
                    }
                }
            },
            // Transfers of CLOBs/BLOBs (non ONE objects) need to be plain hashes
            {
                // Links to CLOBs or BLOBs
                // <span itemprop="AtoBOther">hash</span>
                itemprop: 'AtoBOther',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ReferenceToBlobValue',
                            referenceToBlob: true
                        }
                    }
                }
            },
            {
                // Links to CLOBs or BLOBs
                // <span itemprop="BtoAOther">hash</span>
                itemprop: 'BtoAOther',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ReferenceToBlobValue',
                            referenceToBlob: true
                        }
                    }
                }
            },
            {
                // For logging purposes: List of hashes of files sent for which we did not
                // receive an acknowledgement
                // <span itemprop="unacknowledged">["hash1","hash2"]</span>
                itemprop: 'unacknowledged',
                optional: true,
                type: {
                    type: 'SetValue',
                    set: {
                        item: {
                            type: 'StringValue',
                            string: {}
                        }
                    }
                }
            },
            {
                // For logging purposes: statistical data
                // <span itemprop="statistics">{sent:...,received:...}</span>
                itemprop: 'statistics',
                type: {type: 'StringifiableValue'},
                optional: true
            },
            {
                // For logging purposes: List of errors raised by importer or exporter
                // <span itemprop="errors">["..."]</span>
                itemprop: 'errors',
                type: {type: 'StringifiableValue'},
                optional: true
            }
        ]
    },

    {
        $type$: 'Recipe',
        name: 'Group',
        rule: [
            {
                // <span itemprop="name">${name}</a>
                itemprop: 'name',
                isId: true
            },
            {
                itemprop: 'person',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ReferenceToIdValue',
                            referenceToId: new Set(['Person'])
                        }
                    }
                }
            }
        ]
    },

    {
        $type$: 'Recipe',
        name: 'Instance',
        rule: [
            {
                // Every instance is identified by name, which should be unique per user.
                itemprop: 'name',
                isId: true
            },
            {
                // The owner of the app represented by its person ID.
                itemprop: 'owner',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ReferenceToIdValue',
                            referenceToId: new Set(['Person'])
                        }
                    }
                },
                isId: true
            },
            {
                // Reference to Recipe objects.
                itemprop: 'recipe',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ReferenceToObjValue',
                            referenceToObj: new Set(['Recipe'])
                        }
                    }
                }
            },
            {
                // Reference to Module objects.
                itemprop: 'module',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ReferenceToObjValue',
                            referenceToObj: new Set(['Module'])
                        }
                    }
                }
            },
            {
                itemprop: 'enabledReverseMapTypes',
                type: {
                    type: 'MapValue',
                    map: {
                        key: {
                            type: 'StringValue',
                            string: {}
                        },
                        value: {
                            type: 'StringValue',
                            string: {}
                        }
                    }
                }
            }
        ]
    },

    {
        $type$: 'Recipe',
        name: 'Keys',
        rule: [
            {
                itemprop: 'owner',
                type: {
                    type: 'ReferenceToIdValue',
                    referenceToId: new Set(['Instance', 'Person'])
                }
            },
            {
                // ENCRYPTION KEY: Base 64 encoded public key (32 bytes)
                itemprop: 'publicKey',
                // Base 64 character set: https://tools.ietf.org/html/rfc4648#section-4
                // Base 64 length: https://stackoverflow.com/q/13378815/544779
                // TweetNaCl length is n=32 bytes
                // Base 64 encoded length: Math.ceil(4 * n/3) => 43
                type: {
                    type: 'StringValue',
                    string: {regexp: /^[A-Za-z0-9+/]{43}=$/}
                }
            },
            {
                // SIGN KEY: Base 64 encoded public key (32 bytes)
                itemprop: 'publicSignKey',
                // Base 64 character set: https://tools.ietf.org/html/rfc4648#section-4
                // Base 64 length: https://stackoverflow.com/q/13378815/544779
                // TweetNaCl length is n=32 bytes
                // Base 64 encoded length: Math.ceil(4 * n/3) => 43
                type: {
                    type: 'StringValue',
                    string: {regexp: /^[A-Za-z0-9+/]{43}=$/}
                },
                optional: true
            }
        ]
    },

    {
        $type$: 'Recipe',
        name: 'Module',
        rule: [
            {
                // The name should include namespace-components. The name is what other scripts use
                // to call (import) this module's code.
                // <span itemprop="name">some-name</span>
                itemprop: 'name',
                isId: true
            },
            {
                // <span itemprop="version">0.1</span>
                itemprop: 'version',
                optional: true
            },
            {
                // <span itemprop="provides">types provided by the Module</span>
                // list of type recipes (from this file or future alternatives)
                itemprop: 'provides',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'StringValue',
                            string: {}
                        }
                    }
                },
                optional: true
            },
            {
                // <span itemprop="requires">types required by the Module</span>
                // list of type recipes (from this file or future alternatives)
                itemprop: 'requires',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'StringValue',
                            string: {}
                        }
                    }
                },
                optional: true
            },
            {
                // Pointer to a Javascript file stored as CLOB and named for its crypto-hash
                // <span itemprop="code">${hash}</span>
                itemprop: 'code',
                type: {
                    type: 'ReferenceToClobValue',
                    referenceToClob: true
                }
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'Person',
        rule: [
            {
                itemprop: 'email',
                isId: true
            },
            {
                itemprop: 'name',
                optional: true
            }
        ]
    },

    {
        $type$: 'Recipe',
        name: 'Plan',
        rule: [
            {
                // <span itemprop="parameters">${JSON}</span>
                itemprop: 'parameters'
            },
            {
                // <span itemprop="impureParam">${random}</span>
                itemprop: 'impureParam',
                optional: true
            },
            {
                // <span itemprop="moduleName">${module-name}</span>
                itemprop: 'moduleName'
            },
            {
                itemprop: 'moduleHash',
                type: {
                    type: 'ReferenceToObjValue',
                    referenceToObj: new Set(['Module'])
                },
                optional: true
            },
            {
                // Modules for which we have a Module object to point to. These are versioned code
                // modules stored in ONE storage itself.
                itemprop: 'moduleDependency',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ReferenceToObjValue',
                            referenceToObj: new Set(['Module'])
                        }
                    }
                },
                optional: true
            },
            {
                // Modules for which we don't have a hash but only a name. These are 3rd party
                // modules e.g. npm packages but also core ONE library modules.
                // <span itemprop="namedDependency">${string}</span>
                itemprop: 'namedDependency',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'StringValue',
                            string: {}
                        }
                    }
                },
                optional: true
            },
            {
                // The time the Plan object was created (and the Plan started). This cannot be in
                // the Plan object because a time-dependent Plan object and -hash would prevent us
                // from finding out if a Plan with the exact same arguments was previously created.
                // <span itemprop="date">${Date}</span>
                itemprop: 'startTime',
                // While it's a "Date", we prefer the representation as integer (the number of
                // milliseconds elapsed since 1 January 1970 00:00:00 UTC). It can easily be
                // converted into a Date object at any time but is much easier to use as an
                // integer, for example to find a minimum or maximum or for sorting dates.
                type: {
                    type: 'IntegerValue',
                    integer: {}
                },
                optional: true
            },
            {
                // The time the final Plan object was created (and the Plan ended).
                // <span itemprop="date">${Date}</span>
                itemprop: 'endTime',
                // While it's a "Date", we prefer the representation as integer (the number of
                // milliseconds elapsed since 1 January 1970 00:00:00 UTC). It can easily be
                // converted into a Date object at any time but is much easier to use as an
                // integer, for example to find a minimum or maximum or for sorting dates.
                type: {
                    type: 'IntegerValue',
                    integer: {}
                },
                optional: true
            },
            {
                // The hashes of Plan objects created by the current Plan. Order will not be
                // preserved, because we assume it may be timing dependent and we don't want
                // such time-based randomness in the results.
                itemprop: 'child',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ReferenceToObjValue',
                            referenceToObj: new Set(['Plan'])
                        }
                    }
                },
                optional: true
            },
            {
                // The results of the Plan in the form of the creation results of all ONE objects
                // created by that Plan.
                itemprop: 'object',
                optional: true,
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ObjectValue',
                            object: [
                                {
                                    // A Reference to an object, so that there is a reverse map for each
                                    // object pointing back to Plan(End) objects that created it.
                                    itemprop: 'reference',
                                    type: {
                                        type: 'ReferenceToObjValue',
                                        referenceToObj: new Set(['*'])
                                    }
                                },
                                {
                                    // The ONE type name of the created object
                                    // <span itemprop="type">${type}</span>
                                    itemprop: 'type'
                                },
                                {
                                    // This property is used in Plan's "object" array. In order to recreate
                                    // the original Plan result completely "status" (exists, new) needs to be
                                    // stored as well for full documentation of the Plan's results.
                                    // <span itemprop="status">${"new"|"exists"}</span>
                                    itemprop: 'status',
                                    type: {
                                        type: 'StringValue',
                                        string: {regexp: /^(new|exists)$/}
                                    }
                                },
                                {
                                    // Only used when the object is versioned
                                    // <span itemprop="idHash">${hash}</span>
                                    itemprop: 'idHash',
                                    type: {
                                        type: 'StringValue',
                                        string: {regexp: /^[0-9a-f]{64}$/}
                                    }, // Our type "SHA256Hash"
                                    optional: true
                                },
                                {
                                    // Only used when the object is versioned
                                    // <span itemprop="timestamp">${number}</span>
                                    itemprop: 'timestamp',
                                    type: {
                                        type: 'IntegerValue',
                                        integer: {}
                                    },
                                    optional: true
                                }
                            ]
                        }
                    }
                }
            },
            {
                // The results of the Plan in the form of the creation results of all BLOBs created
                // by that Plan.
                itemprop: 'blob',
                optional: true,
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ObjectValue',
                            object: [
                                {
                                    // <span itemprop="object" itemscope
                                    itemprop: 'reference',
                                    type: {
                                        type: 'ReferenceToBlobValue',
                                        referenceToBlob: true
                                    }
                                },
                                {
                                    // This property is used in Plan's "object" array. In order to recreate
                                    // the original Plan result completely "status" (exists, new) needs to be
                                    // stored as well for full documentation of the Plan's results.
                                    // <span itemprop="status">${"new"|"exists"}</span>
                                    itemprop: 'status',
                                    type: {
                                        type: 'StringValue',
                                        string: {regexp: /^(new|exists)$/}
                                    }
                                }
                            ]
                        }
                    }
                }
            },
            {
                // The results of the Plan in the form of the creation results of all CLOBs created
                // by that Plan.
                itemprop: 'clob',
                optional: true,
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ObjectValue',
                            object: [
                                {
                                    itemprop: 'reference',
                                    type: {
                                        type: 'ReferenceToClobValue',
                                        referenceToClob: true
                                    }
                                },
                                {
                                    // This property is used in Plan's "object" array. In order to recreate
                                    // the original Plan result completely "status" (exists, new) needs to be
                                    // stored as well for full documentation of the Plan's results.
                                    itemprop: 'status',
                                    type: {
                                        type: 'StringValue',
                                        string: {regexp: /^(new|exists)$/}
                                    }
                                }
                            ]
                        }
                    }
                }
            },
            {
                itemprop: 'errors',
                type: {
                    type: 'StringifiableValue'
                },
                optional: true
            },
            {
                // Hashes of the objects actually returned by the Plan-creation function. The
                // function may choose to return only some of the objects it creates, usually
                // because of a hierarchy of created objects only the top-level is of interest to
                // the caller of the Plan. If we returned the flat list of *all* created
                // (hierarchical!) objects it would be confusing to the caller and require extra
                // code to sort it out.
                // NOTE: The actual linking to the objects is achieved with the "object" array
                // property above! This here merely is a list which of those referenced objects were
                // actually returned by the original object creation function, so that if we return
                // a cached result we can limit the returned objects to the same ones. Therefore,
                // this does NOT need to be marked "link: ..." either - it is not actually a link.
                // We assume that the order matters and preserve the original order of the returns.
                // <span itemprop="returns">${hash}</span>
                itemprop: 'returns',
                optional: true,
                type: {
                    type: 'BagValue',
                    bag: {
                        item: {
                            type: 'StringValue',
                            string: {regexp: /^[0-9a-f]{64}$/}
                        }
                    }
                }
            }
        ]
    },

    {
        $type$: 'Recipe',
        name: 'Recipe', // This recipe describes _itself_ :-)
        rule: [
            {
                // <span itemprop="name">${name}</span>
                itemprop: 'name',
                isId: true
            },
            {
                itemprop: 'rule',
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ObjectValue',
                            object: [
                                {
                                    // <span itemprop="itemprop">${itemprop}</span>
                                    itemprop: 'itemprop'
                                },
                                {
                                    itemprop: 'optional',
                                    type: {
                                        type: 'BooleanValue',
                                        boolean: true
                                    },
                                    optional: true
                                },
                                {
                                    // <span itemprop="isId">${true}</span>
                                    itemprop: 'isId',
                                    type: {
                                        type: 'BooleanValue',
                                        boolean: true
                                    },
                                    optional: true
                                },
                                {
                                    // valueType?: ValueTypeStrings
                                    // <span itemprop="valueType">...</span>
                                    itemprop: 'type',
                                    type: {
                                        type: 'StringifiableValue'
                                    },
                                    optional: true
                                },
                                {
                                    itemprop: 'inheritFrom',
                                    type: {
                                        type: 'BooleanValue',
                                        boolean: true
                                    },
                                    optional: true
                                },
                                {
                                    // For nested objects (recursion)
                                    itemprop: 'object',
                                    inheritFrom: 'Recipe.rule',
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
        name: 'MetaObjectList',
        rule: [
            {
                itemprop: 'object',
                isId: true,
                type: {
                    type: 'ReferenceToObjValue',
                    referenceToObj: new Set(['*'])
                }
            },
            {
                itemprop: 'metaobject',
                // TODO: This should be a map from type to object
                type: {
                    type: 'ArrayValue',
                    array: {
                        item: {
                            type: 'ReferenceToObjValue',
                            referenceToObj: new Set(['*'])
                        }
                    }
                }
            }
        ]
    }
];
