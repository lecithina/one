/* eslint-disable no-restricted-syntax,no-var */
// noinspection ES6ConvertVarToLetConst

declare global {
    var base64js: typeof import('base64-js');
}

const {fromByteArray, toByteArray} = globalThis.base64js;

export {fromByteArray, toByteArray};
export default globalThis.base64js;
