/**
 * @typedef {Object} DOMStringList
 * @property {number} length
 * @property {function(number): string} item
 * @property {function(string): boolean} contains
 */
declare interface DOMStringList {
    length: number;
    item: (number) => string | null;
    contains: (string) => boolean;
}

// Because Flow's lib does not yet have "finally"
declare class Promise<+R> {
    constructor(callback: (
        resolve: (result: Promise<R> | R) => void,
        reject:  (error: any) => void
    ) => mixed): void;

    then<U>(
        onFulfill?: (value: R) => Promise<U> | U,
        onReject?: (error: any) => Promise<U> | U
    ): Promise<U>;

    catch<U>(
        onReject?: (error: any) => Promise<U> | U
    ): Promise<R | U>;

    // See https://github.com/facebook/fbjs/blob/master/packages/fbjs/src/__forks__/Promise.native.js#L21
    finally<U>(
        onFinally?: ?(value: any) => Promise<U> | U
    ): Promise<U>;

    static resolve<T>(object: Promise<T> | T): Promise<T>;
    static reject<T>(error?: any): Promise<T>;
    static all<T: Iterable<mixed>>(promises: T): Promise<$TupleMap<T, typeof $await>>;
    static race<T, Elem: Promise<T> | T>(promises: Array<Elem>): Promise<T>;
}
