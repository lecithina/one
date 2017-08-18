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


// Fix internal Flow type library (overwrite their erroneous definitions)

declare class ReadStream extends stream$Readable {
    close(() => {}): void,
    bytesRead: number,
    path: string
}

declare class WriteStream extends stream$Writable {
    close(() => {}): void,
    bytesWritten: number,
    path: string
}
