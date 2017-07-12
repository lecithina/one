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

/**
 * DOMException in general: {@link https://developer.mozilla.org/en-US/docs/Web/API/DOMException}
 * DOMException in IndexedDB: {@link https://www.w3.org/TR/IndexedDB-2/#exceptions}
 * @typedef {Object} DOMException
 * @property {string} name
 */
declare interface DOMException extends Error {
    name: string;
    message: string;
}

// Implemented by window & worker
declare interface IDBEnvironment {
  indexedDB: IDBFactory;
}

declare type IDBDirection = 'next' | 'nextunique' | 'prev' | 'prevunique';

// Implemented by window.indexedDB & worker.indexedDB
declare interface IDBFactory {
  open(name: DOMString, version?: number): IDBOpenDBRequest;
  deleteDatabase(name: DOMString): IDBOpenDBRequest;
  cmp(a: any, b: any): -1|0|1;
}

/**
 * @typedef {EventTarget} IDBRequest
 * @property result
 * @property {DOMException} error
 * @property source
 * @property {IDBTransaction} transaction
 * @property {('pending'|'done')} readyState
 * @property {Function} onerror
 * @property {Function} onsuccess
 */
declare interface IDBRequest extends EventTarget {
  result: any;
  error: DOMException;
  source: ?(IDBIndex | IDBObjectStore | IDBCursor);
  transaction: IDBTransaction;
  readyState: 'pending'|'done';
  onerror: (err: any) => mixed;
  onsuccess: (e: any) => mixed;
}

/**
 * @typedef {IDBRequest} IDBOpenDBRequest
 * @property {Function} onblocked
 * @property {Function} onupgradeneeded
 */
declare interface IDBOpenDBRequest extends IDBRequest {
  onblocked: (e: any) => mixed;
  onupgradeneeded: (e: any) => mixed;
}

/**
 * @typedef {Object} IDBDatabase
 * @property {Function} close
 * @property {Function} createObjectStore
 * @property {Function} deleteObjectStore
 * @property {Function} transaction
 * @property {string} name
 * @property {number} version
 * @property {DOMStringList} objectStoreNames
 * @property {Function} onabort
 * @property {Function} onerror
 * @property {Function} onversionchange
 */

declare interface IDBDatabase extends EventTarget {
  close(): void;
  createObjectStore(name: string, options?: {
    keyPath?: ?(string|string[]),
    autoIncrement?: bool
  }): IDBObjectStore;
  deleteObjectStore(name: string): void;
  transaction(storeNames: string|string[], mode?: 'readonly'|'readwrite'|'versionchange'): IDBTransaction;
  name: string;
  version: number;
  objectStoreNames: DOMStringList;
  onabort: (e: any) => mixed;
  onerror: (e: any) => mixed;
  onversionchange: (e: any) => mixed;
}

declare interface IDBTransaction extends EventTarget {
    db: IDBDatabase;
    error: DOMException;
    mode: 'readonly'|'readwrite'|'versionchange';
    name: string;
    abort(): void;
    objectStore(name: string): IDBObjectStore;
    onabort: (e: any) => mixed;
    oncomplete: (e: any) => mixed;
    onerror: (e: any) => mixed;
}

/**
 * @typedef {Object} IDBObjectStore
 * @property {string} name
 * @property {*} keyPath
 * @property {DOMStringList} indexNames
 * @property {IDBTransaction} transaction
 * @property {boolean} autoIncrement
 * @property {Function} put
 * @property {Function} add
 * @property {Function} delete
 * @property {Function} clear
 * @property {Function} get
 * @property {Function} getKey
 * @property {Function} getAll
 * @property {Function} getAllKeys
 * @property {Function} count
 * @property {Function} openCursor
 * @property {Function} openKeyCursor
 * @property {Function} index
 * @property {Function} createIndex
 * @property {Function} deleteIndex
 */
declare interface IDBObjectStore {
    name: string;
    keyPath: any;
    indexNames: DOMStringList;
    transaction : IDBTransaction;
    autoIncrement: boolean;
    put(value: any, key?: any): IDBRequest;
    add(value: any, key?: any): IDBRequest;
    delete(key: any): IDBRequest;
    clear(): IDBRequest;
    get(key: any): IDBRequest;
    getKey(key: any): IDBRequest;
    getAll(key: any, count?: number): IDBRequest;
    getAllKeys(key: any, count?: number): IDBRequest;
    count(keyRange?: any|IDBKeyRange): IDBRequest;
    openCursor(range?: any|IDBKeyRange, direction?: IDBDirection): IDBRequest;
    openKeyCursor(range?: any|IDBKeyRange, direction?: IDBDirection): IDBRequest;
    index(indexName: string): IDBIndex;
    createIndex(indexName: string, keyPath: string|string[], optionalParameter?: {unique?: boolean, multiEntry?: boolean}): IDBIndex;
    deleteIndex(indexName: string): void;
}

declare interface IDBIndex extends EventTarget {
  count(key?: any|IDBKeyRange): IDBRequest;
  get(key: any|IDBKeyRange): IDBRequest;
  getKey(key: any|IDBKeyRange): IDBRequest;
  openCursor(range?: any|IDBKeyRange, direction?: IDBDirection): IDBRequest;
  openKeyCursor(range?: any|IDBKeyRange, direction?: IDBDirection): IDBRequest;
  name: string;
  objectStore: IDBObjectStore;
  keyPath: any;
  multiEntry: bool;
  unique: bool;
}

declare interface IDBKeyRange {
  bound(lower: any, upper: any, lowerOpen?: bool, upperOpen?: bool): IDBKeyRange;
  only(value: any): IDBKeyRange;
  lowerBound(bound: any, open?: bool): IDBKeyRange;
  upperBound(bound: any, open?: bool): IDBKeyRange;
  lower: any;
  upper: any;
  lowerOpen: bool;
  upperOpen: bool;
}

declare interface IDBCursor {
  advance(count: number): void;
  continue(key?: any): void;
  delete(): IDBRequest;
  update(newValue: any): IDBRequest;
  source: IDBObjectStore|IDBIndex;
  direction: IDBDirection;
  key: any;
  primaryKey: any;
}

declare interface IDBCursorWithValue extends IDBCursor {
  value: any;
}

/**
 * @typedef {Object} IDBVersionChangeEvent
 * @augments Event
 * @property {number} oldVersion
 * @property {number} newVersion
 * @property {IDBRequest} target
 */
declare interface IDBVersionChangeEvent extends Event {
    oldVersion: number,
    newVersion: number,
    target: IDBRequest
}
