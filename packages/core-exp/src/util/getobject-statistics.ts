/**
 * @author Erik Haßlmeyer <erik@refinio.com>
 * @copyright REFINIO GmbH 2023
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

// If false, no statistics will be generated
let enabled = false;

// Statistics accumulator
// Maps from call stack string to statistic values
const statistics = new Map<
    string,
    {count: number; functionName: string; types: Map<string, number>}
>();

// Total number of getObject calls
let total = 0;

/**
 * Logs a call.
 *
 * Needs to be called by the getObject functions on each call.
 *
 * @param {string} functionName - Name of the function to log
 * @param {string} type - Type of the object that was read
 */
export function logCall(functionName: string, type?: string): void {
    if (!enabled) {
        return;
    }

    let callStack = new Error().stack;

    if (callStack === undefined) {
        callStack = '<none>';
    }

    const callStackArr = callStack.split('\n');
    callStackArr.splice(0, 2);

    const callStackWithoutDuplictes = callStackArr
        // Filter duplicates (recursive calls)
        .filter((elem, index, arr) => {
            if (index === 0) {
                return true;
            }

            return arr[index - 1] !== elem;
        })

        // Remove Promise.all indices
        .map(elem => {
            const index = elem.indexOf('Promise.all');

            if (index > -1) {
                return elem.slice(0, index + 11);
            } else {
                return elem;
            }
        })
        .join('\n');

    let entry = statistics.get(callStackWithoutDuplictes);

    if (entry === undefined) {
        entry = {
            count: 0,
            functionName,
            types: new Map(type === undefined ? [] : [[type, 1]])
        };
        statistics.set(callStackWithoutDuplictes, entry);
    }

    if (type !== undefined) {
        entry.types.set(type, (entry.types.get(type) || 0) + 1);
    }

    ++entry.count;
    ++total;
}

/**
 * Print statistics that were recorded.
 */
export function printStatistics(): void {
    // eslint-disable-next-line no-console
    console.log(`###### STATISTICS (total: ${total}) ######`);

    const data = [...statistics.entries()];
    data.sort((a, b) => b[1].count - a[1].count);

    // #### Build function based call statistic ####

    const functionMap = new Map<
        string,
        {
            callCount: number;
            callStackCount: number;
        }
    >();

    for (const [_callStack, stats] of data) {
        let e = functionMap.get(stats.functionName);

        if (e === undefined) {
            e = {
                callCount: 0,
                callStackCount: 0
            };
            functionMap.set(stats.functionName, e);
        }

        e.callCount += stats.count;
        e.callStackCount += 1;
    }

    for (const [functionName, count] of functionMap) {
        // eslint-disable-next-line no-console
        console.log(
            `  ${functionName.padEnd(20, ' ')} - calls ${count.callCount}, unique call stacks: ${
                count.callStackCount
            }`
        );
    }

    // #### Build call stacks ####

    // eslint-disable-next-line no-console
    console.log(
        `###### Call stacks (call stack count: ${data.length}, call count: ${total}) ######`
    );

    for (const [callStack, stats] of data) {
        // eslint-disable-next-line no-console
        console.log(` - ${stats.functionName}\n${callStack}`, stats.count, [
            ...stats.types.entries()
        ]);
    }

    // eslint-disable-next-line no-console
    console.log('###### STATISTICS - END ######');
}

/**
 * Reset the recorded statistics.
 */
export function resetStatistics(): void {
    statistics.clear();
    total = 0;
}

/**
 * Enables statistics recording.
 *
 * @param {boolean} e - If true enabled, if false disabled.
 */
export function enableStatistics(e = true): void {
    enabled = e;
}

/**
 * Disables statistics recording.
 *
 * @param {boolean} d - If true disabled, if false enabled.
 */
export function disableStatistics(d = true): void {
    enabled = !d;
}

/**
 * Check if statistics recording is enabled.
 *
 * @returns {boolean}
 */
export function areStatisticsEnabled(): boolean {
    return enabled;
}
