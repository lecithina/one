const statistics = new Map<string, {count: number; types: Set<string>}>();
let enabled = false;
let total = 0;

export function logCall(type?: string): void {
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
        .filter((elem, index, arr) => {
            if (index === 0) {
                return true;
            }

            return arr[index - 1] !== elem;
        })
        .map(elem => {
            const index = elem.indexOf('Promise.all');

            if (index > -1) {
                return elem.slice(0, index + 11);
            } else {
                return elem;
            }
        })
        .join('\n');

    const entry = statistics.get(callStackWithoutDuplictes);

    if (entry === undefined) {
        statistics.set(callStackWithoutDuplictes, {
            count: 1,
            types: new Set(type === undefined ? [] : [type])
        });
    } else {
        ++entry.count;
    }

    ++total;
}

export function printStatistics(): void {
    // eslint-disable-next-line no-console
    console.log(`###### STATISTICS (total: ${total}) ######`);

    const data = [...statistics.entries()];
    data.sort((a, b) => b[1].count - a[1].count);

    for (const [callStack, stats] of data) {
        // eslint-disable-next-line no-console
        console.log(`-> ${callStack.trimStart().slice(3)}`, stats);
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
