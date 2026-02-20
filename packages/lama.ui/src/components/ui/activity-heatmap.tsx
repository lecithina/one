import { useMemo } from 'react';
import { Cake, Heart, Handshake, Star } from 'lucide-react';
import { cn } from '../../lib/utils';

interface ContactMilestone {
    milestoneType: 'birthday' | 'anniversary' | 'first_met' | 'custom';
    date: string;
    label: string;
    linkedPersonId?: string;
    recurring: boolean;
}

interface ActivityHeatmapProps {
    activityData: Map<string, number>;
    milestones?: ContactMilestone[];
    weeks?: number;
    cellSize?: number;
    compact?: boolean;
    onDayClick?: (date: string, count: number) => void;
    onMilestoneClick?: (milestone: ContactMilestone) => void;
}

const DAYS_OF_WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const getMilestoneIcon = (type: string) => {
    switch (type) {
        case 'birthday': return Cake;
        case 'anniversary': return Heart;
        case 'first_met': return Handshake;
        default: return Star;
    }
};

const getIntensityClass = (count: number, max: number): string => {
    if (count === 0) return 'bg-muted';
    const ratio = count / max;
    if (ratio <= 0.25) return 'bg-chart-1/25';
    if (ratio <= 0.5) return 'bg-chart-1/50';
    if (ratio <= 0.75) return 'bg-chart-1/75';
    return 'bg-chart-1';
};

export function ActivityHeatmap({
    activityData,
    milestones = [],
    weeks = 52,
    cellSize = 10,
    compact = false,
    onDayClick,
    onMilestoneClick
}: ActivityHeatmapProps) {
    const { grid, maxCount, monthLabels } = useMemo(() => {
        const today = new Date();
        const startDate = new Date(today);
        startDate.setDate(startDate.getDate() - (weeks * 7) + 1);

        // Align to Sunday
        const dayOfWeek = startDate.getDay();
        startDate.setDate(startDate.getDate() - dayOfWeek);

        const grid: { date: string; count: number; milestone?: ContactMilestone }[][] = [];
        const monthLabels: { month: string; weekIndex: number }[] = [];
        let maxCount = 1;
        let lastMonth = -1;

        for (let week = 0; week < weeks; week++) {
            const weekData: { date: string; count: number; milestone?: ContactMilestone }[] = [];

            for (let day = 0; day < 7; day++) {
                const currentDate = new Date(startDate);
                currentDate.setDate(currentDate.getDate() + (week * 7) + day);

                const dateStr = currentDate.toISOString().split('T')[0];
                const count = activityData.get(dateStr) || 0;

                if (count > maxCount) maxCount = count;

                // Check for milestone on this date
                const milestone = milestones.find(m => {
                    if (m.recurring && m.date.startsWith('--')) {
                        const [, month, mDay] = m.date.split('-').map(Number);
                        return currentDate.getMonth() + 1 === month && currentDate.getDate() === mDay;
                    }
                    return m.date === dateStr;
                });

                weekData.push({ date: dateStr, count, milestone });

                // Track month changes for labels
                const currentMonth = currentDate.getMonth();
                if (currentMonth !== lastMonth && day === 0) {
                    monthLabels.push({ month: MONTHS[currentMonth], weekIndex: week });
                    lastMonth = currentMonth;
                }
            }

            grid.push(weekData);
        }

        return { grid, maxCount, monthLabels };
    }, [activityData, milestones, weeks]);

    const gap = compact ? 1 : 2;
    const labelWidth = compact ? 0 : 24;
    const headerHeight = compact ? 0 : 16;

    return (
        <div className="flex flex-col w-full">
            {/* Month labels row - uses same flex structure as grid */}
            {!compact && (
                <div className="flex w-full" style={{ height: headerHeight }}>
                    <div style={{ width: labelWidth, flexShrink: 0 }} />
                    <div className="flex flex-1 justify-between" style={{ gap }}>
                        {grid.map((_, weekIndex) => {
                            const monthLabel = monthLabels.find(m => m.weekIndex === weekIndex);
                            return (
                                <div key={weekIndex} style={{ width: cellSize }} className="text-xs text-muted-foreground">
                                    {monthLabel?.month || ''}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            <div className="flex w-full">
                {/* Day labels */}
                {!compact && (
                    <div className="flex flex-col" style={{ width: labelWidth }}>
                        {DAYS_OF_WEEK.map((day, i) => (
                            <div
                                key={day}
                                className="text-xs text-muted-foreground"
                                style={{
                                    height: cellSize + gap,
                                    display: i % 2 === 1 ? 'flex' : 'none',
                                    alignItems: 'center'
                                }}
                            >
                                {day}
                            </div>
                        ))}
                    </div>
                )}

                {/* Grid */}
                <div className="flex flex-1 justify-between" style={{ gap }}>
                    {grid.map((week, weekIndex) => (
                        <div key={weekIndex} className="flex flex-col" style={{ gap }}>
                            {week.map((day) => {
                                const Icon = day.milestone ? getMilestoneIcon(day.milestone.milestoneType) : null;

                                return (
                                    <div
                                        key={day.date}
                                        className={cn(
                                            'rounded-sm relative cursor-pointer transition-colors hover:ring-1 hover:ring-foreground/20',
                                            getIntensityClass(day.count, maxCount)
                                        )}
                                        style={{ width: cellSize, height: cellSize }}
                                        onClick={() => {
                                            if (day.milestone && onMilestoneClick) {
                                                onMilestoneClick(day.milestone);
                                            } else if (onDayClick) {
                                                onDayClick(day.date, day.count);
                                            }
                                        }}
                                        title={`${day.date}: ${day.count} activities${day.milestone ? ` - ${day.milestone.label}` : ''}`}
                                    >
                                        {Icon && (
                                            <Icon
                                                className="absolute text-foreground"
                                                style={{
                                                    width: cellSize * 0.6,
                                                    height: cellSize * 0.6,
                                                    top: '50%',
                                                    left: '50%',
                                                    transform: 'translate(-50%, -50%)'
                                                }}
                                            />
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}

export default ActivityHeatmap;
