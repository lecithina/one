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

// Issue https://github.com/facebook/flow/issues/7565
declare class JSON {
    static parse(text: string, reviver?: (key: any, value: any) => any): any;
    static stringify(
        value: mixed,
        replacer?: ?((key: string, value: any) => any) | Array<any>,
        space?: string | number
    ): string;
}
