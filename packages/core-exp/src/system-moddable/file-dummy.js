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

export const File: typeof moddable$File = ({}: any);

export const Iterator: typeof moddable$Iterator = ({}: any);

export const System: typeof moddable$System = ({}: any);

export default {File, Iterator, System};
