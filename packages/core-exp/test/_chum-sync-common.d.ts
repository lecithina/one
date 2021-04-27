import type { Instance, OneObjectTypes, Person } from '../lib/recipes';
import type { AnyObjectCreation, VersionUpdatePolicyValues } from '../lib/storage';
import type { AnyObject } from '../lib/util/object';
import type { SHA256Hash } from '../lib/util/type-checks';
export declare const FUNCTION: {
    readonly init: "init";
    readonly deleteTestDB: "delete TestDb";
    readonly emptyChum: "run empty Chum";
    readonly grantAccess: "grant access";
    readonly checkExistence: "check existence";
    readonly createObj: "create object";
    readonly getAllVersionMapEntries: "get all version-map entries";
    readonly onGoingChum: "forever Chum";
    readonly moduleTest: "module test";
    readonly reportMemoryUsage: "report memory usage";
};
export declare const CONFIGURATION: {
    readonly testConnection: {
        readonly host: "127.0.0.1";
        readonly port: 8000;
    };
    readonly alice: {
        readonly person: Person;
        readonly instance: Instance;
        readonly initialDataObj: {
            readonly email: "alice@mail.com";
            readonly instanceName: "MainAlice";
            readonly directory: "Alice";
        };
    };
    readonly bob: {
        readonly person: Person;
        readonly instance: Instance;
        readonly initialDataObj: {
            readonly email: "bob@mail.com";
            readonly instanceName: "MainBob";
            readonly directory: "Bob";
        };
    };
};
/**
 * To be used as replacer function for JSON.stringify: Create a new object from the Error object
 * with normal properties
 * @param {string} _key
 * @param {*} value
 * @returns {object}
 */
export declare function errObjConverter(_key: string, value: any): AnyObject;
/**
 * @param {SHA256Hash} hash
 * @returns {Promise<boolean>}
 */
export declare function checkExistence(hash: SHA256Hash): Promise<boolean>;
/**
 * @param {OneObject} object
 * @param {VersionMapUpdatePolicy} [policy=VERSION_UPDATES.NONE_IF_LATEST]
 * @returns {Promise<AnyObjectCreation>}
 */
export declare function createObj<T extends OneObjectTypes>(object: T, policy?: VersionUpdatePolicyValues): Promise<AnyObjectCreation<T>>;
//# sourceMappingURL=_chum-sync-common.d.ts.map