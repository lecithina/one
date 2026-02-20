import { cn } from '../../lib/utils'

export interface TimelineNode {
  id: string
  label: string
  timestamp?: Date
  metadata?: Record<string, unknown>
}

export interface TimelinePath {
  id: string
  nodes: TimelineNode[]
  selected?: boolean
  color?: string
}

interface TimelineProps {
  paths: TimelinePath[]
  onNodeClick?: (node: TimelineNode, path: TimelinePath) => void
  className?: string
}

const DEFAULT_COLORS = [
  'hsl(var(--primary))',
  'hsl(var(--chart-1, 220 70% 50%))',
  'hsl(var(--chart-2, 160 60% 45%))',
  'hsl(var(--chart-3, 30 80% 55%))',
]

export function Timeline({ paths, onNodeClick, className }: TimelineProps) {
  if (paths.length === 0) {
    return (
      <div className={cn('text-[10px] text-muted-foreground text-center py-2', className)}>
        No paths
      </div>
    )
  }

  // Find max nodes across all paths for layout
  const maxNodes = Math.max(...paths.map(p => p.nodes.length))
  const pathWidth = 20
  const nodeRadius = 4
  const rowHeight = 24
  const svgWidth = paths.length * pathWidth + 40
  const svgHeight = maxNodes * rowHeight + 20

  return (
    <div className={cn('overflow-x-auto', className)}>
      <svg
        width={svgWidth}
        height={svgHeight}
        className="block"
      >
        {paths.map((path, pathIdx) => {
          const color = path.color || DEFAULT_COLORS[pathIdx % DEFAULT_COLORS.length]
          const x = pathIdx * pathWidth + pathWidth / 2 + 10
          const isSelected = path.selected

          return (
            <g key={path.id}>
              {/* Vertical line */}
              <line
                x1={x}
                y1={10}
                x2={x}
                y2={path.nodes.length * rowHeight}
                stroke={color}
                strokeWidth={isSelected ? 2 : 1}
                strokeOpacity={isSelected ? 1 : 0.4}
              />

              {/* Nodes */}
              {path.nodes.map((node, nodeIdx) => {
                const y = nodeIdx * rowHeight + rowHeight / 2 + 10

                return (
                  <g key={node.id}>
                    <circle
                      cx={x}
                      cy={y}
                      r={nodeRadius}
                      fill={isSelected ? color : 'transparent'}
                      stroke={color}
                      strokeWidth={isSelected ? 2 : 1}
                      strokeOpacity={isSelected ? 1 : 0.5}
                      className={cn(
                        'transition-all',
                        onNodeClick && 'cursor-pointer hover:r-[6]'
                      )}
                      onClick={(e) => {
                        e.stopPropagation()
                        onNodeClick?.(node, path)
                      }}
                    />
                    {/* Label for selected path */}
                    {isSelected && (
                      <text
                        x={x + nodeRadius + 6}
                        y={y + 3}
                        className="text-[9px] fill-current"
                        style={{ fill: 'hsl(var(--foreground))' }}
                      >
                        {node.label.length > 15
                          ? node.label.substring(0, 15) + '...'
                          : node.label}
                      </text>
                    )}
                  </g>
                )
              })}
            </g>
          )
        })}
      </svg>

      {/* Legend */}
      <div className="flex flex-wrap gap-2 mt-2 text-[9px]">
        {paths.map((path, idx) => {
          const color = path.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length]
          return (
            <div
              key={path.id}
              className={cn(
                'flex items-center gap-1',
                path.selected ? 'font-medium' : 'opacity-60'
              )}
            >
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: color }}
              />
              <span>{path.id}</span>
              {path.selected && <span className="text-primary">(active)</span>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
