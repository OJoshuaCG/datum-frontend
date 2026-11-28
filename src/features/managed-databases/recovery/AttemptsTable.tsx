import { useMemo } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import { Badge, DataTable, EmptyState, VersionLabel } from '@/components/ui'
import type { RecoveryAttempt } from '@/lib/contracts'
import { formatUtcDateTime } from '@/lib/utils'
import {
  annotateAttempts,
  describeAttemptChange,
  describeAttemptOutcome,
  type AnnotatedAttempt,
} from './recovery-attempts'

/** Primeros caracteres del checksum: alcanza para reconocer si dos intentos corrieron el mismo SQL. */
const SHORT_CHECKSUM = 8

/** Intentos y acciones. El orden (más reciente primero) es información del backend: no se ordena. */
export function AttemptsTable({
  attempts,
  showHeading = true,
}: {
  attempts: RecoveryAttempt[]
  /** `false` cuando la pestaña que lo contiene ya lleva ese título. */
  showHeading?: boolean
}) {
  const rows = useMemo(() => annotateAttempts(attempts), [attempts])
  const columns = useMemo<ColumnDef<AnnotatedAttempt>[]>(
    () => [
      {
        id: 'at',
        header: 'Cuándo',
        enableSorting: false,
        cell: ({ row }) => (
          <span className="whitespace-nowrap">{formatUtcDateTime(row.original.attempt.at)}</span>
        ),
      },
      {
        id: 'actor',
        header: 'Quién',
        enableSorting: false,
        cell: ({ row }) => row.original.attempt.actor_username ?? 'No registrado',
      },
      {
        id: 'version',
        header: 'Versión',
        enableSorting: false,
        cell: ({ row }) => (
          <VersionLabel
            version={row.original.attempt.version}
            name={row.original.attempt.version_name}
          />
        ),
      },
      {
        id: 'checksum',
        header: 'SQL (checksum)',
        enableSorting: false,
        cell: ({ row }) => {
          const checksum = row.original.attempt.applied_checksum
          return checksum ? (
            <code className="font-mono text-xs">{checksum.slice(0, SHORT_CHECKSUM)}</code>
          ) : (
            <span className="text-muted-foreground">—</span>
          )
        },
      },
      {
        id: 'result',
        header: 'Resultado',
        enableSorting: false,
        cell: ({ row }) => (
          <Badge tone={row.original.attempt.status === 'failed' ? 'error' : 'success'}>
            {describeAttemptOutcome(row.original.attempt)}
          </Badge>
        ),
      },
      {
        id: 'change',
        header: 'Qué cambió',
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {describeAttemptChange(row.original)}
          </span>
        ),
      },
    ],
    [],
  )

  return (
    <section className="flex flex-col gap-2" aria-labelledby="recovery-attempts-title">
      <h3
        id="recovery-attempts-title"
        className={showHeading ? 'text-sm font-semibold text-foreground' : 'sr-only'}
      >
        Intentos y acciones
      </h3>
      <DataTable
        data={rows}
        columns={columns}
        enableGlobalFilter={false}
        getRowId={(row) => String(row.attempt.id)}
        emptyState={
          <EmptyState
            title="Sin intentos registrados"
            description="El historial de esta base no tiene eventos todavía."
          />
        }
      />
    </section>
  )
}
