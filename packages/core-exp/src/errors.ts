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

    'EVS-CR1': 'Function is already subscribed',
    'EVS-CR2': 'Function is not subscribed',

    'O2M-INCLOB':
        'Expected "$refType", got "$type": $objects\n' +
        'If this is an IMPLODED OBJECT explode it first',
    'O2M-CBAS1': 'Value for itemprop "$itemprop" should be type "$type", Value: $val',
    'O2M-CBAS2': 'Unexpected object as value for itemprop "$itemprop": ", Value: $val',
    'O2M-CBAS3': 'Property "$itemprop" is not a valid hash: "$val"',
    'O2M-CBAS4': 'Property "$itemprop" value "$val" does not match RegExp $regexp',
    'O2M-CVAL1': 'Mandatory property "$itemprop" missing; Rule: $rule;\nValue: $val',
    'O2M-CVAL2': 'Property "$itemprop" should not be array; Rule: $rule',
    'O2M-CVAL3': 'Property "$itemprop" should be an array; Rule: $rule}',
    'O2M-COBJ1': 'Cannot make ID object from unversioned obj. $obj',
    'O2M-COBJ2': 'Unknown properties $objProperties in $obj',
    'O2M-CONV': 'Parameter must be an object',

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

    'UFU-THROTT1': 'UNHANDLED EXCEPTION: No onError callback',

    'ULR-FNL1': 'Rule name $ruleName found twice',
    'ULR-FLR1': 'No inheritFromNamedRule (impossible to get here)',
    'ULR-FLR2': 'Link to non-existent rule "$rule"',

    'ULRU-CRM1': 'maxSize parameter $maxSize ($type) is too small or not a number',

    'UO-TFM1': 'No type detected in $microdata',
    'UO-TRACKP1': 'Access to "$key" denied: Reference to a mutable object',
    'UO-TRACKP2': 'Write access to "$key" denied',

    'UP-RETR1': 'Parameter must be a function but is $type',
    'UP-SER1': 'Expected functions as parameters',
    'UP-SERWT1': 'Expected functions as parameters',

    'UQ-DEQ': 'Queue is empty',
    'UQ-DEQN': 'Queue does not have enough elements',

    'USS-STR1': 'Object cannot be stringified because it has a circle',
    'USS-STR2': 'Function cannot be stringified: function name "$objName"',
    'USS-STR4': 'Promise, Function or Symbol are not allowed: $obj',

    'UPR-TO': 'Timeout: $txt',

    'UTC-EHASH': 'Value "$thing" is not a SHA-256 hash',
    'UTC-EREF': 'Value "$thing" is not a ONE Reference object',
    'UTC-EIDREF': 'Value "$thing" is not a ONE ReferenceToId object',
    'UTC-RRP1': 'No "Recipe" recipe',
    'UTC-RRP2': 'Cannot find the nested RecipeRule objects array in Recipe recipe',
    'UTC-ERECI1': 'Not an object but "$type"',
    'UTC-ERECI2': 'Rule #$index "isId" is set but not allowed in a nested rule',
    'UTC-ERECI3': 'Rule #$index has an unknown property $prop',
    'UTC-ERECI4': 'Rule #$index: "$prop" is missing but is not marked as optional',
    'UTC-ERECI5': 'Rule #$index: "$prop" must be $valueType but is $propType',
    'UTC-ERECI6': 'Rule #$index: "$prop" must be a Map but is $oName',
    'UTC-ERECI7': 'Rule #$index: "$prop" must be a Set but is $oName',
    'UTC-ERECI8': 'Rule #$index: mandatory "itemprop" must not contain <, > or whitespace',
    'UTC-ERECI9': '"list" must be one of undefined, $optVals but is $thingList',
    'UTC-ERECI10': '"isId" and "optional" cannot both be true since ID properties are mandatory',
    'UTC-ERECI11':
        '"hashLink" and/or "idLink" is used, but links to ONE objects - versioned' +
        ' or unversioned - must be done using the builtin "Reference" object type.\n' +
        'Rule: $thing',
    'UTC-ERECI12': 'Only one of "clobLink" or "blobLink" can be true',
    'UTC-ERECI13': 'Only one of "name" or "inheritFromNamedRule" can be used in one rule',
    'UTC-ERECI14':
        'Rule #$index: "referenceTo" must be a Set of ONE object type strings or "*",\n' +
        'but it is currently set to $ref ($oName)',
    'UTC-ERECI15':
        'Rule #$index: "idReferenceTo" must be a Set of ONE object type strings or "*",\n' +
        'but it is currently set to $ref ($refName)',
    'UTC-ERECI16':
        'Rule #$index: "blobReference" must be boolean,\n' +
        'but it is currently set to  $ref ($refName)',
    'UTC-ERECI17':
        'Rule #$index: "clobReference" must be boolean,\n' +
        'but it is currently set to  $ref ($refName)',
    'UTC-ERECI18':
        'Rule #$index: Only one of "referenceTo", "blobReference", "clobReference", ' +
        '"idReferenceTo" can be used',
    'UTC-ERECI19':
        'Rule #$index: optional "valueType" must be one of $jsTypeStrings but is $valueType',
    'UTC-ERECI20':
        'Rule #$index: when "valueType" is "object" (i.e. JSON) also setting "list" is useless: ' +
        'You get the entire array stored anyway, just as a single value (JSON); Rule: $thing',
    'UTC-ERECI21':
        'Rule #$index: "regexp" can only be used on properties with string values; Rule: $thing',
    'UTC-ERECI22': 'Rule #$index: "regexp" is not a RegExp object $thing',
    'UTC-ERECI23':
        'Rule #$index: optional "rule" must be non-empty array of RecipeRule objects; ' +
        'Property "rule": $rule',
    'UTC-ERECI24':
        'Rule #$index: "rule" can only be combined with [$allowed]; All keys: [$thingKeys]',
    'UTC-CIT1': '"$itemprop" found more than once in rules',
    'UTC-ERCP1': 'Not an object but "$type"',
    'UTC-ERCP2': 'Not a "Recipe" object but "$type"',
    'UTC-ERCP3': 'Type "$recipeName" must not be empty or contain <, > or whitespace',
    'UTC-ERCP4': 'Recipe for "$recipeName" must be array of RecipeRule',
    'UTC-AHASH': 'Expected Array<SHA256Hash>, got $thing'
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
    // if (!/^[A-Z]{2,4}-[A-Z0-9]{1,8}$/.test(code)) {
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
