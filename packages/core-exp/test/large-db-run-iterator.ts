/* eslint-disable no-console, arrow-parens, no-await-in-loop */

/*
 * If you want to adjust the directory you will have to do it here and in chumSyncTestBob
 * Conf.NAME.initialDataObj.directory
 */

import {start as startLogger} from '../lib/logger';
import {iterateGraphFromObject} from '../lib/object-graph-iterator';
import {getAllValues} from '../lib/reverse-map-query';
import {CONFIGURATION} from './_chum-sync-common';
import {init, humanReadablyByteCount, objWithNumberValuesToReadableStr} from './_helpers';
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

    const accessObjHashes = [
        ...(await getAllValues(bobId, true, 'Access')),
        ...(await getAllValues(bobId, true, 'AccessMutable'))
    ].map(entry => entry.toHash);

    // const idAccessObjs = await getAllValues(bobId, true, 'IdAccess');

    let count = 0;
    let maxRSS = 0;
    let maxHeapUsed = 0;
    let maxHeapTotal = 0;

    reportInterval = setInterval(() => {
        // Memory explained: https://stackoverflow.com/a/38049633/544779
        const mem = objWithNumberValuesToReadableStr(process.memoryUsage());
        console.log(`Current tree #${count}, ${mem}`);
    }, 1000);

    console.log(`\nBottom-up, nr. trees: ${accessObjHashes.length}\n`);

    for (const accessObjHash of accessObjHashes) {
        count += 1;
        await iterateGraphFromObject(
            accessObjHash,
            ({hash, links, path, hashesForIdReferences}) => {
                const {rss, heapUsed, heapTotal} = process.memoryUsage();

                if (rss > maxRSS) {
                    maxRSS = rss;
                }

                if (heapUsed > maxHeapUsed) {
                    maxHeapUsed = heapUsed;
                }

                if (heapTotal > maxHeapTotal) {
                    maxHeapTotal = heapTotal;
                }
            },
            {
                topDown: false,
                idObjectsLatestOnly: false
            }
        );
    }

    console.log(
        `\nBottom-up, max RSS ${humanReadablyByteCount(maxRSS)}, heapUsed ${humanReadablyByteCount(
            maxHeapUsed
        )}, heapTotal ${humanReadablyByteCount(maxHeapTotal)}`
    );

    count = 0;
    maxRSS = 0;
    maxHeapUsed = 0;
    maxHeapTotal = 0;

    console.log(`\nTop-down, nr. trees: ${accessObjHashes.length}\n`);

    for (const accessObjHash of accessObjHashes) {
        count += 1;
        await iterateGraphFromObject(
            accessObjHash,
            ({hash, links, path, hashesForIdReferences}) => {
                const {rss, heapUsed, heapTotal} = process.memoryUsage();

                if (rss > maxRSS) {
                    maxRSS = rss;
                }

                if (heapUsed > maxHeapUsed) {
                    maxHeapUsed = heapUsed;
                }

                if (heapTotal > maxHeapTotal) {
                    maxHeapTotal = heapTotal;
                }
            },
            {
                topDown: true,
                idObjectsLatestOnly: false
            }
        );
    }

    console.log(
        `\nTop-down, max RSS ${humanReadablyByteCount(maxRSS)}, heapUsed ${humanReadablyByteCount(
            maxHeapUsed
        )}, heapTotal ${humanReadablyByteCount(maxHeapTotal)}`
    );

    clearInterval(reportInterval);
    closeInstance();
}

async function run(): Promise<void> {
    await iteratorTest(CONFIGURATION.alice.initialDataObj.directory + '-large-deep');
    // await iteratorTest(CONFIGURATION.alice.initialDataObj.directory + '-large-shallow');
}

run()
    .then(console.log)
    .catch(err => {
        if (reportInterval !== undefined) {
            clearInterval(reportInterval);
        }

        console.error(err);
    });
