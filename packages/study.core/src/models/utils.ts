import * as dateFns from 'date-fns';

import type {QuestionnaireResponses} from '@refinio/one.models/lib/models/QuestionnaireModel.js';
import {
    questionnaireResponsesTypes,
    type QuestionnaireResponseItem
} from '@refinio/one.models/lib/models/QuestionnaireModel.js';
import type {OEvent} from '@refinio/one.models/lib/misc/OEvent.js';

import type StudyCommonInterface from './StudyCommonInterface.js';
import type {
    CategoryData,
    NextTaskData,
    PointOfTime,
    StudyPointOfTime,
    StudyProperties,
    VisitTaskData,
    VisitTasks,
    TaskDone,
    DynamicQuestionnaireConditions,
    CheckCondition,
    ActiveVisitsTask,
    UncompletedTaskData
} from './types.js';
import type {OneObjectTypes} from '@refinio/one.core/lib/recipes.js';
import type {OneUnversionedObjectInterfaces} from '@OneObjectInterfaces';

/**
 * Get a date range from the initial one, adding all the pointOfTime modifiers
 * @param date
 * @param studyVisitAvaliable
 */
export function getPointOfTimeRange(
    date: Date,
    studyVisitAvaliable: StudyPointOfTime
): [Date | undefined, Date | undefined] {
    switch (studyVisitAvaliable.mode) {
        case 'exact': {
            const exactDate = getPointOfTimeDate(date, studyVisitAvaliable.time);

            const start = new Date(exactDate);
            start.setHours(0, 0, 0, 0);

            const end = new Date(exactDate);
            end.setHours(23, 59, 59, 999);

            return [start, end];
        }
        case 'starting': {
            const startingDate = getPointOfTimeDate(date, studyVisitAvaliable.time);
            startingDate.setHours(0, 0, 0, 0);
            return [startingDate, undefined];
        }
        case 'ending': {
            const endingDate = getPointOfTimeDate(date, studyVisitAvaliable.time);
            endingDate.setHours(23, 59, 59, 999);
            return [undefined, endingDate];
        }
        case 'range': {
            const startDate = getPointOfTimeDate(date, studyVisitAvaliable.time.from);
            startDate.setHours(0, 0, 0, 0);
            const endDate = getPointOfTimeDate(date, studyVisitAvaliable.time.to);
            endDate.setHours(23, 59, 59, 999);
            return [startDate, endDate];
        }
        default:
            throw new Error(
                'unable to calculate date range for date: ' +
                    String(date) +
                    ' point of time: ' +
                    JSON.stringify(studyVisitAvaliable)
            );
    }
}

/**
 * Get a date from the initial one, adding all the pointOfTime modifiers
 * @param date
 * @param pointOfTime
 * @returns
 */
export function getPointOfTimeDate(date: Date, pointOfTime: PointOfTime): Date {
    let adjustedDate = new Date(date);

    if (pointOfTime.year) {
        adjustedDate = dateFns.addYears(adjustedDate, pointOfTime.year);
    }
    if (pointOfTime.month) {
        adjustedDate = dateFns.addMonths(adjustedDate, pointOfTime.month);
    }
    if (pointOfTime.day) {
        adjustedDate = dateFns.addDays(adjustedDate, pointOfTime.day);
    }

    return adjustedDate;
}

/**
 * Calculates the time until tomorrow in milliseconds.
 */
export function calculateTimeUntilTomorrow(): number {
    const currentDate = Date.now();
    return (
        (24 - dateFns.getHours(currentDate)) * 3600000 -
        dateFns.getMinutes(currentDate) * 60000 -
        dateFns.getSeconds(currentDate) * 1000
    );
}

/**
 * Used to init the timer which will update the time dependent properties of the study.
 * @param calculateTimePropertiesFn - the function provided by the study which updates the
 * internal properties.
 * @param onUpdated - the event emitter of the study.
 */
export function initTimer(
    calculateTimePropertiesFn: () => void,
    onUpdated: OEvent<() => void>
): ReturnType<typeof setTimeout> {
    const millisUntilNextDay = calculateTimeUntilTomorrow();
    return setTimeout(() => {
        calculateTimePropertiesFn();
        onUpdated.emit();
    }, millisUntilNextDay);
}

/**
 * Get combined next tasks data list from provided workflows
 * @param workflows
 * @returns
 */
export function getNextTasksData(
    workflows: StudyCommonInterface<string, string>[]
): NextTaskData[] | undefined {
    let closestDate: Date | undefined = undefined;
    let visitsCategoriesData: {category: string; taskNames: string[]}[] = [];

    for (const workflow of workflows) {
        const nextVisitNames = workflow.getNextVisitNames();
        if (!nextVisitNames) {
            continue;
        }
        for (const nextVisitName of nextVisitNames) {
            const visitProperties = workflow.getProperties(nextVisitName);
            if (!visitProperties.startDate) {
                continue;
            }

            if (!closestDate || dateFns.isBefore(visitProperties.startDate, closestDate)) {
                closestDate = visitProperties.startDate;
                visitsCategoriesData = [];
                for (const category of Object.keys(visitProperties.tasks)) {
                    const categoryProperties = visitProperties.tasks[category];
                    if (categoryProperties) {
                        visitsCategoriesData.push({
                            category,
                            taskNames: Object.keys(categoryProperties)
                        });
                    }
                }
            } else if (
                visitProperties.startDate.getDate() === closestDate.getDate() &&
                visitProperties.startDate.getMonth() === closestDate.getMonth() &&
                visitProperties.startDate.getFullYear() === closestDate.getFullYear()
            ) {
                for (const category of Object.keys(visitProperties.tasks)) {
                    const categoryIndex = visitsCategoriesData.findIndex(
                        data => data.category === category
                    );
                    if (categoryIndex > -1) {
                        visitsCategoriesData[categoryIndex].taskNames.concat(
                            Object.keys(visitProperties.tasks[category])
                        );
                    } else {
                        const categoryProperties = visitProperties.tasks[category];
                        if (categoryProperties) {
                            visitsCategoriesData.push({
                                category,
                                taskNames: Object.keys(categoryProperties)
                            });
                        }
                    }
                }
            }
        }
    }

    return closestDate && visitsCategoriesData.length > 0
        ? visitsCategoriesData.map(categoryData => ({
              ...categoryData,
              date: closestDate ? closestDate : new Date()
          }))
        : undefined;
}

/**
 * Determine if date is within fromDate and toDate
 * @param date
 * @param fromDate could be undefined, than either toDate is the limit or none if that is undefined as well
 * @param toDate  could be undefined, than either fromDate is the limit or none if that is undefined as well
 * @returns
 */
export function withinDateRange(
    date: Date,
    fromDate: Date | undefined,
    toDate: Date | undefined
): boolean {
    if (fromDate && toDate && dateFns.isAfter(date, fromDate) && dateFns.isBefore(date, toDate)) {
        return true;
    }
    if (fromDate && !toDate && dateFns.isAfter(date, fromDate)) {
        return true;
    }
    if (toDate && !fromDate && dateFns.isBefore(date, toDate)) {
        return true;
    }
    if (!fromDate && !toDate) {
        return true;
    }
    return false;
}

/**
 * Get default task data object
 * @returns
 */
export function getDefaultTaskData(): VisitTaskData {
    return {
        isDone: false,
        doneDate: undefined,
        id: undefined
    };
}

/**
 * Get default category data object for given task names
 * @param names
 * @returns
 */
export function getDefaultCategoryTaskData(names: string[]): CategoryData {
    const categoryDate: CategoryData = {};

    for (const name of names) {
        categoryDate[name] = getDefaultTaskData();
    }

    return categoryDate;
}

/**
 * Get default visit task data object for given categories and task names
 * @param structure
 * @param allCategories Optional. Must be supplied if categories structure is Partial
 * @returns
 */
export function getDefaultVisitTasksNumberAndData<CategoryType extends string>(
    structure: Partial<Record<CategoryType, string[]>>,
    allCategories?: CategoryType[]
): [VisitTasks<CategoryType>, number] {
    const visitTasksData = {} as VisitTasks<CategoryType>;
    const categories: CategoryType[] = allCategories
        ? allCategories
        : (Object.keys(structure) as CategoryType[]);
    let tasksNumber = 0;

    for (const category of categories) {
        const taskStructure = structure[category];
        if (taskStructure) {
            visitTasksData[category] = getDefaultCategoryTaskData(taskStructure);
            tasksNumber += taskStructure.length;
        } else {
            visitTasksData[category] = {};
        }
    }

    return [visitTasksData, tasksNumber];
}

/**
 * Get default visit data object for given visit names, categories and task names
 * @param structure Optional. if not provided, provide options
 * @param options
 * @param options.allVisitNames Optional. Must be supplied if visitNames structure is Partial
 * @param options.allCategories Optional. Must be supplied if categories structure is Partial
 * @returns
 */
export function getDefaultStudyProperties<
    VisitNameType extends string,
    CategoryType extends string
>(
    structure?: Partial<Record<VisitNameType, Partial<Record<CategoryType, string[]>>>>,
    options?: {
        fillMissingCategories?: CategoryType[];
        fillMisingVisitNames?: VisitNameType[];
    }
): StudyProperties<VisitNameType, CategoryType> {
    if (!structure && !options) {
        throw new Error('Can not build dynamic structure without structure or options');
    }

    const visitData = {} as StudyProperties<VisitNameType, CategoryType>;
    const visitNames: VisitNameType[] =
        options && options.fillMisingVisitNames
            ? options.fillMisingVisitNames
            : structure
              ? (Object.keys(structure) as VisitNameType[])
              : (() => {
                    throw new Error(
                        'Can not build dynamic structure without provided visitNames list'
                    );
                })();

    for (const visitName of visitNames) {
        const visitStructure = structure ? structure[visitName] : undefined;
        const [tasksData, tasksNumber] = visitStructure
            ? getDefaultVisitTasksNumberAndData(
                  visitStructure,
                  options && options.fillMissingCategories
                      ? options.fillMissingCategories
                      : undefined
              )
            : getDefaultVisitTasksNumberAndData(
                  {},
                  options && options.fillMissingCategories
                      ? options.fillMissingCategories
                      : (() => {
                            throw new Error(
                                'Can not build dynamic structure without provided categories list'
                            );
                        })()
              );
        visitData[visitName] = {
            tasks: tasksData,
            tasksCompleted: 0,
            totalTasks: tasksNumber,
            startDate: undefined,
            endDate: undefined
        };
    }

    return visitData;
}

/**
 * Get date sorted, combined tasks done data list from provided workflows
 * @param workflows
 * @returns
 */
export function getCombinedTasksDoneData(
    workflows: StudyCommonInterface<string, string>[]
): TaskDone<string, string>[] {
    let combinedTasksDone: TaskDone<string, string>[] = [];

    for (const workflow of workflows) {
        const workflowTasksDone = workflow.getTasksDone();
        combinedTasksDone = combinedTasksDone.concat(workflowTasksDone);
    }

    return combinedTasksDone.sort(function (a, b): any {
        return b.doneDate.getTime() - a.doneDate.getTime();
    });
}

export function isWithinConditions<CategoryType extends string>(
    objectData: OneObjectTypes,
    taskName: string,
    category: CategoryType,
    checkConditions: CheckCondition[]
): boolean {
    for (const checkCondition of checkConditions) {
        if (taskName === checkCondition.name && category === checkCondition.category) {
            if (
                questionnaireResponsesTypes.includes(
                    objectData.$type$ as keyof OneUnversionedObjectInterfaces
                )
            ) {
                if (category === 'questionnaires') {
                    for (const response of (objectData as QuestionnaireResponses).response) {
                        if (response.questionnaire === checkCondition.name) {
                            return checkForQuestionnaireResponseItemAnswer(
                                checkCondition.conditions,
                                response.item
                            );
                        }
                    }
                }
            }
        }
    }

    return false;
}

export function checkForQuestionnaireResponseItemAnswer(
    conditions: DynamicQuestionnaireConditions,
    answerRoot: QuestionnaireResponseItem[]
): boolean {
    const allItems = answerRoot.filter(i => i.linkId === conditions.linkId);
    if (allItems.length > 0) {
        if (conditions.item) {
            const data = findFirstQuestionnaireResponseItem(conditions.item, allItems[0]);
            if (data) {
                return checkValueCodingCode(
                    allItems[0],
                    data.endConditions.valueCoding ? data.endConditions : undefined
                );
            }
        } else {
            return checkValueCodingCode(
                allItems[0],
                conditions.valueCoding ? conditions : undefined
            );
        }
    }

    return false;
}

function checkValueCodingCode(
    item: QuestionnaireResponseItem,
    codingCondition?: DynamicQuestionnaireConditions
): boolean {
    for (const answer of item.answer) {
        if (
            codingCondition &&
            codingCondition.valueCoding &&
            answer.valueCoding &&
            answer.valueCoding.code === codingCondition.valueCoding.code
        ) {
            return true;
        }
    }

    return false;
}

function findFirstQuestionnaireResponseItem(
    conditions: DynamicQuestionnaireConditions,
    answerRoot: QuestionnaireResponseItem
): {item: QuestionnaireResponseItem; endConditions: DynamicQuestionnaireConditions} | undefined {
    if (!answerRoot.item) {
        return undefined;
    }
    const answer = answerRoot.item.filter(i => i.linkId === conditions.linkId);
    if (answer.length > 0) {
        if (conditions.item) {
            return findFirstQuestionnaireResponseItem(conditions.item, answer[0]);
        }
        return {item: answer[0], endConditions: conditions};
    } else {
        return undefined;
    }
}

export function getActiveVisitsTask(
    workflows: StudyCommonInterface<string, string>[],
    sortFn?:
        | ((
              activeVisitsTaskOne: ActiveVisitsTask<string, string>,
              activeVisitsTaskTwo: ActiveVisitsTask<string, string>
          ) => number)
        | undefined
): ActiveVisitsTask<string, string>[] {
    let activeVisitsTasks: ActiveVisitsTask<string, string>[] = [];

    for (const workflow of workflows) {
        activeVisitsTasks = activeVisitsTasks.concat(workflow.getActiveVisitsTasks(false));
    }

    if (sortFn) {
        return activeVisitsTasks.sort(sortFn);
    }

    return activeVisitsTasks;
}

export function getAllUncompletedTasksData(
    workflows: StudyCommonInterface<string, string>[]
): UncompletedTaskData[] | undefined {
    const data: UncompletedTaskData[] = [];
    const today = new Date();

    for (const workflow of workflows) {
        if (workflow.isStudyStarted()) {
            const visitNames = workflow.getVisitNames();
            for (const visitName of visitNames) {
                const visitProperties = workflow.getProperties(visitName);
                if (
                    !visitProperties.endDate ||
                    (visitProperties.endDate && dateFns.isAfter(visitProperties.endDate, today))
                ) {
                    const categories = Object.keys(visitProperties.tasks);
                    for (const category of categories) {
                        const categoryTasks = visitProperties.tasks[category];
                        const categoryTasksNames = Object.keys(categoryTasks);
                        for (const taskName of categoryTasksNames) {
                            if (!categoryTasks[taskName].isDone) {
                                data.push({
                                    date: visitProperties.startDate
                                        ? visitProperties.startDate
                                        : today,
                                    category,
                                    taskName
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    return data;
}

/**
 * Sort helper for objects containing a date property.
 * @param datePropertyName - The property name containing the Date value.
 * @param direction - Sort direction, defaults to 'desc'.
 * @returns Comparator function.
 */
export function getSorterByDate<T>(
    datePropertyName: keyof T,
    direction: 'asc' | 'desc' = 'desc'
): (one: T, two: T) => number {
    return (one: T, two: T) => {
        const dateOne: Date | undefined = one[datePropertyName] as Date | undefined;
        const dateTwo: Date | undefined = two[datePropertyName] as Date | undefined;
        if (dateOne && !dateTwo) {
            return direction === 'asc' ? 1 : -1;
        } else if (!dateOne && dateTwo) {
            return direction === 'asc' ? -1 : 1;
        } else if (!dateOne && !dateTwo) {
            return direction === 'asc' ? -1 : 1;
        } else if (dateOne && dateTwo) {
            return direction === 'asc'
                ? dateTwo.getTime() - dateOne.getTime()
                : dateOne.getTime() - dateTwo.getTime();
        }
        return 0;
    };
}
