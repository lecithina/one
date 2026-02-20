import type {Recipe, VersionNode, Person} from '@refinio/one.core-exp/lib/recipes.js';
import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';

declare module '@OneObjectInterfaces' {
    export interface OneIdObjectInterfaces {
        WorkflowPlan: Pick<WorkflowPlan, 'name' | 'owner' | '$type$'>;
    }

    export interface OneVersionedObjectInterfaces {
        WorkflowPlan: WorkflowPlan;
    }
}

/**
 * A WorkflowPlan is an AI-created executable plan stored as a ONE.core object.
 *
 * Identity: name + owner — same plan name from different owners = different plans.
 * The code field contains a JS function body that receives `registry` and returns
 * an object with async methods.
 */
export interface WorkflowPlan {
    $type$: 'WorkflowPlan';
    $versionHash$?: SHA256Hash<VersionNode>;

    /** Plan name, e.g. 'workflow.onboardContact'. isId. */
    name: string;

    /** Person identity that created this plan. isId. */
    owner: SHA256IdHash<Person>;

    /**
     * JS function body. Called as `new Function('registry', code)`.
     * Must return an object with async methods, e.g.:
     *
     *   const contacts = await registry.call('one.leute', 'getContacts');
     *   return {
     *     async greetAll() { ... }
     *   };
     */
    code: string;

    /** Human-readable description of what this plan does. */
    description: string;

    /** Semantic version string, e.g. '1.0.0'. */
    version: string;

    /** Epoch ms of last update. */
    updatedAt: number;
}

export const WorkflowPlanRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'WorkflowPlan',
    rule: [
        {
            itemprop: 'name',
            itemtype: {type: 'string'},
            isId: true
        },
        {
            itemprop: 'owner',
            itemtype: {type: 'referenceToId', allowedTypes: new Set(['Person'])},
            isId: true
        },
        {
            itemprop: 'code',
            itemtype: {type: 'string'}
        },
        {
            itemprop: 'description',
            itemtype: {type: 'string'}
        },
        {
            itemprop: 'version',
            itemtype: {type: 'string'}
        },
        {
            itemprop: 'updatedAt',
            itemtype: {type: 'integer'}
        }
    ]
};

const WorkflowPlanRecipes: Recipe[] = [WorkflowPlanRecipe];
export default WorkflowPlanRecipes;
