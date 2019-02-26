// @flow

/**
 * DUMMY MODULE
 *
 * This is for Flow which complains about the missing module when it checks the RN code, which
 * during ONE development is not needed so it is not installed. This module is configured as
 * "react-native" module replacement in .flowconfig
 * @private
 * @module
 */

/* eslint-disable no-restricted-syntax */

export const Digest: typeof moddable$Digest = ({}: any);

export class GHASH {}

export class BlockCipher {}

export class StreamCipher {}

export class Mode {}

export default {Digest, BlockCipher, Mode, StreamCipher, GHASH};
