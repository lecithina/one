export declare type HexString = string & {
    _: 'HexString';
};
export declare const HexStringRegex: RegExp;
export declare function isHexString(input: string): input is HexString;
export declare function ensureHexString(input: string): HexString;
export declare function uint8arrayToHexString(buffer: Uint8Array): HexString;
export declare function hexToUint8Array(input: HexString): Uint8Array;
export declare function hexToUint8ArrayWithCheck(input: string): Uint8Array;
//# sourceMappingURL=arraybuffer-to-and-from-hex-string.d.ts.map