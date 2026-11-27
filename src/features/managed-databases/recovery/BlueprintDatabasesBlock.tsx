import { useMemo } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import { Badge, DataTable, VersionLabel } from '@/components/ui'
import type { MigrationRecovery, RecoveryBlueprintDb } from '@/lib/contracts'
import { engineLabel } from '@/lib/utils'
import { BLUEPRINT_DB_STATE_SPEC } from './recovery-vocab'

/** Los motores del contrato son `mysql | mariadb | postgresql`; cualquier otro se muestra tal cual. */
function engineText(engine: string, version: string | null | undefined): string {
  const name =
    engine === 'mysql' || engine === 'mariadb' || engine === 'postgresql'
      ? engineLabel(engine)
      : engine
  return version ? `${name} ${version}` : name
}

/**
 * «Estado en todas las bases del blueprint»: SIEMPRE visible, sin colapsar. Dice si el fallo es de
 * esta base o de la versión (si otras ya aplicaron la misma versión, el SQL no es el problema).
 *
 * El resumen se ve siempre. La tabla depende de `databases.read`: sin él `items` llega vacío y se
 * muestra solo el resumen, sin fingir que no hay bases.
 */
export function BlueprintDatabasesBlock({ data }: { data: MigrationRecovery }) {
  const { summary, items } = data.blueprint_databases
  const currentId = data.managed_database_id

  const columns = useMemo<ColumnDef<RecoveryBlueprintDb>[]>(
    () => [
      {
        id: 'name',
        header: 'Base',
        enableSorting: false,
        cell: ({ row }) => (
          <span className="flex flex-wrap items-center gap-1.5">
            <span
              className={
                row.original.managed_database_id === currentId
                  ? 'font-semibold text-foreground'
                  : 'text-foreground'
              }
            >
              {row.original.name}
            </span>
            {row.original.managed_database_id === currentId && (
              <Badge tone="primary">esta base</Badge>
            )}
          </span>
        ),
      },
      {
        id: 'environment',
        header: 'Entorno',
        enableSorting: false,
        cell: ({ row }) => row.original.environment_slug ?? 'sin entorno',
      },
      {
        id: 'engine',
        header: 'Motor',
        enableSorting: false,
        cell: ({ row }) => engineText(row.original.engine, row.original.engine_version),
      },
      {
        id: 'version',
        header: 'Versión',
        enableSorting: false,
        cell: ({ row }) =>
          row.original.version ? (
            <VersionLabel version={row.original.version} name={row.original.version_name} />
          ) : (
            <span className="text-muted-foreground">ninguna</span>
          ),
      },
      {
        id: 'state',
        header: 'Estado',
        enableSorting: false,
        cell: ({ row }) => {
          const spec = BLUEPRINT_DB_STATE_SPEC[row.original.state]
          return <Badge tone={spec.tone}>{spec.label}</Badge>
        },
      },
    ],
    [currentId],
  )

  return (
    <section className="flex flex-col gap-2" aria-labelledby="recovery-others-title">
      <h3 id="recovery-others-title" className="text-sm font-semibold text-foreground">
        Estado en todas las bases del blueprint
      </h3>
      <p className="text-xs text-muted-foreground">
        {summary.total} {summary.total === 1 ? 'base' : 'bases'} · {summary.up_to_date} al día ·{' '}
        {summary.behind} {summary.behind === 1 ? 'atrasada' : 'atrasadas'} · {summary.never_applied}{' '}
        sin aplicar · {summary.error} con error
      </p>
      {items.length > 0 && (
        <DataTable
          data={items}
          columns={columns}
          enableGlobalFilter={false}
          getRowId={(item) => String(item.managed_database_id)}
        />
      )}
    </section>
  )
}
