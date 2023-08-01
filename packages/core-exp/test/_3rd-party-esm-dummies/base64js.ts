/* eslint-disable no-restricted-syntax */

// @ts-expect-error No matter what I do, I fix issues with "base64js" being somehow wrong, but
// the next day there is an error again. This is just for browser tests anyway, not for working
// with the code.
const {fromByteArray, toByteArray} = globalThis.base64js;

export {fromByteArray, toByteArray};
// @ts-expect-error Same as above
export default globalThis.base64js;
