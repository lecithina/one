/**
 * Calculate maximum element of array
 *
 * @param {T[]} arr
 * @param {(a: T, b: T) => number} compareFn
 * @returns {T | undefined} - The maximum element, or undefined if empty
 */
export function arrayMax<T>(arr: T[], compareFn: (a: T, b: T) => number): T | undefined {
    // Could be implemented better - sorting the whole array is unnecessary
    const sorted = [...arr].sort(compareFn);
    return sorted[sorted.length - 1];
}

/**
 * Calculate minimum element of array
 *
 * @param {T[]} arr
 * @param {(a: T, b: T) => number} compareFn
 * @returns {T | undefined} - The minimum element, or undefined if empty
 */
export function arrayMin<T>(arr: T[], compareFn: (a: T, b: T) => number): T | undefined {
    // Could be implemented better - sorting the whole array is unnecessary
    const sorted = [...arr].sort(compareFn);
    return sorted[0];
}
