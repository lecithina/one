// https://github.com/Moddable-OpenSource/moddable/blob/public/documentation/crypt/crypt.md
declare class moddable$Digest {
    constructor ('MD5' | 'SHA1' | 'SHA256' | 'SHA224' | 'SHA512' | 'SHA384' | 'GHASH'): moddable$Digest;
    write (string | ArrayBuffer): void;
    update (string | ArrayBuffer): void;
    close (): ArrayBuffer;
    reset (): void;
    process (...args: Array<string | ArrayBuffer>): ArrayBuffer;
    +blockSize: number;
    +outputSize: number;
}

// https://github.com/Moddable-OpenSource/moddable/blob/public/documentation/data/data.md
declare class moddable$Hex {
    static toBuffer (string, separator?: string): ArrayBuffer;
    static toString (ArrayBuffer, separator?: string): string;
}

// https://github.com/Moddable-OpenSource/moddable/blob/public/documentation/data/data.md
declare class moddable$Base64 {
    static decode (string): ArrayBuffer;
    static encode (string | ArrayBuffer): string;
}

// https://github.com/Moddable-OpenSource/moddable/blob/public/modules/network/websocket/websocket.js
declare class moddable$Client {
    constructor (dictionary: {[string]: any}): moddable$Client;
    protocol: string,
    state: 0 | 1 | 2 | 3 | 4,
    callback: (msg: 1 | 2 | 3 | 4, value?: string | ArrayBuffer) => void,
    write (msg: ArrayBuffer | string): void;
    close (): void;
}

// https://github.com/Moddable-OpenSource/moddable/blob/public/modules/network/websocket/websocket.js
declare class moddable$Server {
    constructor (dictionary: {|port: number|}): moddable$Server;
    listener: Object,
    close (): void;
    callback: (code: 1 | 2 | 4) => void,
}

// https://github.com/Moddable-OpenSource/moddable/blob/public/documentation/files/files.md#file
declare class moddable$File {
    constructor (path: string, write?: boolean): moddable$File;
    read (typeof String, count?: number): string;
    read (typeof ArrayBuffer, count?: number): ArrayBuffer;
    write (...values: Array<string | ArrayBuffer>): void;
    close (): void;
    +length: number;
    position: number;
    static delete (path: string): boolean;
    static exists (path: string): boolean;
    static rename (path: string, newPath: string): boolean;
}

// https://github.com/Moddable-OpenSource/moddable/blob/public/documentation/files/files.md#file-iterator
declare class moddable$Iterator {
    constructor (path: string): moddable$Iterator;
    next (): void | {|name: string, length?: number|};
}

// https://github.com/Moddable-OpenSource/moddable/blob/public/documentation/files/files.md#file-system
declare class moddable$System {
    static config (): {|maxPathLength: number|};
    static info (): {|used: number, total: number|};
}
