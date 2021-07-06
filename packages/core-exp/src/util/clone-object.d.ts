/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */
/**
 * Method for deep-cloning a Javascript object
 *
 * The use case this was designed to deal with is Javascript objects that are used to hold
 * *data*, without functions, symbols and non-standard property descriptors.
 *
 * - Handles cycles
 * - Non-enumerable properties and Symbols are ignored
 * - Inheritance, enumerability, getters/setters and function properties were not even
 *   considered (the structure returned by Object.getOwnPropertyDescriptors())
 * - Handles Arrays and Date objects
 * - Handles Map and Set objects but *only produces shallow copies of them*
 * - Handles special values such as NaN, undefined or Infinity
 * - Can easily be extended to others (like RegEx)
 *
 * ## Alternatives
 *
 * These alternatives work for simple data-only objects without cycles:
 *
 * ### Shallow clones (**fastest option!**)
 * <code>const clone = Object.assign({}, obj);</code>
 *
 * ### Deep clones
 * <code>const clone = JSON.parse(JSON.stringify(obj));</code>
 *
 * JSON.stringify does not work for special values such as Infinity, sparse arrays, NaN, undefined
 * and any built-in objects such as Date and does not deal with cycles and built-in object types
 * such as Date, Map, Set.
 *
 * ## Resources
 *
 * - &nbsp;
 * {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/assign#Examples|MDN Object.assign}
 * - &nbsp;
 * {@link https://stackoverflow.com/a/5344074/544779|SO: What is the most efficient way to deep clone an object in JavaScript?}
 * - &nbsp;
 * {@link https://stackoverflow.com/q/728360/544779|SO: How do I correctly clone a JavaScript object?}
 *
 * @static
 * @param {object} objectToBeCloned - The object to be cloned is not changed by this function
 * @returns {object} Returns a new object which is a clone of the given object's enumerable
 * properties
 */
export declare function clone<O extends any>(objectToBeCloned: O): O;
//# sourceMappingURL=clone-object.d.ts.map