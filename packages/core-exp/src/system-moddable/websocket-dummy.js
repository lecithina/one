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

export const Client: typeof moddable$Client = ({}: any);

export const Server: typeof moddable$Server = ({}: any);

export default {Client, Server};
