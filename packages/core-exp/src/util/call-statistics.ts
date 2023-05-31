const statistics = new Map<
    string,
    {count: number; functionName: string; types: Map<string, number>}
>();
let enabled = false;
let total = 0;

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

export function printStatistics(): void {
    // eslint-disable-next-line no-console
    console.log(`###### STATISTICS (total: ${total}) ######`);

    const data = [...statistics.entries()];
    data.sort((a, b) => b[1].count - a[1].count);

    // #### Build function based call statistic ####

    const functionMap = new Map<string, number>();

    for (const [_callStack, stats] of data) {
        functionMap.set(stats.functionName, (functionMap.get(stats.functionName) || 0) + 1);
    }

    for (const [functionName, count] of functionMap) {
        // eslint-disable-next-line no-console
        console.log(`  ${functionName.padEnd(20, ' ')}: ${count}`);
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

export function resetStatistics(): void {
    statistics.clear();
    total = 0;
}

export function enableStatistics(): void {
    enabled = true;
}

export function disableStatistics(): void {
    enabled = false;
}

export function areStatisticsEnabled(): boolean {
    return enabled;
}
