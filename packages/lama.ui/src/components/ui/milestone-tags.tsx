import { Cake, Heart, Handshake, Star } from 'lucide-react';
import { cn } from '../../lib/utils';

interface ContactMilestone {
    milestoneType: 'birthday' | 'anniversary' | 'first_met' | 'custom';
    date: string;
    label: string;
    linkedPersonId?: string;
    recurring: boolean;
}

interface MilestoneTagsProps {
    milestones: ContactMilestone[];
    relatedMilestones?: ContactMilestone[];
    limit?: number;
    onMilestoneClick?: (milestone: ContactMilestone) => void;
}

const getMilestoneIcon = (type: string) => {
    switch (type) {
        case 'birthday': return Cake;
        case 'anniversary': return Heart;
        case 'first_met': return Handshake;
        default: return Star;
    }
};

const formatMilestoneDate = (milestone: ContactMilestone): string => {
    const now = new Date();
    let targetDate: Date;

    if (milestone.recurring && milestone.date.startsWith('--')) {
        const [, month, day] = milestone.date.split('-').map(Number);
        targetDate = new Date(now.getFullYear(), month - 1, day);
        if (targetDate < now) {
            targetDate = new Date(now.getFullYear() + 1, month - 1, day);
        }
    } else {
        targetDate = new Date(milestone.date);
    }

    const diffDays = Math.ceil((targetDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Tomorrow';
    if (diffDays < 0) return `${Math.abs(diffDays)} days ago`;
    if (diffDays <= 7) return `in ${diffDays} days`;
    if (diffDays <= 30) return `in ${Math.ceil(diffDays / 7)} weeks`;
    return targetDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

export function MilestoneTags({
    milestones,
    relatedMilestones = [],
    limit = 3,
    onMilestoneClick
}: MilestoneTagsProps) {
    const allMilestones = [...milestones, ...relatedMilestones]
        .sort((a, b) => {
            // Sort by proximity to today
            const now = new Date();
            const getNextDate = (m: ContactMilestone) => {
                if (m.recurring && m.date.startsWith('--')) {
                    const [, month, day] = m.date.split('-').map(Number);
                    const thisYear = new Date(now.getFullYear(), month - 1, day);
                    return thisYear < now
                        ? new Date(now.getFullYear() + 1, month - 1, day)
                        : thisYear;
                }
                return new Date(m.date);
            };
            return getNextDate(a).getTime() - getNextDate(b).getTime();
        })
        .slice(0, limit);

    if (allMilestones.length === 0) return null;

    return (
        <div className="flex flex-wrap gap-2">
            {allMilestones.map((milestone, index) => {
                const Icon = getMilestoneIcon(milestone.milestoneType);
                const isRelated = relatedMilestones.includes(milestone);

                return (
                    <button
                        key={`${milestone.date}-${index}`}
                        className={cn(
                            'inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-xs',
                            'bg-muted hover:bg-muted/80 transition-colors',
                            isRelated && 'border border-dashed border-muted-foreground/30'
                        )}
                        onClick={() => onMilestoneClick?.(milestone)}
                    >
                        <Icon className="w-3 h-3" />
                        <span className="font-medium">{milestone.label}</span>
                        <span className="text-muted-foreground">{formatMilestoneDate(milestone)}</span>
                    </button>
                );
            })}
        </div>
    );
}

export default MilestoneTags;
