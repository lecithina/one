import type {ActiveVisitsTask, TaskDone, VisitData} from './types.js';

export default interface StudyCommonInterface<
    VisitNamesType extends string,
    CategoriesType extends string
> {
    getName(): string;
    onUpdated(callback: () => void): void;
    resetStudy(): void;
    isStudyStarted(): boolean;
    isStudyComplete(): boolean;
    getStudyStartTask(): ActiveVisitsTask<VisitNamesType, CategoriesType> | undefined;
    getActiveVisitsNames(): VisitNamesType[] | undefined;
    getActiveVisitsCategories(): CategoriesType[] | undefined;
    getActiveVisitsTasks(completed?: boolean): ActiveVisitsTask<VisitNamesType, CategoriesType>[];
    getNextVisitNames(): VisitNamesType[] | undefined;
    getVisitNames(): VisitNamesType[];
    getProperties(visitName: VisitNamesType): VisitData<CategoriesType>;
    getTasksDone(forVisits?: VisitNamesType[]): TaskDone<VisitNamesType, CategoriesType>[];
    wasIcsGenerated(): boolean;
    setIcsGenerated(): Promise<void>;
    getAllQuestionnaireUrls(): Array<string>;
}
