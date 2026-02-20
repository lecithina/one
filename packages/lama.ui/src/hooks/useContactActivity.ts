/**
 * useContactActivity Hook
 *
 * Fetches contact activity data (communication events and milestones) from ContactsPlan.
 * Computes heatmap data and provides upcoming milestones.
 *
 * Platform-agnostic: Uses usePlans() to access contactActivity plan.
 */

import { useState, useEffect } from 'react';
import { usePlans } from '@refinio/ui.core';

interface ContactMilestone {
    milestoneType: 'birthday' | 'anniversary' | 'first_met' | 'custom';
    date: string;
    label: string;
    linkedPersonId?: string;
    recurring: boolean;
}

interface UseContactActivityResult {
    activityData: Map<string, number>;
    milestones: ContactMilestone[];
    upcomingMilestones: ContactMilestone[];
    loading: boolean;
    error: string | null;
}

export function useContactActivity(profileId: string | undefined): UseContactActivityResult {
    const { contactActivity } = usePlans();
    const [activityData, setActivityData] = useState<Map<string, number>>(new Map());
    const [milestones, setMilestones] = useState<ContactMilestone[]>([]);
    const [upcomingMilestones, setUpcomingMilestones] = useState<ContactMilestone[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!profileId || !contactActivity) {
            setActivityData(new Map());
            setMilestones([]);
            setUpcomingMilestones([]);
            return;
        }

        const fetchData = async () => {
            setLoading(true);
            setError(null);

            try {
                // Fetch activity summary (last year)
                const startDate = new Date();
                startDate.setFullYear(startDate.getFullYear() - 1);

                // Cast profileId - it's a branded string type (SHA256IdHash)
                const activityResult = await contactActivity.getActivitySummary(profileId as any, {
                    startDate,
                    endDate: new Date()
                });

                if (activityResult.success && activityResult.summary) {
                    setActivityData(activityResult.summary);
                }

                // Fetch milestones
                const milestonesResult = await contactActivity.getMilestones(profileId as any);
                if (milestonesResult.success && milestonesResult.milestones) {
                    setMilestones(milestonesResult.milestones);
                }

                // Fetch upcoming milestones (next 30 days)
                const upcomingResult = await contactActivity.getUpcomingMilestones(profileId as any, 30);
                if (upcomingResult.success && upcomingResult.milestones) {
                    setUpcomingMilestones(upcomingResult.milestones);
                }
            } catch (err) {
                setError((err as Error).message);
            } finally {
                setLoading(false);
            }
        };

        fetchData();
    }, [profileId, contactActivity]);

    return { activityData, milestones, upcomingMilestones, loading, error };
}

export default useContactActivity;
