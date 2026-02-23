import type {OneObjectTypes} from '@refinio/one.core/lib/recipes.js';
import type {SHA256IdHash} from '@refinio/one.core/lib/util/type-checks.js';
import type {ObjectData} from '@refinio/one.models/lib/models/ChannelManager.js';

/**
 * Require at least one of the specified keys to be present.
 */
export type RequireAtLeastOne<T, Keys extends keyof T = keyof T> = Pick<
    T,
    Exclude<keyof T, Keys>
> & {
    [K in Keys]-?: Required<Pick<T, K>> & Partial<Pick<T, Exclude<Keys, K>>>;
}[Keys];

// must have atleast one of 'year' 'month' or 'day', but may have all at once
export type PointOfTime = RequireAtLeastOne<
    Record<'year' | 'month' | 'day', number>,
    'year' | 'month' | 'day'
>;
type ExactPointOfTime = {mode: 'exact'; time: PointOfTime};
type StartingPointOfTime = {mode: 'starting'; time: PointOfTime};
type EndingPointOfTime = {mode: 'ending'; time: PointOfTime};
type RangePointOfTime = {mode: 'range'; time: {from: PointOfTime; to: PointOfTime}};

export type StudyPointOfTime =
    | ExactPointOfTime
    | StartingPointOfTime
    | EndingPointOfTime
    | RangePointOfTime;

export type NextTaskData = {
    category: string;
    taskNames: string[];
    date: Date;
};

export type TasksDoneData = {
    taskName: string;
    category: string;
    visit: string;
    doneDate: Date;
    id: string | SHA256IdHash | undefined;
};

export type VisitProperties<VisitNamesType extends string, CategoryType extends string> = Record<
    VisitNamesType,
    VisitData<CategoryType>
>;

export type VisitTasks<CategoryType extends string> = Record<CategoryType, CategoryData>;

/**
 * Represents the common data of a visit.
 */
export type VisitData<CategoryType extends string> = {
    tasks: VisitTasks<CategoryType>;
    totalTasks: number;
    tasksCompleted: number;
    startDate: Date | undefined;
    endDate: Date | undefined;
};

export type VisitTaskData = {
    isDone: boolean;
    doneDate: Date | undefined;
    id: string | SHA256IdHash | undefined;
};

export type CategoryData = Record<string, VisitTaskData>;

export type StudyProperties<VisitNamesType extends string, CategoriesType extends string> = Record<
    VisitNamesType,
    VisitData<CategoriesType>
>;

export type ActiveVisitsTask<VisitNamesType extends string, CategoriesType extends string> = {
    taskName: string;
    isDone: boolean;
    category: CategoriesType;
    activeVisit: VisitNamesType;
    endDate: Date | undefined;
    startDate: Date | undefined;
    id: string | SHA256IdHash | undefined;
    study: string;
};

export type TaskDone<VisitNamesType extends string, CategoriesType extends string> = {
    taskName: string;
    category: CategoriesType;
    visit: VisitNamesType;
    doneDate: Date;
    id: string | SHA256IdHash | undefined;
};

export type TasKCompletedData<VisitNamesType extends string, CategoriesType extends string> = {
    visitName: VisitNamesType;
    taskName: string;
    category: CategoriesType;
    object: ObjectData<OneObjectTypes>;
};

export type DynamicQuestionnaireConditions = {
    linkId: string;
    valueCoding?: {code: string};
    item?: DynamicQuestionnaireConditions;
};

export type onQuestionnaireCondition = {
    category: 'questionnaires';
    name: string;
    conditions: DynamicQuestionnaireConditions;
};

export type CheckCondition = onQuestionnaireCondition;

export type DynamicTasks<CategoriesType extends string> = Record<
    string,
    {
        on: CheckCondition[];
        category: CategoriesType;
        dateFromAddition?: StudyPointOfTime;
    }
>;

export type UncompletedTaskData = {
    category: string;
    taskName: string;
    date: Date;
};
