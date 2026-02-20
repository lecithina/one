import { Monitor, Unplug, FileText, Cpu } from 'lucide-react'
import { ExpandableCard } from '../ui/expandable-card'
import { ExpandableSection } from '../ui/expandable-section'
import { PillCloud, type PillItem } from '../ui/pill-cloud'
import { DataTable, type DataTableColumn } from '../ui/data-table'
import type { ContextMenuConfig } from '../ui/card-context-menu'
import type { Certificate } from './ContactCard'

export interface DeviceCardProps {
  id: string
  name: string
  status: 'online' | 'offline' | 'syncing'
  isSelected?: boolean
  capabilities?: PillItem[]
  certificates?: Certificate[]
  onSelect?: (id: string) => void
  onDisconnect?: (id: string) => void
  onViewLogs?: (id: string) => void
  onViewProperties?: (id: string) => void
}

const certColumns: DataTableColumn<Certificate>[] = [
  { key: 'name', label: 'Name' },
  { key: 'issuer', label: 'Issuer' },
  { key: 'expiry', label: 'Expiry', width: '80px' },
  {
    key: 'status',
    label: 'Status',
    width: '60px',
    render: (value, row) => (
      <span
        className={
          row.status === 'valid'
            ? 'text-green-600'
            : row.status === 'expired'
            ? 'text-yellow-600'
            : 'text-red-600'
        }
      >
        {String(value)}
      </span>
    ),
  },
]

const statusColors: Record<string, string> = {
  online: 'text-green-600',
  offline: 'text-muted-foreground',
  syncing: 'text-blue-600',
}

export function DeviceCard({
  id,
  name,
  status,
  isSelected = false,
  capabilities = [],
  certificates = [],
  onSelect,
  onDisconnect,
  onViewLogs,
  onViewProperties,
}: DeviceCardProps) {
  const contextMenu: ContextMenuConfig = {
    onCopy: () => navigator.clipboard.writeText(id),
    customActions: [
      ...(onViewLogs
        ? [{ label: 'View Logs', icon: FileText, onClick: () => onViewLogs(id) }]
        : []),
      ...(onDisconnect
        ? [{ label: 'Disconnect', icon: Unplug, onClick: () => onDisconnect(id), danger: true }]
        : []),
    ],
    onProperties: onViewProperties ? () => onViewProperties(id) : undefined,
  }

  return (
    <ExpandableCard
      icon={<Monitor className="h-4 w-4 text-primary" />}
      title={name}
      isSelected={isSelected}
      onClick={() => onSelect?.(id)}
      contextMenu={contextMenu}
      rightContent={<span className={statusColors[status]}>{status}</span>}
    >
      {capabilities.length > 0 && (
        <ExpandableSection label="Capabilities" icon={<Cpu className="h-3 w-3" />}>
          <PillCloud items={capabilities} />
        </ExpandableSection>
      )}
      {certificates.length > 0 && (
        <ExpandableSection label="Certificates">
          <DataTable columns={certColumns} rows={certificates} getRowKey={(r) => r.id} />
        </ExpandableSection>
      )}
    </ExpandableCard>
  )
}
