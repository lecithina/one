/**
 * ContactActivityCard Component
 *
 * Combines ActivityHeatmap and MilestoneTags in an expandable card showing contact activity.
 * Supports compact preview and expanded detail view.
 */

import { useMemo } from 'react';
import { Activity } from 'lucide-react';
import { ActivityHeatmap } from '../ui/activity-heatmap';
import { MilestoneTags } from '../ui/milestone-tags';
import { ExpandableSection } from '../ui/expandable-section';
import { useContactActivity } from '../../hooks/useContactActivity';
import { cn } from '../../lib/utils';

interface ContactActivityCardProps {
    profileId: string;
    compact?: boolean;
}

export function ContactActivityCard({ profileId, compact = false }: ContactActivityCardProps) {
    const { activityData, milestones, upcomingMilestones, loading, error } = useContactActivity(profileId);

    // Compute weekly averages for compact single-line preview
    // NOTE: useMemo must be called unconditionally (before any early returns)
    const weeklyAverages = useMemo(() => {
        const weeks = 12;
        const today = new Date();
        const startDate = new Date(today);
        startDate.setDate(startDate.getDate() - (weeks * 7) + 1);
        const dayOfWeek = startDate.getDay();
        startDate.setDate(startDate.getDate() - dayOfWeek);

        const averages: number[] = [];
        let maxAvg = 1;

        for (let week = 0; week < weeks; week++) {
            let weekTotal = 0;
            let daysWithData = 0;

            for (let day = 0; day < 7; day++) {
                const currentDate = new Date(startDate);
                currentDate.setDate(currentDate.getDate() + (week * 7) + day);
                const dateStr = currentDate.toISOString().split('T')[0];
                const count = activityData.get(dateStr) || 0;
                weekTotal += count;
                if (count > 0) daysWithData++;
            }

            const avg = daysWithData > 0 ? weekTotal / 7 : 0;
            averages.push(avg);
            if (avg > maxAvg) maxAvg = avg;
        }

        return { averages, maxAvg };
    }, [activityData]);

    if (loading) {
        return (
            <div className="text-xs text-muted-foreground py-2">
                Loading activity...
            </div>
        );
    }

    if (error) {
        return (
            <div className="text-xs text-destructive py-2">
                Error loading activity: {error}
            </div>
        );
    }

    // If compact mode, show single-line weekly average preview
    if (compact) {
        const { averages, maxAvg } = weeklyAverages;

        const getIntensityClass = (value: number): string => {
            if (value === 0) return 'bg-muted';
            const ratio = value / maxAvg;
            if (ratio <= 0.25) return 'bg-chart-1/25';
            if (ratio <= 0.5) return 'bg-chart-1/50';
            if (ratio <= 0.75) return 'bg-chart-1/75';
            return 'bg-chart-1';
        };

        return (
            <div className="flex gap-px">
                {averages.map((avg, i) => (
                    <div
                        key={i}
                        className={cn('w-1.5 h-3 rounded-sm', getIntensityClass(avg))}
                    />
                ))}
            </div>
        );
    }

    // Full expandable section
    return (
        <ExpandableSection
            label="Activity"
            icon={<Activity className="h-3 w-3" />}
            defaultExpanded={false}
        >
            <div className="space-y-4 py-2">
                {/* Full heatmap */}
                <ActivityHeatmap
                    activityData={activityData}
                    milestones={milestones}
                    weeks={20}
                    cellSize={8}
                    compact={false}
                />

                {/* Upcoming milestones */}
                {upcomingMilestones.length > 0 && (
                    <div>
                        <div className="text-xs font-medium text-muted-foreground mb-2">
                            Upcoming Milestones
                        </div>
                        <MilestoneTags
                            milestones={upcomingMilestones}
                            limit={5}
                        />
                    </div>
                )}
            </div>
        </ExpandableSection>
    );
}

export default ContactActivityCard;
