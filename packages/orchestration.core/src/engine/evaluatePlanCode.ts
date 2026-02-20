/**
 * Evaluate a WorkflowPlan code string into a registrable plan object.
 *
 * The code is a JS function body that receives `registry` as a parameter
 * and must return an object with async methods. Example:
 *
 *   return {
 *     async myMethod(params) {
 *       const result = await registry.call('one.leute', 'getContacts');
 *       return result;
 *     }
 *   };
 *
 * @param code - JS function body string
 * @param registry - Registry reference passed into the evaluated code
 * @returns Plan object with async methods
 */
export async function evaluatePlanCode(
    code: string,
    registry: unknown
): Promise<Record<string, (...args: any[]) => Promise<any>>> {
    // Create function from code string — receives `registry` as parameter
    const factory = new Function('registry', code);

    // Execute the factory to get the plan object
    const plan = await factory(registry);

    // Validate: must be a non-null object
    if (plan === null || typeof plan !== 'object' || Array.isArray(plan)) {
        throw new Error('Plan code must return an object with methods');
    }

    // Validate: must have at least one function
    const methods = Object.keys(plan).filter(k => typeof plan[k] === 'function');
    if (methods.length === 0) {
        throw new Error('Plan code must return an object with at least one function');
    }

    return plan;
}
