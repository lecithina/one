import * as React from 'react'
import { cn } from '../../lib/utils'

export interface DataTableColumn<T> {
  key: keyof T
  label: string
  width?: string
  render?: (value: T[keyof T], row: T) => React.ReactNode
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[]
  rows: T[]
  onRowClick?: (row: T) => void
  className?: string
  getRowKey?: (row: T) => string
}

export function DataTable<T extends Record<string, unknown>>({
  columns,
  rows,
  onRowClick,
  className,
  getRowKey
}: DataTableProps<T>) {
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className="w-full text-[10px]">
        <thead>
          <tr className="border-b border-border/50">
            {columns.map((col) => (
              <th
                key={String(col.key)}
                className="text-left py-1 px-1.5 text-muted-foreground font-medium"
                style={{ width: col.width }}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIdx) => (
            <tr
              key={getRowKey?.(row) || rowIdx}
              onClick={(e) => {
                e.stopPropagation()
                onRowClick?.(row)
              }}
              className={cn(
                'border-b border-border/30 last:border-0',
                onRowClick && 'hover:bg-muted/30 cursor-pointer'
              )}
            >
              {columns.map((col) => (
                <td
                  key={String(col.key)}
                  className="py-1 px-1.5 text-muted-foreground/80"
                >
                  {col.render
                    ? col.render(row[col.key], row)
                    : String(row[col.key] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && (
        <div className="text-center py-2 text-[10px] text-muted-foreground">
          No data
        </div>
      )}
    </div>
  )
}
