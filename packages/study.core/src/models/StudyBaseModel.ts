import type StudyCommonInterface from './StudyCommonInterface.js';
import type StudyWorkflow from './StudyWorkflow.js';
import type {ActiveVisitsTask, NextTaskData, TasksDoneData, UncompletedTaskData} from './types.js';

export type StudyBaseModel = {
    init: () => Promise<void>;
    shutdown: () => Promise<void>;
    get: (
        studyName: string
    ) => (StudyWorkflow<string, string> & StudyCommonInterface<string, string>) | undefined;
    getTasksDone: () => Promise<TasksDoneData[]>;
    getStudiesInfo: (options?: {active?: boolean; exclude?: string[]; only?: string[]}) => string[];
    getNextTasksCategoriesAndDate: () => NextTaskData[] | undefined;
    getAllUncompletedTasksCategoriesAndDate: () => UncompletedTaskData[] | undefined;
    getActiveVisitsTasks: (sortByDate: boolean) => ActiveVisitsTask<string, string>[];
};
