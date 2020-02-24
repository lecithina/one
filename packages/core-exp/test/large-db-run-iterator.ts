/* eslint-disable no-console, arrow-parens, no-await-in-loop */

/*
 * If you want to adjust the directory you will have to do it here and in chumSyncTestBob
 * Conf.NAME.initialDataObj.directory
 */

import {Person, SHA256IdHash} from '@OneCoreTypes';

import {start as startLogger} from '../lib/logger';
import {iterateGraphFromObject} from '../lib/object-graph-iterator';
import {getAllEntries} from '../lib/reverse-map-query';
import {CONFIGURATION} from './_chum-sync-common';
import {init, objWithNumberValuesToReadableStr} from './_helpers';
import {calculateIdHashOfObj} from '../lib/util/object';
import {closeInstance} from '../lib/instance';

// const MessageBus = createMessageBus('test:chum-sync-alice');

// startLogger({includeInstanceName: true, types: ['log', 'alert', 'error']});
startLogger({includeInstanceName: true, types: ['alert', 'error']});

let reportInterval: undefined | NodeJS.Timeout;

async function iteratorTest(dir: string): Promise<void> {
    await init({
        email: CONFIGURATION.alice.initialDataObj.email,
        name: CONFIGURATION.alice.initialDataObj.instanceName,
        dbKey: dir,
        deleteDb: false,
        initiallyEnabledReverseMapTypes: []
    });

    const bobId = await calculateIdHashOfObj(CONFIGURATION.bob.person);

    const accessObjs = await getAllEntries(bobId, true, 'Access');
    const mutAccessObjs = await getAllEntries(bobId, true, 'AccessMutable');
    // const idAccessObjs = await getAllEntries(bobId, true, 'IdAccess');

    console.log('ACCESS:', accessObjs);
    console.log('ACCESSMUTABLE:', mutAccessObjs);

    // reportInterval = setInterval(() => {
    //     console.log('ALICE: ', objWithNumberValuesToReadableStr(process.memoryUsage()));
    // }, 1000);
    //
    // await iterateGraphFromObject(rootHash, ({hash, links, path, hashesForIdReferences}) => {}, {
    //     topDown: false,
    //     idObjectsLatestOnly: false
    // });
    //
    // clearInterval(reportInterval);

    // const seqTopDown: Array<[SHA256Hash, Array<undefined | string>, SHA256Hash[]]> = [];
    //
    // const status2 = await iterateGraphFromObject(
    //     rootHash,
    //     ({hash, path, hashesForIdReferences}) => {
    //         seqTopDown.push([hash, path.map(h => getName(h)), hashesForIdReferences]);
    //     },
    //     {
    //         topDown: true,
    //         idObjectsLatestOnly: false
    //     }
    // );
    //
    // expect(status2).to.be.true;

    closeInstance();
}

async function run(): Promise<void> {
    await iteratorTest(CONFIGURATION.alice.initialDataObj.directory + '-large-deep');
    await iteratorTest(CONFIGURATION.alice.initialDataObj.directory + '-large-shallow');
}

run()
    .then(console.log)
    .catch(err => {
        if (reportInterval !== undefined) {
            clearInterval(reportInterval);
        }

        console.error(err);
    });
