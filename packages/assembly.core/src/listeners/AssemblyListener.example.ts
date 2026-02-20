/**
 * AssemblyListener Usage Example
 *
 * This demonstrates how to use AssemblyListener to bridge StoryFactory and AssemblyPlan.
 * This is NOT a test file - it's a usage example for documentation.
 */

import { AssemblyListener, StoryFactory } from './AssemblyListener.js';
import { AssemblyPlan } from '../plans/AssemblyPlan.js';

/**
 * Example: Initialize AssemblyListener with StoryFactory and AssemblyPlan
 *
 * This shows the typical integration pattern where:
 * 1. You have a StoryFactory that creates Stories
 * 2. You have an AssemblyPlan that manages Assemblies
 * 3. You want Assemblies to be automatically created/updated when Stories are created
 */
export function initializeAssemblyListener(
    storyFactory: StoryFactory,
    assemblyPlan: AssemblyPlan
): AssemblyListener {
    // Create the listener
    const listener = new AssemblyListener({
        storyFactory,
        assemblyPlan
    });

    // Initialize it (starts listening to Story creation events)
    listener.init();

    console.log('AssemblyListener initialized and listening for Story creation events');

    return listener;
}

/**
 * Example: Cleanup when shutting down
 */
export function shutdownAssemblyListener(listener: AssemblyListener): void {
    listener.destroy();
    console.log('AssemblyListener stopped listening');
}

/**
 * Complete example showing the full lifecycle:
 *
 * ```typescript
 * // 1. Set up dependencies (ONE.core)
 * const oneCore = await initInstance(...);
 * const storeVersionedObject = oneCore.storeVersionedObject;
 * const getObjectByIdHash = oneCore.getObjectByIdHash;
 * const getObject = oneCore.getObject;
 *
 * // 2. Create StoryFactory
 * const storyFactory = new StoryFactory(storeVersionedObject);
 *
 * // 3. Create AssemblyPlan
 * const assemblyPlan = new AssemblyPlan({
 *     oneCore,
 *     storeVersionedObject,
 *     getObjectByIdHash,
 *     getObject
 * });
 *
 * // 4. Initialize AssemblyListener
 * const listener = initializeAssemblyListener(storyFactory, assemblyPlan);
 *
 * // 5. Now when you use StoryFactory, Assemblies are automatically handled
 * await storyFactory.recordExecution(
 *     {
 *         title: 'User Action',
 *         description: 'User created a contact',
 *         planId: 'contacts-plan',
 *         owner: userId,
 *         domain: 'identity',
 *         instanceVersion: currentInstanceVersion,
 *         supply: { ... },
 *         demand: { ... }
 *     },
 *     async () => {
 *         // Your business logic here
 *         return result;
 *     }
 * );
 * // Assembly is automatically created via listener!
 *
 * // 6. Cleanup when done
 * shutdownAssemblyListener(listener);
 * ```
 */
export const USAGE_EXAMPLE = `
See the function comments above for detailed usage examples.

Key points:
- AssemblyListener bridges StoryFactory → AssemblyPlan
- Call init() to start listening
- Call destroy() to stop listening
- Stories created by StoryFactory trigger Assembly creation
`;
