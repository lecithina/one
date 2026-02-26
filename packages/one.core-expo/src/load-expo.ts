/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2023
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @module
 */

// IMPORTANT: Set up TweetNaCl PRNG FIRST before any one.core imports that might use it
// TweetNaCl checks for PRNG on module load, so we need to register our custom PRNG
// before any encryption/signing code is imported
import tweetnacl from 'tweetnacl';
import * as expoCrypto from 'expo-crypto';

// Register custom PRNG with TweetNaCl using expo-crypto
// This MUST happen before any other one.core imports that use TweetNaCl
tweetnacl.setPRNG((x: Uint8Array, n: number): void => {
    const randomBytes = expoCrypto.getRandomBytes(n);
    x.set(randomBytes);
});

import {setPlatformForCh} from '@refinio/one.core/lib/system/crypto-helpers.js';
import {setPlatformForCs} from '@refinio/one.core/lib/system/crypto-scrypt.js';
import {setPlatformForFf} from '@refinio/one.core/lib/system/fetch-file.js';
import {setPlatformForPj} from '@refinio/one.core/lib/system/post-json.js';
import {setPlatformLoaded} from './system/platform.js';
import {setPlatformForSs} from '@refinio/one.core/lib/system/settings-store.js';
import {setPlatformForSb} from '@refinio/one.core/lib/system/storage-base.js';
import {setPlatformForSbdf} from '@refinio/one.core/lib/system/storage-base-delete-file.js';
import {setPlatformForSst} from '@refinio/one.core/lib/system/storage-streams.js';
import {setPlatformForWs} from '@refinio/one.core/lib/system/websocket.js';
import { createError } from '@refinio/one.core/lib/errors.js';


// We can just reuse the browser fetch, post, scrypt, and WS implementation
import * as CH from './system/crypto-helpers.js';
import * as CS from '@refinio/one.core/lib/system/browser/crypto-scrypt.js';
import * as FF from '@refinio/one.core/lib/system/browser/fetch-file.js';
import * as PJ from '@refinio/one.core/lib/system/browser/post-json.js';
import * as SS from './system/settings-store.js';
import * as SB from './system/storage-base.js';
import * as SBDF from './system/storage-base-delete-file.js';
import * as SST from './system/storage-streams.js';
// We can just reuse the browser WS implementation
import * as WS from '@refinio/one.core/lib/system/browser/websocket.js';

const isReactNative = typeof navigator !== 'undefined' &&
                      navigator.product === 'ReactNative';
if (isReactNative !== true) {
    throw createError('PL-SPL1', {expected: 'expo/react-native', actual: 'unknown'});
}

setPlatformForCh(CH);
setPlatformForCs(CS);
setPlatformForFf(FF);
setPlatformForPj(PJ);
setPlatformForSs(SS);
setPlatformForSb(SB);
setPlatformForSbdf(SBDF);
setPlatformForSst(SST);
setPlatformForWs(WS);

setPlatformLoaded('expo');
