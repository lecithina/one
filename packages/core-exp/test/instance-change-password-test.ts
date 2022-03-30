/*
  eslint-disable no-console,
  global-require,
  @typescript-eslint/no-var-requires,
  @typescript-eslint/no-use-before-define,
  @typescript-eslint/no-unsafe-call
 */

import {closeInstance, getInstanceIdHash} from '../lib/instance';
import {changePassword} from '../lib/instance-change-password';
import * as Logger from '../lib/logger';
import {isBrowser} from './_helpers';

import * as StorageTestInit from './_helpers';

Logger.start({includeInstanceName: true, types: ['error']});

describe('Change password of existing instance', function changePwTests() {
    const INST_OPTS = {
        email: 'test@test.com',
        secret: 'password ORIG',
        name: 'test', // Instance name
        dbKey: 'testDb', // node.js directory "test/testDb", browser DB name "testDb"
        deleteDb: true
    } as const;

    beforeEach(() => StorageTestInit.init(INST_OPTS));
    afterEach(() => StorageTestInit.remove());

    it('should change the password of existing INACTIVE instance', async function test1() {
        const instanceId = getInstanceIdHash();

        if (instanceId === undefined) {
            throw new Error('Instance ID is undefined');
        }

        closeInstance();

        await changePassword(
            {
                name: INST_OPTS.name,
                email: INST_OPTS.email,
                directory: isBrowser ? INST_OPTS.dbKey : 'test/' + INST_OPTS.dbKey,
                secret: 'password ORIG'
            },
            'password NEW'
        );
    });

    it('should change the password of existing ACTIVE instance', async function test2() {
        const instanceId = getInstanceIdHash();

        if (instanceId === undefined) {
            throw new Error('Instance ID is undefined');
        }

        await changePassword(
            {
                name: INST_OPTS.name,
                email: INST_OPTS.email,
                directory: isBrowser ? INST_OPTS.dbKey : 'test/' + INST_OPTS.dbKey,
                secret: 'password ORIG'
            },
            'password NEW'
        );
    });
});
