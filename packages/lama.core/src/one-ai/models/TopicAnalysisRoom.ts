import type { ChannelManager } from '@refinio/one.models-exp/lib/models/index.js';
import type { Subject } from '../types/Subject.js';
import type { Keyword } from '../types/Keyword.js';

/**
 * TopicAnalysisRoom - Extension of TopicRoom for topic analysis functionality
 * Provides methods to retrieve Keywords, Subjects, and Summaries from a topic
 */

export default class TopicAnalysisRoom {
  public topicId: any;
  public channelManager: any;
  public topicModel: any;

    constructor(topicId: any, channelManager: any, topicModel?: any) {
        this.topicId = topicId;
        this.channelManager = channelManager;
        this.topicModel = topicModel;
    }

    /**
     * Get the actual channel idHash for this topic
     */
    private async getChannelIdHash(): Promise<string | null> {
        if (!this.topicModel) {
            return null;
        }
        try {
            const topic = await this.topicModel.findTopic(this.topicId);
            return topic?.channel || null;
        } catch {
            return null;
        }
    }

    /**
     * Retrieve all keywords for this topic
     * Gets all keywords from channels matching this topicId
     */
    async retrieveAllKeywords(): Promise<Keyword[]> {
        // Get the actual channel idHash - keywords are posted to topic.channel, not topicId
        const channelIdHash = await this.getChannelIdHash();
        const channelId = channelIdHash || this.topicId;  // fallback for backwards compat

        const channelInfos = await this.channelManager.getMatchingChannelInfos({
            channelId
        });

        if (!channelInfos || channelInfos.length === 0) {
            return [];
        }

        // Get all keywords from channels
        const keywords = [];
        for await (const entry of this.channelManager.multiChannelObjectIterator(channelInfos)) {
            if (entry.data && entry.data.$type$ === 'Keyword') {
                keywords.push(entry.data);
            }
        }

        keywords.sort((a, b) => {
            if (a.score !== b.score) {
                return b.score - a.score;
            }
            return b.lastSeen - a.lastSeen;
        });

        return keywords;
    }

    /**
     * Retrieve all subjects for this topic
     */
    async retrieveAllSubjects(): Promise<Subject[]> {
        // Get the actual channel idHash - subjects are posted to topic.channel, not topicId
        const channelIdHash = await this.getChannelIdHash();
        const channelId = channelIdHash || this.topicId;  // fallback for backwards compat
        console.log(`[TopicAnalysisRoom] retrieveAllSubjects: topicId=${this.topicId.substring(0, 16)}, channelIdHash=${channelIdHash?.substring(0, 16) || 'null'}, channelId=${channelId.substring(0, 16)}`);

        const channelInfos = await this.channelManager.getMatchingChannelInfos({
            channelId
        });
        console.log(`[TopicAnalysisRoom] channelInfos: ${channelInfos?.length || 0}`);

        if (!channelInfos || channelInfos.length === 0) {
            return [];
        }

        // Import calculateIdHashOfObj to compute idHash from ID properties
        const { calculateIdHashOfObj } = await import('@refinio/one.core-exp/lib/util/object.js');
        const { getObjectByIdHash } = await import('@refinio/one.core-exp/lib/storage-versioned-objects.js');

        // Collect unique subject idHashes from channel entries
        const subjectIdHashes = new Set<string>();
        let entryCount = 0;
        let subjectEntryCount = 0;

        for await (const entry of this.channelManager.multiChannelObjectIterator(channelInfos)) {
            entryCount++;
            if (entry.data && (entry.data.$type$ === 'Subject' || entry.data.$type$ === 'SubjectAssembly')) {
                subjectEntryCount++;
                const matchesTopic = entry.data.$type$ === 'Subject'
                    ? entry.data.topics?.includes(this.topicId)
                    : entry.data.sources?.some((s: any) => s.type === 'chat' && s.id === this.topicId);
                console.log(`[TopicAnalysisRoom] Subject entry: topics=${JSON.stringify(entry.data.topics?.map((t: string) => t.substring(0, 16)))}, matchesTopic=${matchesTopic}`);

                if (matchesTopic) {
                    const idHash = await calculateIdHashOfObj({
                        $type$: entry.data.$type$,
                        keywords: entry.data.keywords
                    } as any);
                    subjectIdHashes.add(idHash);
                }
            }
        }

        console.log(`[TopicAnalysisRoom] Channel scan: ${entryCount} entries, ${subjectEntryCount} subjects, ${subjectIdHashes.size} matched`);

        // Resolve latest version of each subject
        const subjects: Subject[] = [];
        for (const idHash of subjectIdHashes) {
            try {
                const result = await getObjectByIdHash(idHash as any);
                if (result?.obj) {
                    subjects.push({ ...result.obj as any, idHash });
                }
            } catch (error) {
                // Subject may have been deleted or corrupted - skip
            }
        }

        return subjects;
    }

    /**
     * Retrieve all summaries for this topic
     */
    async retrieveAllSummaries(): Promise<any> {
        // Get the actual channel idHash - summaries are posted to topic.channel, not topicId
        const channelIdHash = await this.getChannelIdHash();
        const channelId = channelIdHash || this.topicId;  // fallback for backwards compat

        const channelInfos = await this.channelManager.getMatchingChannelInfos({
            channelId
        });

        if (!channelInfos || channelInfos.length === 0) {
            return [];
        }

        const summaries = [];
        for await (const entry of this.channelManager.multiChannelObjectIterator(channelInfos)) {
            if (entry.data && entry.data.$type$ === 'Summary') {
                summaries.push(entry.data);
            }
        }

        summaries.sort((a, b) => (b.version || 0) - (a.version || 0));

        return summaries;
    }

    /**
     * Retrieve the latest summary for this topic
     */
    async retrieveLatestSummary(): Promise<any> {
        const summaries = await this.retrieveAllSummaries();
        return summaries.length > 0 ? summaries[0] : null;
    }

    /**
     * Retrieve all analysis objects (keywords, subjects, summaries) in one go
     */
    async retrieveAllAnalysisObjects(): Promise<any> {
        // Get the actual channel idHash - analysis objects are posted to topic.channel, not topicId
        const channelIdHash = await this.getChannelIdHash();
        const channelId = channelIdHash || this.topicId;  // fallback for backwards compat

        const channelInfos = await this.channelManager.getMatchingChannelInfos({
            channelId
        });

        if (!channelInfos || channelInfos.length === 0) {
            throw new Error(`No channels found for topic: ${this.topicId}`);
        }

        const keywords = [];
        const subjects = [];
        const summaries = [];

        for await (const entry of this.channelManager.multiChannelObjectIterator(channelInfos)) {
            if (!entry.data || !entry.data.$type$) continue;

            switch (entry.data.$type$) {
                case 'Keyword':
                    keywords.push(entry.data);
                    break;
                case 'Subject':
                    if (entry.data.topics?.includes(this.topicId)) {
                        subjects.push(entry.data);
                    }
                    break;
                case 'Summary':
                    summaries.push(entry.data);
                    break;
            }
        }

        summaries.sort((a, b) => (b.version || 0) - (a.version || 0));

        return {
            keywords,
            subjects,
            summaries
        };
    }
}