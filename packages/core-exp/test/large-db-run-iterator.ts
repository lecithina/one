/* eslint-disable no-console, arrow-parens, no-await-in-loop */

/*
 * If you want to adjust the directory you will have to do it here and in chumSyncTestBob
 * Conf.NAME.initialDataObj.directory
 */

import {closeInstance} from '../lib/instance.js';
import {startLogger, stopLogger} from '../lib/logger.js';
import {
    ID_LINK_ITERATION,
    iterateGraphFromObjectBottomUp
} from '../lib/object-graph-bottom-up-iterator.js';
import {iterateGraphFromObjectDFS} from '../lib/object-graph-dfs-iterator.js';
import {getAllEntries} from '../lib/reverse-map-query.js';
import {calculateIdHashOfObj} from '../lib/util/object.js';

import {CONFIGURATION} from './_chum-sync-common.js';
import {humanReadablyByteCount, init, objWithNumberValuesToReadableStr} from './_helpers.js';

// const MessageBus = createMessageBus('test:chum-sync-alice');
// const MessageBus = createMessageBus('test:chum-sync-alice');

let reportInterval: undefined | NodeJS.Timeout;

async function iteratorTest(name: string): Promise<void> {
    await init({
        email: CONFIGURATION.alice.initialDataObj.email,
        name: CONFIGURATION.alice.initialDataObj.instanceName + name,
        deleteDb: false,
        initiallyEnabledReverseMapTypes: []
    });

    const bobId = await calculateIdHashOfObj(CONFIGURATION.bob.person);
    const accessObjHashes = await getAllEntries(bobId, 'Access');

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
        await iterateGraphFromObjectBottomUp(
            accessObjHash,
            () => {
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
                idLinkIteration: ID_LINK_ITERATION.NONE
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
        await iterateGraphFromObjectDFS(
            accessObjHash,
            () => {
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
                idLinkIteration: ID_LINK_ITERATION.NONE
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
    await iteratorTest('-large-deep');
    // await iteratorTest('-large-shallow');
}

// startLogger({includeInstanceName: true, types: ['log', 'alert', 'error']});
startLogger({includeInstanceName: true, types: ['alert', 'error']});

run()
    .then(console.log)
    .catch(err => {
        if (reportInterval !== undefined) {
            clearInterval(reportInterval);
        }

        console.error(err);
    })
    .finally(() => {
        stopLogger();
    });
