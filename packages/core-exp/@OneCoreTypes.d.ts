/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

declare module '@OneCoreTypes' {
    // HACK: Avoid importing this from module "storage" to avoid cyclic imports which confuse
    // tsc when creating the declaration files.
    type FileCreationStatus = 'new' | 'exists';

    /**
     * (Simulated) opaque type name alias for strings that are SHA-256 hashes.
     * @global
     * @typedef {string} SHA256Hash
     */
    export type SHA256Hash = string & {_: 'SHA256Hash'};

    /**
     * The generic type "Function" was deprecated, but having a simple word is much more
     * readable than the complex syntax that is supposed to be used instead. That is why we
     * create our own alias name.
     * @private
     * @typedef {Function} AnyFunction
     */
    export type AnyFunction = (...args: any[]) => any;

    /**
     * The same as {@link AnyFunction} but the function must return a promise.
     * @private
     * @typedef {Function} AnyAsyncFunction
     * @returns {Promise<*>} Returns a promise
     */
    export type AnyAsyncFunction = (...args: any[]) => Promise<any>;

    /**
     * The generic type "Object" was deprecated, but having a simple word is much more readable than
     * the complex syntax that is supposed to be used instead. That is why we create our own
     * alias name.
     * @private
     * @typedef {Object} AnyObject
     */
    export type AnyObject = Record<string, any>;

    /**
     * ONE microdata object properties can store one of these types:
     *
     * - string  (default)
     * - boolean
     * - number
     * - regexp (A regular Expression object)
     * - object (includes arrays)
     * - Map (Javascript Map object)
     * - Set (Javascript Set object)
     *
     * Conversion from and to the types is performed upon writing and reading ONE microdata objects:
     *
     * When reading microdata and creating a Javascript object representation of the ONE object
     * the strings will be converted to these types if the respective rule for the item has type
     * information. By default everything remains a string.
     *
     * @global
     * @typedef {("string"|"boolean"|"number"|'regexp'|"object"|"Map"|"Set")} ValueTypeStrings
     */
    export type ValueTypeStrings =
        | 'string'
        | 'boolean'
        | 'number'
        | 'regexp'
        | 'object'
        | 'Map'
        | 'Set';

    /**
     * Defined in one.core's `@OneCoreTypes.d.ts` file, this is theresult of merging the
     * declarations of {@link OneUnversionedObjectInterfaces}, {@link OneVersionedObjectInterfaces}.
     *
     * This is a key/value map object where the keys are *all* valid ONE object type names, and the
     * values are the interface type (i.e. ONE object) definitions.
     *
     * ID object interface definitions are not included in this map because except for in rare
     * places ID object types are not to be permitted even when the respective versioned object
     * types are, becuase the ID object types may miss properties that are not ID properties but
     * still non-optional. ID objects are only used to calculate ID hashes and never written,
     * nor should they be used for processing.
     * @global
     * @typedef {Object} OneObjectInterfaces
     */
    export type OneObjectInterfaces = OneUnversionedObjectInterfaces & OneVersionedObjectInterfaces;

    /**
     * A meta-type defined in `one.core/@OneCoreTypes.d.ts` in module namespace `"@OneCoreTypes"`
     * that can be extended through TypeScript's
     * {@link https://www.typescriptlang.org/docs/handbook/declaration-merging.html|*declaration merging*}
     * feature to include ONE object definitions defined through recipes of the application.
     *
     * In order to add your own project's unversioned ONE object types create s imilar .d.ts
     * file, declare a module namespace `@OneCoreTypes` and export an interface declaration for
     * `OneUnversionedObjectInterfaces` just as in the one.core file. If you tell `tsc`
     * (TypeScript server) via your `tsconfig.json` to include both one.core's and your own
     * definition files it will merge the declarations into one.
     *
     * To extend this structure have a look at file `one.core/@OneCoreTypes.d.ts` and do what was
     * one there to add ONE object types defined for the one.core tests for your own application
     * types.
     *
     * This interface contains the names (as keys) and TypeScript interface types (as values) of
     * all unversioned objects.
     *
     * **Important:** The string keys for each entry must be exactly the ONE object type name as
     * used in the "`name`" property of the recipe for that type.
     * @global
     * @typedef {Object} OneUnversionedObjectInterfaces
     * @property {ONE-object-interface-type} type-name - Use the same string literal as used for
     * the "type" property in your ONE object(s) as key and the TypeScript interface definition
     * name as the value
     */
    export interface OneUnversionedObjectInterfaces {
        Plan: Plan;
        Reference: Reference;
        ReferenceToId: ReferenceToId;
        ReferenceToBlob: ReferenceToBlob;
        ReferenceToClob: ReferenceToClob;
    }

    /**
     * A meta-type defined in `one.core/@OneCoreTypes.d.ts` in module namespace `"@OneCoreTypes"`
     * that can be extended through TypeScript's
     * {@link https://www.typescriptlang.org/docs/handbook/declaration-merging.html|*declaration merging*}
     * feature to include ONE object definitions defined through recipes of the application.
     *
     * In order to add your own project's ID ONE object types create s imilar .d.ts file,
     * declare a module namespace `@OneCoreTypes` and export an interface declaration for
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
     * respective versioned object types are, becuase the ID object types may miss properties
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
     * @typedef {Object} OneIdObjectInterfaces
     * @property {ONE-object-interface-type} type-name - Use the same string literal as used for
     * the "type" property in your ONE object(s) as key and the TypeScript interface definition
     * name as the value
     */
    export interface OneIdObjectInterfaces {
        AccessId: Pick<Access, 'type' | 'object'>;
        ChumId: Pick<Chum, 'type' | 'name' | 'instance' | 'person'>;
        GroupId: Pick<Group, 'type' | 'name'>;
        IdAccessId: Pick<IdAccess, 'type' | 'id'>;
        InstanceId: Pick<Instance, 'type' | 'name' | 'ownerId'>;
        InstanceOptionsId: Pick<InstanceOptions, 'type' | 'email' | 'instanceName'>;
        ModuleId: Pick<Module, 'type' | 'name'>;
        PersonId: Pick<Person, 'type' | 'email'>;
        RecipeId: Pick<Recipe, 'type' | 'name'>;
    }

    /**
     * A meta-type defined in `one.core/@OneCoreTypes.d.ts` in module namespace `"@OneCoreTypes"`
     * that can be extended through TypeScript's
     * {@link https://www.typescriptlang.org/docs/handbook/declaration-merging.html|*declaration merging*}
     * feature to include ONE object definitions defined through recipes of the application.
     *
     * In order to add your own project's versioned ONE object types create s imilar .d.ts
     * file, declare a module namespace `@OneCoreTypes` and export an interface declaration for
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
     * @typedef {Object} OneVersionedObjectInterfaces
     * @property {ONE-object-interface-type} type-name - Use the same string literal as used for
     * the "type" property in your ONE object(s) as key and the TypeScript interface definition
     * name as the value
     */
    export interface OneVersionedObjectInterfaces {
        Access: Access;
        AccessMutable: Access;
        Chum: Chum;
        Group: Group;
        IdAccess: IdAccess;
        Instance: Instance;
        InstanceOptions: InstanceOptions;
        Module: Module;
        Person: Person;
        Recipe: Recipe;
    }

    /**
     * This union is obtained by extracting all keys from {@link OneUnversionedObjectInterfaces}.
     * @global
     * @typedef {
     *   "Plan" | "Reference" | "ReferenceToBlob" | "ReferenceToClob" | "ReferenceToId" |
     *   AllYourUnversionedTypeNames
     * } OneUnversionedObjectTypeNames
     */
    export type OneUnversionedObjectTypeNames = keyof OneUnversionedObjectInterfaces;

    /**
     * This union is obtained by extracting all values from {@link OneUnversionedObjectInterfaces}.
     * @global
     * @typedef {
     *   Plan | Reference | ReferenceToId | ReferenceToBlob | ReferenceToClob | VersionMapObj |
     *   AllYourUnversionedTypes
     * } OneUnversionedObjectTypes
     */
    export type OneUnversionedObjectTypes = OneUnversionedObjectInterfaces[keyof OneUnversionedObjectInterfaces];

    /**
     * This union is obtained by extracting all keys from {@link OneVersionedObjectInterfaces}.
     * @global
     * @typedef {
     *     "Access" | "AccessMutable" | "Chum" | "Group" | "Instance" | "InstanceOptions" |
     *     "Module" | "Person" | "Recipe" |
     *     AllYourVersionedTypeNames
     * } OneVersionedObjectTypeNames
     */
    export type OneVersionedObjectTypeNames = keyof OneVersionedObjectInterfaces;

    /**
     * This union is obtained by extracting all values from {@link OneVersionedObjectInterfaces}.
     * @global
     * @typedef {
     *     Access | Chum | Group | IdAccess | Instance | InstanceOptions | Module |
     *     Person | Recipe |
     *     AllYourVersionedTypes
     * } OneVersionedObjectTypes
     */
    export type OneVersionedObjectTypes = OneVersionedObjectInterfaces[keyof OneVersionedObjectInterfaces];

    /**
     * This union is obtained by extracting all values from {@link OneIdObjectInterfaces}.
     * @global
     * @typedef {
     *   AccessId | ChumId | GroupId | InstanceId | InstanceOptionsId | ModuleId | PersonId |
     *   RecipeId |
     *   AllYourIdObjectTypes
     * } OneIdObjectTypes
     */
    export type OneIdObjectTypes = OneIdObjectInterfaces[keyof OneIdObjectInterfaces];

    /**
     * The union of all "`name`" property values of all {@link Recipe}s used by one.core and the
     * appliction. The type is created as union of {@link OneUnversionedObjectTypeNames} and
     * {@link OneVersionedObjectTypeNames}.
     * @global
     * @typedef {OneUnversionedObjectTypeNames | OneVersionedObjectTypeNames} OneObjectTypeNames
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
    export type OneObjectTypeNamesAndBinary = OneObjectTypeNames | 'BINARY';

    /**
     * Static strings: One of {@link OneObjectTypeNames} or "`BINARY`" or "`UTF8`" for binary (BLOB)
     * or UTF-8 (CLOB) files that are not ONE objects (which are UTF-8 too). "UTF8" is used by chum
     * exporter and importer respectively for `clobReference` links. The storage function
     * `getFileType` only recognizes ONE objects and "BINARY", it does not check if a binary file is
     * "UTF8".
     * @global
     * @typedef {(OneObjectTypeNames|'BINARY'|'UTF8')} OneObjectTypeNamesAndBinaryAndUTF8
     */
    export type OneObjectTypeNamesAndBinaryAndUTF8 = OneObjectTypeNames | 'BINARY' | 'UTF8';

    /**
     * The union of all interfaces of ONE object types used by one.core and the appliction. The
     * type is created as union of {@link OneUnversionedObjectTypes} and
     * {@link OneVersionedObjectTypes}.
     * @global
     * @typedef {OneUnversionedObjectTypes | OneVersionedObjectTypes} OneObjectTypes
     */
    export type OneObjectTypes = OneUnversionedObjectTypes | OneVersionedObjectTypes;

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
     *     type: 'Access',
     *     object: {
     *         type: 'Reference',
     *         hash: hash
     *     },
     *     grant: [
     *         {
     *             type: 'Reference',
     *             hash: grantHash
     *         },
     *         {
     *             type: 'Reference',
     *             hash: grantHash
     *         }
     *     ]
     * };
     * ```
     *
     * HTML microdata representation:
     *
     * ```html
     * <span itemprop="item" itemscope itemtype="http://refin.io/Access">
     *   <span itemprop="object" itemscope itemtype="http://refin.io/Reference">
     *     <a itemprop="hash" href="${hash}">${hash}</a>
     *   </span>
     *   <span itemprop="grant" itemscope itemtype="http://refin.io/Reference">
     *     <a itemprop="hash" href="${grantHash}">${grantHash}</a>
     *   </span>
     *   <span itemprop="grant" itemscope itemtype="http://refin.io/Reference">
     *     <a itemprop="hash" href="${grantHash}">${grantHash}</a>
     *   </span>
     * </span>
     * ```
     * @global
     * @typedef {Object} Access
     * @property {('Access'|'AccessMutable')} type Fixed string 'Access' or 'AccessMutable'
     * depending on if the directed graph of ONE objects it points to contains any ID object links.
     * @property {Reference} object A versioned or unversioned object link to a concrete
     * versioned or unversioned object that the access rights are being set for.
     * @property {ReferenceToId[]} [person] An array of ID references to Person  objects. The
     * right is granted to *all* versions of a referenced Person ID object.
     * @property {ReferenceToId[]} [group] An array of ID references to Group objects. *Only
     * the latest version* of a group is granted access!
     */
    export interface Access {
        type: 'Access' | 'AccessMutable';
        object: Reference;
        person: ReferenceToId[];
        group: ReferenceToId[];
    }

    /**
     * Same as {@link Access|Access object} but instead of a reference to a concrete object it
     * has a reference to an ID object of a versioned object and grants access to all current *and
     * future* versions of the object.
     * @global
     * @typedef {Object} IdAccess
     * @property {'IdAccess'} type Fixed string 'IdAccess' (which is mutable, since the ID reference
     * also points to any future versions of the object)
     * depending on if the directed graph of ONE objects it points to contains any ID object links.
     * @property {ReferenceToId} id A reference to all versions of an ID object that the access
     * rights are being set for.
     * @property {ReferenceToId[]} [person] An array of ID references to Person  objects. The
     * right is granted to *all* versions of a referenced Person ID object.
     * @property {ReferenceToId[]} [group] An array of ID references to Group objects. *Only
     * the latest version* of a group is granted access!
     */
    export interface IdAccess {
        type: 'IdAccess';
        id: ReferenceToId;
        person: ReferenceToId[];
        group: ReferenceToId[];
    }

    /**
     * This type is included in {@link Chum} objects as well as used internally.
     * The numbers are without network overhead. The number of sent requests always includes the
     * connect request, so after communication finished both parties will have sent one more request
     * than they themselves received, since the connect request is to the communication server!
     * @typedef {Object} WebsocketStatistics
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
     * An Chum object defines a filter for exchanging data with other instances.
     * Initially it only filters by persons.
     *
     * ### Example
     *
     * ```html
     * <span itemscope itemtype="http://refin.io/Chum">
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
     * @typedef {Object} Chum
     * @property {'Chum'} type Fixed string 'Chum'
     * @property {string} name
     * @property {string[]} instance A pair of instance names
     * @property {SHA256Hash[]} person A pair of Person ID hashes. The first one is the one the
     * local instance (owner of the Chum object) used for authentication to the remote instance,
     *     the
     * second one is the one the remote instance used to do the same for the local instance.
     * @property {number} highestRemoteTimestamp A numeric timestamp specifying a date-time on the
     * remote system. We can be sure to have all objects accessible to us created or made
     *     accessible
     * to us before that time. NOTE: If older objects are made accessible to us it will be through
     * an object created at a later time. Since this cutoff date-time specifies the root node of an
     * accessible directed graph, which by necessity (hash links!) has to be created after all
     * others, we get older objects linked from such a root node in any case. This timestamp is
     *     only
     * used to filter root nodes.
     * @property {Reference[]} AtoBObjects Record of all transfers from A to B
     * @property {Array<ReferenceToBlob|ReferenceToClob>} AtoBOther Record of all transfers from
     * A to B
     * @property {Reference[]} BtoAObjects Record of all transfers from B to A
     * @property {Array<ReferenceToBlob|ReferenceToClob>} BtoAOther Record of all transfers from
     * B to A
     * @property {Error[]} errors Record of exceptions encountered while running
     * @property {Set<SHA256Hash>} [unacknowledged] List of hashes of files sent for which we did
     *     not receive an acknowledgement that it was successfully stored by the importer.
     *     **NOTE:** These hashes don't cause any reverse map entries to be created - this field is
     *     somewhat optional and "FYI". The main fields are the other transfers-recording fields.
     * @property {WebsocketStatistics} [statistics] Data about the exchange such as bytes
     *     sent/received
     */
    export interface Chum {
        type: 'Chum';
        name: string;
        instance: [string, string];
        person: [SHA256Hash, undefined | SHA256Hash];
        highestRemoteTimestamp: number;
        AtoBObjects: Reference[];
        BtoAObjects: Reference[];
        AtoBOther: ReferenceToBlob[];
        BtoAOther: ReferenceToBlob[];
        errors: Error[];
        unacknowledged?: Set<SHA256Hash>;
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
     *     type: 'Group',
     *     name: name,
     *     personId: [
     *         {
     *             type: 'ReferenceToId',
     *             idHash: Person1-idHash
     *         },
     *         {
     *             type: 'ReferenceToId',
     *             idHash: Person2-idHash
     *         }
     *     ]
     * };
     * ```
     *
     * HTML microdata representation:
     *
     * ```html
     * <span itemprop="item" itemscope itemtype="http://refin.io/Group">
     *   <span itemprop="name">${name}</span>
     *   <span itemprop="personId" itemscope itemtype="http://refin.io/ReferenceToId">
     *     <span itemprop="idHash">${Person1-idHash}</span>
     *   </span>
     *   <span itemprop="personId" itemscope itemtype="http://refin.io/ReferenceToId">
     *     <span itemprop="idHash">${Person2-idHash}</span>
     *   </span>
     * </span>
     * ```
     * @global
     * @typedef {Object} Group
     * @property {'Group'} type Fixed string 'Group'
     * @property {string} name
     * @property {ReferenceToId[]} personId
     *
     */
    export interface Group {
        type: 'Group';
        name: string;
        personId: ReferenceToId[];
    }

    /**
     * An Instance object describes one instance of the app. Multiple instances can co-exist on
     * one, and even in the same disk space. Both instances would share the same directory and
     * much of their respective data.
     *
     * ### Example
     *
     * Javascript representation:
     *
     * ```javascript
     * const obj = {
     *     type: 'Instance',
     *     name: 'InstanceName',
     *     ownerId: {
     *         type: 'ReferenceToId',
     *         idHash: personIdHash
     *     },
     *     module: [
     *         {
     *             type: 'Reference',
     *             hash: moduleHash
     *         }
     *     ]
     * };
     * ```
     *
     * HTML microdata representation:
     *
     * ```html
     * <span itemscope itemtype="http://refin.io/Instance">
     *   <span itemscope="name">InstanceName</span>
     *   <span itemprop="ownerId" itemscope itemtype="http://refin.io/ReferenceToId">
     *     <span itemprop="idHash">${personIdHash}</span>
     *   </span>
     *   <span itemprop="module" itemscope itemtype="http://refin.io/Reference">
     *     <a itemprop="hash" href="${moduleHash}">${module1-hash}</a>
     *   </span>
     * </span>
     * ```
     * @global
     * @typedef {Object} Instance
     * @property {'Instance'} type
     * @property {string} name The name of the instance chosen by the user
     * @property {ReferenceToId} ownerId An ID reference to all versions of a Person object
     * @property {Reference[]} [recipe] A list of ONE object recipes
     * @property {Reference[]} [module] A list of code modules
     */
    export interface Instance {
        type: 'Instance';
        name: string;
        ownerId: ReferenceToId;
        recipe: Reference[];
        module: Reference[];
    }

    /**
     * An InstanceOptions object describes the parameters available to initialize a one instance.
     * This can be used to share and reconfigure instances.
     *
     * ### Example
     *
     * Javascript representation:
     *
     * ```javascript
     * const obj = {
     *     type: 'InstanceOptions',
     *     email: 'example@refinio.net',
     *     instanceName: 'fireTablet',
     *     createIfMissing: true,
     *     directory: 'ONE'
     * };
     * ```
     *
     * HTML microdata representation:
     *
     * ```html
     * <span itemscope itemtype="http://refin.io/InstanceOptions">
     *   <span itemprop="email">example@refinio.net</span>
     *   <span itemprop="instanceName">fireTablet</span>
     *   <span itemprop="createIfMissing">true</span>
     *   <span itemprop="directory">ONE</span>
     * </span>
     * ```
     * @global
     * @typedef {Object} InstanceOptions
     * @property {'InstanceOptions'} type
     * @property {string} email - The email address of the user owning this ONE application
     * instance
     * @property {string} instanceName - A name given to the instance by the user
     * @property {boolean} [createIfMissing] If `true` and the instance does not yet exist
     * it is created, including all directories. If `false` and the instance does not exist the
     * promise is rejected with an error.
     * @property {boolean} [wipeStorage] - If `true` **all files in storage will be deleted** when
     * the instance is initialized. All files means *every single file*. Storage is wiped clean.
     * @property {string} [directory] - For filesystem based storage (node.js) the directory
     * where this ONE instances can store and read its objects. On browsers the name of the
     *     IndexedDB database, if this is not set a default of "OneDB" is used. This option is
     *     unused on mobile
     * (react-native).
     */
    export interface InstanceOptions {
        type: 'InstanceOptions';
        email: string;
        instanceName: string;
        createIfMissing?: boolean;
        wipeStorage?: boolean;
        directory?: string;
    }

    /**
     * ### Example
     *
     * Javascript representation:
     *
     * ```javascript
     * const obj = {
     *     type: 'Module',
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
     * <span itemscope itemtype="http://refin.io/Module">
     *   <span itemprop="name">@module/imap-mailbox-handler</span>
     *   <span itemprop="version">1.0</span>
     *   <span itemprop="requires">@module/imap-promisifier.js</span>
     *   <span itemprop="requires">lib/message-bus.js</span>
     *   <span itemprop="requires">lib/storage.js</span>
     *   <span itemprop="code">${CLOB-hash}</span>
     * </span>
     * ```
     * @global
     * @typedef {Object} Module
     * @property {'Module'} type
     * @property {string} name The name that will be used by other modules to request this module
     * @property {string[]} [provides]
     * @property {string[]} [requires] The modules called from this module, extracted from
     * require() or import calls from its code
     * @property {string} [version] An optional version string
     * @property {SHA256Hash} [code] Link to a UTF-8 CLOB with the Javascript code for this module
     */
    export interface Module {
        type: 'Module';
        name: string;
        provides?: string[];
        requires?: string[];
        version?: string;
        code?: ReferenceToClob;
    }

    /**
     * ### Example
     *
     * Javascript representation:
     *
     * ```javascript
     * const obj = {
     *     type: 'Person',
     *     email: 'members@gmx.net',
     *     name: 'GMX Member'
     * };
     * ```
     *
     * HTML microdata representation:
     *
     * ```html
     * <span itemscope itemtype="http://refin.io/Person">
     *   <span itemprop="email">members@gmx.net</span>
     *   <span itemprop="name">GMX Member</span>
     * </span>
     * ```
     * @global
     * @typedef {Object} Person
     * @property {'Person'} type
     * @property {string} email ID property: All Person objects with the same email address are
     * versions of the same Person object
     * @property {string} [name]
     * @property {SHA256Hash} [secret] SHA-256 hash of a password
     */
    export interface Person {
        type: 'Person';
        email: string;
        name?: string;
        secret?: SHA256Hash;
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
     *     type: 'Plan',
     *     parameters: ['214bc57....585644c949233e'],
     *     moduleName: '@module/email-blob-parser',
     *     moduleHash: {
     *         type: 'Reference',
     *         hash: hash
     *     },
     *     namedDependency: ['@one/system/storage-streams.js', 'mailparser'],
     * };
     * ```
     *
     * HTML microdata representation:
     *
     * ```html
     * <span itemscope itemtype="http://refin.io/Plan">
     *   <span itemprop="parameters">["214bc57....585644c949233e"]</span>
     *   <span itemprop="moduleName">@module/email-blob-parser</span>
     *   <span itemprop="moduleHash" itemscope itemtype="http://refin.io/Reference">
     *     <a itemprop="hash" href="${hash}">${hash}</a>
     *   </span>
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
     * <span itemscope itemtype="http://refin.io/Plan">
     *   <span itemprop="parameters">["214bc57....585644c949233e"]</span>
     *   <span itemprop="moduleName">@module/email-blob-parser</span>
     *   <span itemprop="moduleHash" itemscope itemtype="http://refin.io/Reference">
     *     <a itemprop="hash" href="${hash}">${hash}</a>
     *   </span>
     *   <span itemprop="namedDependency">lib/system/storage-streams.js</span>
     *   <span itemprop="namedDependency">mailparser</span>
     *   <span itemprop="startTime">1498556726286</span>
     *   <span itemprop="endTime">1498556726932</span>
     *   <span itemprop="objectVersioned">
     *     <span itemprop="object" itemscope itemtype="http://refin.io/Reference">
     *       <a itemprop="hash" href="${hash}">${hash}</a>
     *     </span>
     *     <span itemprop="objType">OneTest$Email</span>
     *     <span itemprop="status">new</span>
     *     <span itemprop="timestamp">1521709477991</span>
     *   </span>
     *   <span itemprop="objectVersioned">
     *     <span itemprop="object" itemscope itemtype="http://refin.io/Reference">
     *       <a itemprop="hash" href="${hash}">${hash}</a>
     *     </span>
     *     <span itemprop="objType">Person</span>
     *     <span itemprop="status">exists</span>
     *     <span itemprop="timestamp">1521709477991</span>
     *   </span>
     *   <span itemprop="objectVersioned">
     *     <span itemprop="object" itemscope itemtype="http://refin.io/Reference">
     *       <a itemprop="hash" href="${hash}">${hash}</a>
     *     <span itemprop="timestamp">1521709477991</span>
     *     </span>
     *     <span itemprop="objType">Person</span>
     *     <span itemprop="status">exists</span>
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
     * @typedef {Object} Plan
     * @property {'Plan'} type
     * @property {string} parameters The (deterministic) JSON-stringified parameters the Plan was
     * called with
     * @property {string} [impureParam] Functions run as *impure Plans* use external state that is
     *     only available after the function has been started, because it is obtained from an
     *     external source. Pure Plans on the other hand are idempotent and always create the exact
     *     same result
     * (i.e. objects) when called with the exact same parameters. Since we cannot represent the at
     * Plan object creation still unknown external state we add this *dummy property*, which
     * is a timestamp combined with a random number as string. The random part serves two purposes:
     * For one, the timestamp only has millisecond resolution and it is plausible that there could
     * be calls to the same Plan within the same millisecond. Second, timestamps may not be
     * completely accurate all the time. If time is adjusted it is possible to end up with the same
     * timestamp again. Inclusion of this property into the Plan object leads to the creation of
     * a different Plan object and subsequent execution of the Plan module's code for the exact
     *     same
     * Plan module and parameters. Pure Plans, where this parameter remains undefined, instead
     * return an already existing result if the same Plan is called again.
     * @property {string} moduleName The name of the module the Plan was called to execute
     * @property {Reference} [moduleHash] Points to the Module object representing the code. This
     * is only set if the requested module is a versioned ONE module loaded from ONE storage.
     * @property {Reference[]} moduleDependency Module dependencies loaded from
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
     * @property {Object} [object] - Array of objects pointing to all objects created by this Plan.
     * (*Only present finished Plans*)
     * @property {Reference} object.reference - Instead of the actual object as in
     * {@link VersionedObjectResult} here we have a versioned object reference with the hash
     * and the ID hash.
     * @property {OneObjectTypeNames} object.type - Since we don't have the actual object as in
     * {@link VersionedObjectResult} object where the type is available on the `type` property the
     *     ONE object type name of the created object is stored in this property.
     * @property {FileCreationStatus} object.status - The object is completely new (no previous
     * version either), a new version was created, or the exact same version already existed.
     * @property {SHA256Hash} [object.idHash] - The ID hash if it is a versioned object.
     * @property {number} [object.timestamp] - Timestamp of the version map entry, if this is data
     *     for a versioned object
     *
     * @property {BlobCreationResult[]} [blob] - Array of hashes pointing to all BLOB files
     * created by this Plan. **Note:** The order may be randomly determined by the asynchronous
     *     object creation. (*Only present finished Plans*)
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
        type: 'Plan';
        // The top-placed parameters are available before the Plan is started and are used to
        // calculate the hash of the Plan object
        parameters: string;
        impureParam?: string;
        moduleName: string;
        moduleHash?: Reference;
        moduleDependency?: Reference[];
        namedDependency?: string[];
        // This property is not used to compute the Plan hash
        startTime?: number;
        // From here on all properties are only present in finished Plans
        endTime?: number;
        child?: Reference[];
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
     * @typedef {Object} ObjectCreationResult
     * @property {Reference} reference - Instead of the actual object as in
     * {@link VersionedObjectResult} here we have a versioned object reference with the hash
     * and the ID hash
     * @property {OneObjectTypeNames} type - Since we don't have the actual object as in
     * {@link VersionedObjectResult} where the type is available on the `type` property the ONE
     * object type name of the created object is stored in this property
     * @property {FileCreationStatus} status - The object is completely new (no previous
     * version either), a new version was created, or the exact same version already existed
     * @property {SHA256Hash} [idHash] - The ID hash if it is a versioned object
     * @property {number} [timestamp] - Timestamp of the version map entry, if this is data for a
     * versioned object
     */
    export interface ObjectCreationResult {
        reference: Reference;
        type: OneObjectTypeNames;
        status: FileCreationStatus;
        idHash?: void | SHA256Hash;
        timestamp?: void | number;
    }

    /**
     * This is part of {@link Plan|Plan} objects. The objects are created individually and
     * only later added to a {@link Plan|Plan} object, which is why there is this separate
     * type instead of adding this object to the {@link Plan|Plan} type.
     * @private
     * @typedef {Object} BlobCreationResult
     * @property {ReferenceToBlob} reference- Reference to the BLOB file
     * @property {FileCreationStatus} status - The file is new or it already existed
     */
    export interface BlobCreationResult {
        reference: ReferenceToBlob;
        status: FileCreationStatus;
    }

    /**
     * This is part of {@link Plan|Plan} objects. The objects are created individually and
     * only later added to a {@link Plan|Plan} object, which is why there is this separate
     * type instead of adding this object to the {@link Plan|Plan} type.
     * @private
     * @typedef {Object} ClobCreationResult
     * @property {ReferenceToClob} reference- Reference to the BLOB file
     * @property {FileCreationStatus} status - The file is new or it already existed
     */
    export interface ClobCreationResult {
        reference: ReferenceToClob;
        status: FileCreationStatus;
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
     *     type: 'Recipe',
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
     *             referenceTo: new Set(['*'])
     *         }
     *     ]
     * };
     * ```
     *
     * HTML microdata representation:
     *
     * ```html
     * <span itemscope itemtype="http://refin.io/Recipe">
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
     *     <span itemprop="referenceTo">['*']</span>
     *   </span>
     * </span>
     * ```
     * @global
     * @typedef {Object} Recipe
     * @property {'Recipe'} type
     * @property {string} name The type-string constant identifying this ONE object type
     * @property {RecipeRule[]} rule Array of rules
     */
    export interface Recipe {
        type: 'Recipe';
        name: OneObjectTypeNames;
        rule: RecipeRule[];
    }

    /**
     * This object is part of {@link Recipe} but has an extra type because the rule objects  appear
     * on their own in parts of the code, where those rules are given to functions to process parts
     * of ONE objects.
     *
     * NOTE: If this type is updated don't forget to also update function `ensureRecipeRule()` in
     * <PROJECT_HOME>/src/type-checks.js
     * @global
     * @typedef {Object} RecipeRule
     * @property {string} itemprop - Create a microdata span tag with attribute "itemprop".
     *     Equivalent to the "key" in a Javascript object literal. The equivalent of the "value"
     *     is, again similar to a JS object, either another object (recursion: see "referenceTo"
     *     below) or an actual value (string).
     * @property {boolean} [makeHref] - If this is true, which it should be only for Reference
     *     links, the microdata will show this property as HTML A link tag instead of as a span,
     *     pointing to the value.
     * @property {Set<OneObjectTypeNames>} [referenceTo] - Include another recipe as a sub-item.
     *     Create microdata span tag for complex data with attributes itemscope and
     *     itemtype="http://refin.io/{THIS TYPE}". The actual values are placed in inner span tags
     *     with an itemprop attribute. This is a list of acceptable types to include. The
     *     "itemprop" either is a "Reference" object, or in imploded microdata those objects
     *     themselves are included. If the list includes the type string '*' the meaning is "any
     *     type".
     * @property {Set<OneVersionedObjectTypeNames>} [idReferenceTo] - Same as `referenceTo` but the
     * reference points to an ID hash.
     * @property {boolean} [clobReference] - Same as `referenceTo` but the reference points to a
     * CLOB (UTF-8) hash. It also is just a boolean value.
     * @property {boolean} [blobReference] - Same as `referenceTo` but the reference points to a
     * BLOB hash. It also is just a boolean value.
     * @property {boolean} [isId=false] - Whether this is an ID field for this type. If not present
     * "false" is assumed.
     * @property {('orderedByONE'|'orderedByApp')} [list] - If missing the rule describes a single
     * value. If set the rule describes a list of items represented by an Array object in
     *     Javascript. See {@link core-types.module:ts.ORDERED_BY|`object-recipes.LIST_OPTIONS`}
     *     for details.
     * **NOTE:** Use the exported `ORDERED_BY` object from the `core-types` module and not
     * static strings, because the actual values could change!
     * @property {boolean} [hashLink] - If true the value or values are SHA-256 hashes pointing to
     * a concrete ONE object in storage. **Only the built-in "Reference[...]" object types are
     * allowed to have such a property.**
     * @property {boolean} [idLink] - If true the value or values are SHA-256 ID(!) hashes pointing
     *     to all versions of a versioned One object. **Only the built-in "Reference" object type
     *     is allowed to have such a property.**
     * @property {boolean} [blobLink] - If true this property is a hash that points to a BLOB file
     * @property {boolean} [clobLink] - If true this property is a hash that points to a UTF-8 CLOB
     *     file
     * @property {ValueTypeStrings} [valueType] - The Javascript type of this property: After
     * reading microdata everything is a "string". Setting this to "boolean", "number", "object"
     * (for JSON), "Map" or "Set" lets the Microdata => (JS) Object converter know that it has to
     * convert the strings to these types. The default is "string", because everything already is a
     * string anyway when stored as HTML microdata.
     * @property {RegExp} [regexp] - When the property type is `string` (default), this optional
     * parameter allows to specify a regular expression to check the string against. The check will
     * be performed when storing a ONE object in Javascript object format, specifically, when the
     * object is converted to microdata. This includes objects transferred via Chum exchanges with
     * other ONE instances, where each received object is converted and checked against its recipe.
     * @property {boolean} [optional] - If undefined `false` is assumed, if set to `true` the
     *     property may be left out.
     * @property {RecipeRule[]} [rule] - An array of {@link RecipeRule} rules for a nested data
     * property. It works just like including a full ONE object on a `referenceTo` enabled property
     * but without using an actual ONE object, only the data.
     * @property {string} [name] Optional name for this rule. This can be used for recursion, by
     * linking to a named rule. This can be done by linking to a named parent rule from within a
     * nested object array of rules.
     * @property {string} [inheritFromNamedRule] - Optional link to a named rule. The current rule
     * *inherits* all properties of the linked rule and can override them or add to them with its
     * own properties.
     * **Note: It is only possible to link to rules in the same recipe.** Forward-links to rules at
     * higher positions in the rules array are allowed. Linked rules can be used to define
     *     recursive
     * nested structures. **Note:** We only support single inheritance (one level). It is not
     * possible to have both "`name`" and "`inheritFromNamedRule`" in the same rule because a rule
     * that inherits may not be inherited from by another rule.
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
     *     valueType: 'number'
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
     *     <span itemprop="list">orderedByONE</span>
     *     <span itemprop="valueType">number</span>
     *   </span>
     * ...
     * ```
     */
    export interface RecipeRule {
        itemprop: string;
        makeHref?: boolean;
        referenceTo?: Set<OneObjectTypeNames | '*'>; // Reference or included ("imploded") objects
        idReferenceTo?: Set<OneVersionedObjectTypeNames | '*'>; // Reference to (virtual) ID
        // objects
        clobReference?: boolean; // Reference to CLOB file
        blobReference?: boolean; // Reference to BLOB file
        isId?: boolean;
        list?: 'orderedByONE' | 'orderedByApp';
        // The next four are used inside the four Reference types
        hashLink?: boolean; // ONE object link (plain hash - reserved for Reference objects)
        idLink?: boolean; // ID object link (plain hash - reserved for Reference objects)
        blobLink?: boolean; // BLOB file link (plain hash)
        clobLink?: boolean; // CLOB file link (plain hash)
        valueType?: ValueTypeStrings;
        regexp?: RegExp;
        optional?: boolean;
        // Nested objects
        rule?: RecipeRule[];
        // Named rules (also) allow recursion (and reuse).
        name?: string;
        inheritFromNamedRule?: string;
    }

    /**
     * **Note:**
     *
     * Links to objects **must** be done using the "Reference" object type (and one of the types all
     * representing this object for the different kinds of links).
     *
     * Applications should never store a hash in a normal string property. While it is of course
     * possible ONE cannot recognize that the respective property is holding a link.
     *
     * ### Example
     *
     * Javascript representation:
     *
     * ```javascript
     * const obj = {
     *     type: 'Reference',
     *     hash: hash
     * };
     * ```
     *
     * HTML microdata representation:
     *
     * Reference to an unversioned or a concrete version of a versioned object:
     * ```html
     * <span itemprop="..." itemscope itemtype="http://refin.io/Reference">
     *   <a itemprop="hash" href="${hash}">${hash}</a>
     * </span>
     * ```
     * @global
     * @typedef {Object} Reference
     * @property {'Reference'} type
     * @property {SHA256Hash} hash The hash of the unversioned object being referenced
     */
    export interface Reference {
        type: 'Reference';
        hash: SHA256Hash;
    }

    /**
     * An ID reference is a ONE Reference object that only has an "idHash" property pointing to the
     * version map (and thereby to all versions) of a versioned ONE object.
     *
     * **Note:**
     *
     * Links to objects **must** be done using the "Reference" object type (and one of the types
     * all
     * representing this object for the different kinds of links).
     *
     * Applications should never store a hash in a normal string property. While it is of course
     * possible ONE cannot recognize that the respective property is holding a link.
     *
     * ### Example
     *
     * Javascript representation:
     *
     * ```javascript
     * const obj = {
     *     type: 'ReferenceToId',
     *     idHash: idHash
     * };
     * ```
     *
     * HTML microdata representation:
     *
     * Reference to an ID object:
     * ```html
     * <span itemprop="..." itemscope itemtype="http://refin.io/ReferenceToId">
     *   <a itemprop="idHash" href="${idHash}">${idHash}</span>
     * </span>
     * ```
     * @global
     * @typedef {Object} ReferenceToId
     * @property {'ReferenceToId'} type
     * @property {SHA256Hash} idHash The ID hash representing all versions of the referenced
     *     object. The
     * {@link VersionMap} is stored under this hash and {@link ReverseMap}s for all versions of
     *     this
     * object are stored under a hash dependent on the ID hash.
     */
    export interface ReferenceToId {
        type: 'ReferenceToId';
        idHash: SHA256Hash;
    }

    /**
     * **Note:**
     *
     * Links to objects **must** be done using the "Reference" object type (and one of the types all
     * representing this object for the different kinds of links).
     *
     * Applications should never store a hash in a normal string property. While it is of course
     * possible ONE cannot recognize that the respective property is holding a link.
     *
     * ### Example
     *
     * Javascript representation:
     *
     * ```javascript
     * const obj = {
     *     type: 'ReferenceToBlob',
     *     hash: hash
     * };
     * ```
     *
     * HTML microdata representation:
     *
     * Reference to a binary BLOB file:
     * ```html
     * <span itemprop="..." itemscope itemtype="http://refin.io/ReferenceToBlob">
     *   <a itemprop="hash" href="${hash}">${hash}</a>
     * </span>
     * ```
     * @global
     * @typedef {Object} ReferenceToBlob
     * @property {'ReferenceToBlob'} type
     * @property {SHA256Hash} hash The hash of the BLOB file being referenced
     */
    export interface ReferenceToBlob {
        type: 'ReferenceToBlob';
        hash: SHA256Hash;
    }

    /**
     * **Note:**
     *
     * Links to objects **must** be done using the "Reference" object type (and one of the types all
     * representing this object for the different kinds of links).
     *
     * Applications should never store a hash in a normal string property. While it is of course
     * possible ONE cannot recognize that the respective property is holding a link.
     *
     * ### Example
     *
     * Javascript representation:
     *
     * ```javascript
     * const obj = {
     *     type: 'ReferenceToClob',
     *     hash: hash
     * };
     * ```
     *
     * HTML microdata representation:
     *
     * Reference to a UTF-8 encoded CLOB file:
     * ```html
     * <span itemprop="..." itemscope itemtype="http://refin.io/ReferenceToClob">
     *   <a itemprop="hash" href="${hash}">${hash}</a>
     * </span>
     * ```
     * @global
     * @typedef {Object} ReferenceToClob
     * @property {'ReferenceToClob'} type
     * @property {SHA256Hash} hash The hash of the UTF-8 CLOB file being referenced
     */
    export interface ReferenceToClob {
        type: 'ReferenceToClob';
        hash: SHA256Hash;
    }
}
