import * as dateFns from 'date-fns';

import type {ObjectData} from '@refinio/one.models/lib/models/ChannelManager.js';
import type {OneObjectTypes} from '@refinio/one.core/lib/recipes.js';
import {OEvent} from '@refinio/one.models/lib/misc/OEvent.js';
import type PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';

import {withinDateRange} from './utils.js';
import type {
    CategoryData,
    StudyProperties,
    TaskDone,
    VisitData,
    ActiveVisitsTask,
    TasKCompletedData
} from './types.js';

/**
 * Represents the common parts of a study.
 */
export default class StudyWorkflow<VisitNamesType extends string, CategoriesType extends string> {
    public onTaskCompletion = new OEvent<
        (data: TasKCompletedData<VisitNamesType, CategoriesType>) => void
    >();
    public onUpdated = new OEvent<() => void>();
    private properties: StudyProperties<VisitNamesType, CategoriesType>;
    private activeVisitNames: VisitNamesType[] | undefined;
    private studyStarted: boolean;
    private studyComplete: boolean;
    private studyStartDate: Date;
    private visitNames: VisitNamesType[];
    private studyName: string;
    private settings: PropertyTreeStore;

    constructor(
        studyName: string,
        startProperties: StudyProperties<VisitNamesType, CategoriesType>,
        visitNames: VisitNamesType[],
        settings: PropertyTreeStore
    ) {
        this.studyName = studyName;
        this.studyStarted = false;
        this.activeVisitNames = undefined;
        this.studyComplete = false;
        this.studyStartDate = new Date();
        this.properties = startProperties;
        this.visitNames = visitNames;
        this.settings = settings;
    }

    // eslint-disable-next-line @typescript-eslint/require-await
    public async init(
        startProperties: StudyProperties<VisitNamesType, CategoriesType>,
        visitNames: VisitNamesType[]
    ): Promise<void> {
        this.studyStarted = false;
        this.activeVisitNames = undefined;
        this.studyComplete = false;
        this.studyStartDate = new Date();
        this.properties = startProperties;
        this.visitNames = visitNames;
    }

    public getName(): string {
        return this.studyName;
    }

    public getStartStudyDate(): Date {
        return this.studyStartDate;
    }

    /**
     * Returning the active visit of the study.
     */
    public getActiveVisitsNames(): VisitNamesType[] | undefined {
        return this.activeVisitNames;
    }

    public isStudyComplete(): boolean {
        return this.studyComplete;
    }

    public isStudyStarted(): boolean {
        return this.studyStarted;
    }

    public wasIcsGenerated(): boolean {
        return this.settings.getValue(`${this.studyName}_ics`) === 'yes';
    }

    public async setIcsGenerated(): Promise<void> {
        await this.settings.setValue(`${this.studyName}_ics`, 'yes');
    }

    public getActiveVisitsCategories(): CategoriesType[] | undefined {
        if (!this.isStudyStarted()) {
            return undefined;
        }

        const activeVisitsTasks = this.getActiveVisitsTasks();

        return activeVisitsTasks
            ? (Object.keys(activeVisitsTasks) as CategoriesType[])
            : activeVisitsTasks;
    }

    /**
     * Extract active visits task data from study properties as an array
     * @param completed Optional. Default undefined which means all active tasks data
     * @returns
     */
    public getActiveVisitsTasks(
        completed?: boolean
    ): ActiveVisitsTask<VisitNamesType, CategoriesType>[] {
        if (!this.isStudyStarted()) {
            return [];
        }

        const activeVisits = this.getActiveVisitsNames();
        if (!activeVisits) {
            return [];
        }

        // transform result into a data array
        let activeTasks: ActiveVisitsTask<VisitNamesType, CategoriesType>[] = [];

        activeVisits.forEach(visitName => {
            if (completed === undefined) {
                // if no flag for completion is set, get tasks data
                activeTasks = activeTasks.concat(
                    this.convertTasksDataIntoArray(visitName, this.properties[visitName].tasks)
                );
            } else {
                // make a deep copy of the tasks data
                // so that we can delete either completed or not completed data from result
                const tasks = JSON.parse(
                    JSON.stringify(this.properties[visitName].tasks)
                ) as Record<CategoriesType, CategoryData>;
                let category: CategoriesType;
                for (category in this.properties[visitName].tasks) {
                    for (const taskName in this.properties[visitName].tasks[category]) {
                        // determine which data should be removed, based on flag param
                        if (
                            (completed &&
                                !this.properties[visitName].tasks[category][taskName].isDone) ||
                            (!completed &&
                                this.properties[visitName].tasks[category][taskName].isDone)
                        ) {
                            delete tasks[category][taskName];
                        }
                    }
                }

                activeTasks = activeTasks.concat(this.convertTasksDataIntoArray(visitName, tasks));
            }
        });

        return activeTasks;
    }

    /**
     * Get the name of the all visits
     * @returns
     */
    getVisitNames(): VisitNamesType[] {
        return this.visitNames;
    }

    /**
     * Get the name of the upcoming visit
     * @returns
     */
    getNextVisitNames(): VisitNamesType[] | undefined {
        const today = new Date();
        let nextDate = undefined;
        const nextVisits: VisitNamesType[] = [];
        for (const visitName of this.visitNames) {
            const startDate = this.properties[visitName].startDate;
            if (
                startDate &&
                dateFns.isAfter(startDate, today) &&
                (!nextDate || dateFns.isBefore(startDate, nextDate))
            ) {
                nextDate = startDate;
                nextVisits.push(visitName);
            }
        }
        return nextDate ? nextVisits : undefined;
    }

    getProperties(visitName: VisitNamesType): VisitData<CategoriesType> {
        return this.properties[visitName];
    }

    getTasksDone(forVisits?: VisitNamesType[]): TaskDone<VisitNamesType, CategoriesType>[] {
        if (!this.isStudyStarted()) {
            return [];
        }

        const tasksDone: TaskDone<VisitNamesType, CategoriesType>[] = [];

        const visitNames = forVisits
            ? this.visitNames.filter(name => forVisits.indexOf(name) > -1)
            : this.visitNames;
        const today = new Date();

        for (const visitName of visitNames) {
            // skip future tasks
            const fromDate = this.properties[visitName].startDate;
            if (fromDate === undefined || dateFns.isAfter(today, fromDate)) {
                const categories: CategoriesType[] = Object.keys(
                    this.properties[visitName].tasks
                ) as CategoriesType[];
                let category: CategoriesType;
                for (category of categories) {
                    const taskNames: string[] = Object.keys(
                        this.properties[visitName].tasks[category]
                    );
                    for (const taskName of taskNames) {
                        const doneDate =
                            this.properties[visitName].tasks[category][taskName].doneDate;
                        if (doneDate) {
                            tasksDone.push({
                                taskName: taskName,
                                category: category,
                                visit: visitName,
                                doneDate,
                                id: this.properties[visitName].tasks[category][taskName].id
                            });
                        }
                    }
                }
            }
        }

        return tasksDone.sort(function (a, b): any {
            return b.doneDate.getTime() - a.doneDate.getTime();
        });
    }

    /**
     * Note: makes an assumption that the category name is 'questionnaires'
     * @returns
     */
    public getAllQuestionnaireUrls(): Array<string> {
        const questionnaireUrls: Set<string> = new Set([]);
        const visits: VisitNamesType[] = Object.keys(this.properties) as VisitNamesType[];

        for (const visitName of visits) {
            const categories: CategoriesType[] = Object.keys(
                this.properties[visitName].tasks
            ) as CategoriesType[];
            for (const category of categories) {
                if (category !== 'questionnaires') {
                    continue;
                }
                const questionnaireVisitUrls = Object.keys(
                    this.properties[visitName].tasks[category]
                );

                for (const questionnaireVisitUrl of questionnaireVisitUrls) {
                    questionnaireUrls.add(questionnaireVisitUrl);
                }
            }
        }

        return [...questionnaireUrls];
    }

    // ########### protected functions ############

    protected async updatePropertiesVisitsTasksCompletion(
        objectsIterator:
            | AsyncIterableIterator<ObjectData<OneObjectTypes>>
            | Iterable<ObjectData<OneObjectTypes>>,
        getTaskCategoryAndName: (data: ObjectData<OneObjectTypes>) => {
            category: CategoriesType;
            name: string;
        },
        forVisits: VisitNamesType[] | undefined = undefined
    ): Promise<StudyProperties<VisitNamesType, CategoriesType> | undefined> {
        if (!this.isStudyStarted()) {
            return undefined;
        }

        const visitNames = forVisits
            ? this.visitNames.filter(name => forVisits.indexOf(name) > -1)
            : this.visitNames;

        for await (const object of objectsIterator) {
            for (const visitName of visitNames) {
                const task = getTaskCategoryAndName(object);
                // check if it is a part of this visit
                if (
                    !Object.hasOwn(this.properties[visitName].tasks, task.category) ||
                    !Object.hasOwn(this.properties[visitName].tasks[task.category], task.name)
                ) {
                    continue;
                }

                const fromDate = this.properties[visitName].startDate;
                const toDate = this.properties[visitName].endDate;

                if (withinDateRange(object.creationTime, fromDate, toDate)) {
                    this.properties[visitName].tasks[task.category][task.name].isDone = true;
                    this.properties[visitName].tasks[task.category][task.name].doneDate =
                        object.creationTime;
                    this.properties[visitName].tasks[task.category][task.name].id = object.id;
                    this.onTaskCompletion.emit({
                        visitName,
                        taskName: task.name,
                        category: task.category,
                        object
                    });
                }
            }
        }
    }

    protected setActiveVisitNames(activeVisitNames: VisitNamesType[] | undefined): void {
        this.activeVisitNames = activeVisitNames;
    }

    protected setStartDate(startDate: Date): void {
        this.studyStartDate = startDate;
    }

    protected completeStudy(): void {
        this.studyComplete = true;
    }

    protected startStudy(options?: {startDate?: Date; activeVisits?: VisitNamesType[]}): void {
        this.studyStartDate = options && options.startDate ? options.startDate : new Date();
        this.studyStarted = true;
        if (options && options.activeVisits) {
            this.activeVisitNames = options.activeVisits;
        }
    }

    protected resetStudy(properties?: StudyProperties<VisitNamesType, CategoriesType>): void {
        this.studyComplete = false;
        this.studyStarted = false;
        if (properties) {
            this.properties = properties;
        }
    }

    protected updateActiveVisitsNames(): void {
        if (!this.isStudyStarted()) {
            return;
        }

        const activeVisits: VisitNamesType[] = [];
        const today = new Date();

        for (const visitName of this.visitNames) {
            const startDateDefined = this.properties[visitName].startDate;
            const endDateDefined = this.properties[visitName].endDate;

            if (!startDateDefined && !endDateDefined) {
                activeVisits.push(visitName);
                continue;
            }

            const isStarted = startDateDefined && dateFns.isAfter(today, startDateDefined);
            const isEnded = endDateDefined && dateFns.isAfter(today, endDateDefined);

            if (isStarted && (!endDateDefined || !isEnded)) {
                activeVisits.push(visitName);
                continue;
            }

            if (!startDateDefined && !isEnded) {
                activeVisits.push(visitName);
            }
        }

        this.setActiveVisitNames(activeVisits);
    }

    /**
     * Add more properties to the existing ones.
     * Note: overwrites are not supported!
     * @param properties
     */
    protected addProperties(properties: StudyProperties<VisitNamesType, CategoriesType>): void {
        for (const visitName of Object.keys(properties) as VisitNamesType[]) {
            if (this.properties[visitName]) {
                throw Error('Can not redeclare a visit name');
            }
            this.properties[visitName] = properties[visitName];
            this.visitNames.push(visitName);
        }
    }

    /**
     * Remove properties for visit name.
     * @param visitName
     */
    protected removeVisitProperties(visitName: VisitNamesType): void {
        delete this.properties[visitName];
        this.visitNames = this.visitNames.filter(name => name !== visitName);
    }

    protected setVisitStartDate(visitName: VisitNamesType, date: Date | undefined): void {
        this.properties[visitName].startDate = date;
    }

    protected setVisitEndDate(visitName: VisitNamesType, date: Date | undefined): void {
        this.properties[visitName].endDate = date;
    }

    protected setVisitTasksCompleted(visitName: VisitNamesType, completed: number): void {
        this.properties[visitName].tasksCompleted = completed;
    }

    protected setTaskCompletionFlagsProperties(
        visitName: VisitNamesType,
        properties: Record<CategoriesType, CategoryData>
    ): void {
        this.properties[visitName].tasks = {...this.properties[visitName], ...properties};
    }

    protected setTaskAsDone(
        visitName: VisitNamesType,
        category: CategoriesType,
        taskName: string
    ): void {
        this.properties[visitName].tasks[category][taskName].isDone = true;
    }

    protected refreshTaskCompletionNumber(): void {
        for (const visitName of this.visitNames) {
            this.setVisitTasksCompleted(
                visitName,
                Object.values(this.getProperties(visitName).tasks).filter(Boolean).length
            );
        }
    }

    protected updateStudyCompleteStatus(): void {
        let completed = true;
        const today = new Date();

        for (let visitIndex = 0; visitIndex < this.visitNames.length && completed; visitIndex++) {
            const visitName = this.visitNames[visitIndex];
            const endDate = this.properties[visitName].endDate;
            if (!endDate || dateFns.isAfter(endDate, today)) {
                const categories = Object.keys(
                    this.properties[visitName].tasks
                ) as CategoriesType[];
                for (
                    let categoryIndex = 0;
                    categoryIndex < categories.length && completed;
                    categoryIndex++
                ) {
                    const category = categories[categoryIndex];
                    const taskNames = Object.keys(this.properties[visitName].tasks[category]);
                    for (
                        let taskNameIndex = 0;
                        taskNameIndex < taskNames.length && completed;
                        taskNameIndex++
                    ) {
                        const taskName = taskNames[taskNameIndex];
                        completed = this.properties[visitName].tasks[category][taskName].isDone;
                    }
                }
            }
        }

        if (completed) {
            this.completeStudy();
        }
    }

    /**
     * Convert tasks data into an array
     * @param visitName
     * @param fromTasks
     * @returns
     */
    protected convertTasksDataIntoArray(
        visitName: VisitNamesType,
        fromTasks: Record<CategoriesType, CategoryData>
    ): ActiveVisitsTask<VisitNamesType, CategoriesType>[] {
        const tasks: ActiveVisitsTask<VisitNamesType, CategoriesType>[] = [];
        const endDate = this.properties[visitName].endDate;
        const startDate = this.properties[visitName].startDate;

        let category: CategoriesType;
        const categories = Object.keys(fromTasks) as CategoriesType[];
        for (category of categories) {
            const taskNames = Object.keys(fromTasks[category]);
            for (const taskName of taskNames) {
                tasks.push({
                    taskName,
                    category,
                    isDone: fromTasks[category][taskName].isDone,
                    activeVisit: visitName,
                    endDate,
                    startDate,
                    id: fromTasks[category][taskName].id,
                    study: this.getName()
                });
            }
        }

        return tasks;
    }

    /**
     * Note: For dynamic names (string) only
     * @param inititalVisitName
     */
    protected getNewDynamicStringForVisitName(inititalVisitName: VisitNamesType): VisitNamesType {
        let visitName: VisitNamesType = `${inititalVisitName}-0` as VisitNamesType;

        for (let i = 0; this.properties[visitName]; i++) {
            if (!this.properties[visitName]) {
                return visitName;
            } else {
                visitName = `${inititalVisitName}-${i}` as VisitNamesType;
            }
        }

        return visitName;
    }
}
