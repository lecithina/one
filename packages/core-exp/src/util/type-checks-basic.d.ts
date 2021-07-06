/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */
import type { AnyFunction } from './function';
/**
 * A module with functions that perform runtime type checks. There are very simple checks such
 * as `isString()`, there also are complex checks.
 * @module
 */
/**
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export declare function isObject(thing: unknown): thing is Record<string, any>;
/**
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export declare function isString(thing: unknown): thing is string;
/**
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export declare function isSymbol(thing: unknown): thing is symbol;
/**
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export declare function isNumber(thing: unknown): thing is number;
/**
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export declare function isFunction(thing: unknown): thing is AnyFunction;
/**
 * Returns the value of an object's `Symbol.toStringTag`
 * {@link http://2ality.com/2015/09/well-known-symbols-es6.html#symboltostringtag-string}
 * @static
 * @param {*} o - Any object or value
 * @returns {string}
 */
export declare function getObjTypeName(o: unknown): string;
//# sourceMappingURL=type-checks-basic.d.ts.map