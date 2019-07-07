/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2019
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @module
 */

import {stringify} from './util/sorted-stringify';
import {isObject} from './util/type-checks';

const ERRORS = {
    DUMMY:
        'This is a dummy error in stub functions in system code files only used during' +
        ' development. If this error shows up the application was not build correctly.',
    'O2M-INCLOB':
        'Expected "$refType", got "$type": $objects\n' +
        'If this is an IMPLODED OBJECT explode it first',
    'O2M-CBAS1': 'Value for itemprop "$itemprop" should be type "$type", Value: $val',
    'O2M-CBAS2': 'Unexpected object as value for itemprop "$itemprop": ", Value: $val',
    'O2M-CBAS3': 'Property "$itemprop" is not a valid hash: "$val"',
    'O2M-CBAS4': 'Property "$itemprop" value "$val" does not match RegExp $regexp',
    'SB-NO-INIT': 'Storage not initialized',
    'SB-INIT1': 'Required parameter "directory" is missing',
    'SB-INIT2': 'The first parameter is not a hash',
    'SB-INIT3': 'Instance with ID hash $hash does not exist',
    'SB-INIIT11': 'Upgrade of database "$dbName" blocked by open connections',
    'SB-INIIT12': 'Error opening database "$dbNme"',
    'SB-INIIT13': 'Opening of database "$dbName" aborted',
    'SB-READ1': 'No filename given',
    'SB-READ2': 'File not found: $filename [$type]',
    'SB-READ11': 'Requested file is not a string, filename: $filename',
    'SB-WRITE1': 'No contents given',
    'SB-WRITE2': 'No filename given',
    'SB-WRITEM1': 'No contents given',
    'SB-WRITEM2': 'No filename given',
    'SB-WRITEM3':
        'Appending to files only supported for version-map and for reverse-map (not for "$type")',
    'SB-APPEND1': 'No contents given',
    'SB-APPEND2': 'No filename given',
    'SB-APPEND3':
        'Appending to files only supported for version-map and for reverse-map (found "$type")',
    'SB-GETN1': 'No filename given',
    'SB-GETN2': 'File not found: $filename [objects]',
    'SB-EXISTS': 'No filename given',
    'SB-STORE': 'String undefined or it has zero length',
    'SB-STUV': 'Not implemented',

    'SBD-DEL1': 'No filename given [$type]',

    'SST-MV1': 'File name is missing (old, new, or both); old: $oldName, new: $newName',
    'SST-MV2': 'File not found: $filename [tmp]',
    'SST-MV3': 'File not found: $filename [tmp]',
    'SST-MV7':
        'The target of the move already exists and is not a regular file while trying to' +
        ' move $old to $new',
    'SST-CR1': 'No filename given',
    'SST-CR2': 'Only one event listener allowed',
    'SST-CR3': 'File not found: $filename [objects]',
    'SST-CR5': 'Stream canceled',
    'SST-CR6': 'Cancel streams',
    'SST-CW2':
        'Received string chunk with encoding=undefined: Use "utf8" encoding for UTF-8 streams' +
        ' and "base64" for binary streams if chunks are strings',
    'SST-CW3':
        'Writing to binary file with encoding="$encoding": Use _no_ encoding (undefined) if' +
        ' chunks are ArrayBuffers',
    'SST-CAN': 'Write stream was canceled',
    'SST-EMIT1': 'Requesting UTF-8 file $hash with encoding="$encoding": Use "utf8" instead',
    'SST-EMIT2':
        'Requesting binary file $hash with encoding="utf8": Use "base64" or no encoding instead',
    'SST-ENDED': 'Stream already ended',
    'SST-END1': 'No data was received, no file was created',
    'SST-WTYPE': 'First chunk was $typeofFirstChunk but new chunk is $typeofData',

    'ML-RN': 'Core module with name $module not in switch case statment.',

    'CR-RS1': 'Maximum length is 65,536, but we got $length',

    'WSP-ESV': 'Key "$key" value $value ("$typeofValue") is not allowed',
    'WSP-CRWS1': 'Mandatory parameter "WriteStorage" is missing',
    'WSP-CRWS2': 'There are no services for channel $channel',
    'WSP-CRWS3': 'There are no services for channel $channel',
    'WSP-CRWS4': 'There are no services for channel $channel',
    'WSP-SN1': 'Websocket has not been created yet (undefined)',
    'WSP-SN2': 'Connection is not open',
    'WSP-SN3': '"type" must be a number > 0 but is $type ($typeofType)',
    'WSP-CL': 'Websocket has not been created yet (undefined)',
    'WSP-CTO': 'Connection timeout',
    'WSP-ONCL': '$reason',
    'WSP-ERR': 'Unspecified error',

    'UPR-TO': 'Timeout: $txt'
} as const;

export type ERROR_CODES = keyof typeof ERRORS;

/**
 * All properties of the given error object are copied to the new Error object. There is special
 * treatment for a `stack` property, which is inserted in front of the new stack trace (string)
 * separated by a newline, and if there is a property `message` it is _appended_ at the end of
 * the `message` property of the new Error object, separated by a newline as well.
 *
 * The optional 2nd parameter object can be used to set the `name` property of the Error object.
 * We use this for "FileNotFoundError" errors. Since we do not subclass Error but use the `name`
 * property as an "instanceof" check this is a convenient method for setting the name.
 *
 * We only create `Error` objects. Different "class" types of errors can be differentiated by
 * the `name` property alone.
 * @static
 * @param {string} code - A code used to look up a message string template, or a default message
 * if the code is an empty string.
 * @param {(object|null)} [additionalProps] - An object whose _own(!)_ properties are copied onto
 * the new Error object. If the template string contains variables (names that start with a "$")
 * this object's properties are used to replace them. The property must be the exact same name
 * as the variable (minus the variable's leading "$"). If the property points to an object it is
 * stringified before it is placed in the message string.
 * @returns {Error}
 */
export function createError(
    code: ERROR_CODES | string,
    additionalProps?: Readonly<Record<string, any>> | null
): Error {
    // if (!/^[A-Z]{2,3}-[A-Z0-9]{1,8}$/.test(code)) {
    //     throw new Error(`Invalid error code "${code}"`);
    // }

    const err = new Error();

    if (isObject(additionalProps)) {
        if (additionalProps.stack) {
            Object.assign(err, additionalProps, {
                stack: `Original stack: ${additionalProps.stack}\nNew stack: ${err.stack}`
            });
        } else {
            Object.assign(err, additionalProps);
        }
    }

    const txt = ERRORS[code as ERROR_CODES] === undefined ? 'Error' : ERRORS[code as ERROR_CODES];

    if (isObject(additionalProps)) {
        err.message = `${code}: ${txt.replace(/\$([A-Za-z_0-9]+)/g, ($item, item) =>
            isObject(additionalProps[item])
                ? stringify(additionalProps[item])
                : additionalProps[item] || $item
        )}`;

        if (additionalProps.message) {
            err.message += '\nOriginal message: ' + additionalProps.message;
        }
    } else {
        err.message = `${code}: ${txt}`;
    }

    return err;
}
