/**
 * DUMMY MODULE
 *
 * This is for Flow which complains about the missing module when it checks the RN code, which
 * during ONE development is not needed so it is not installed. This module is configured as
 * "react-native" module replacement in .flowconfig
 * @private
 * @module
 */

// For npm package react-native-sha256/sha256.js
// which has a statement 'const {NativeModules} = require('react-native');'

/*::
import type {AnyObject} from '../core-types.js';
declare export default {NativeModules: AnyObject};
*/
