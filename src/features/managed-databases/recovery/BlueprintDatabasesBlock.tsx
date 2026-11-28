import { useMemo, useState } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import { Badge, Button, DataTable, EmptyState, Pagination, VersionLabel } from '@/components/ui'
import type { MigrationRecovery, RecoveryBlueprintDb } from '@/lib/contracts'
import type { RecoveryBlueprintDbState } from '@/lib/contracts'
import { engineLabel } from '@/lib/utils'
import { useDebouncedValue } from '@/lib/utils/use-debounced-value'
import { useRecoveryDatabases } from '../hooks/use-db-migrations'
import { BLUEPRINT_DB_STATE_SPEC, DB_FILTER_OPTIONS } from './recovery-vocab'

/** Tamaño de página de la lista de bases: ni una tabla enorme ni pedir de a poco. */
const PAGE_SIZE = 20

/** Los motores del contrato son `mysql | mariadb | postgresql`; cualquier otro se muestra tal cual. */
function engineText(engine: string, version: string | null | undefined): string {
  const name =
    engine === 'mysql' || engine === 'mariadb' || engine === 'postgresql'
      ? engineLabel(engine)
      : engine
  return version ? `${name} ${version}` : name
}

/** Cuántas bases hay de cada estado, para los contadores de los filtros. */
function countFor(
  summary: MigrationRecovery['blueprint_databases']['summary'],
  state: RecoveryBlueprintDbState | null,
): number {
  return state === null ? summary.total : summary[state]
}

export interface BlueprintDatabasesBlockProps {
  data: MigrationRecovery
  /** Muestra el título propio; `false` cuando la pestaña que lo contiene ya lo lleva. */
  showHeading?: boolean
}

/**
 * «Estado en todas las bases del blueprint»: el resumen siempre; la lista, paginada.
 *
 * El diagnóstico trae solo el resumen y las primeras por relevancia: la lista COMPLETA se pide aparte
 * (`useRecoveryDatabases`) y por eso escala con la página, no con el parque. Con filtro por estado
 * (los contadores salen del resumen, así que se ven antes de pedir nada), búsqueda por nombre
 * amortiguada y el mismo orden de relevancia (con error primero). Este componente solo se monta
 * cuando su pestaña está abierta, que es lo que dispara la petición.
 *
 * La lista depende de `databases.read`: sin ella el diagnóstico trae `items` vacío aunque haya
 * bases, y se muestra solo el resumen, sin pedir la lista (devolvería 403) ni fingir que no hay.
 */
export function BlueprintDatabasesBlock({
  data,
  showHeading = true,
}: BlueprintDatabasesBlockProps) {
  const { summary, items } = data.blueprint_databases
  const currentId = data.managed_database_id
  const canList = summary.total === 0 || items.length > 0

  const [state, setState] = useState<RecoveryBlueprintDbState | null>(null)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const debounced = useDebouncedValue(search.trim(), 300)

  const query = useRecoveryDatabases(
    data.managed_database_id,
    { page, size: PAGE_SIZE, state: state ?? undefined, q: debounced || undefined },
    canList && summary.total > 0,
  )
  const rows = query.data?.items ?? []
  const pagination = query.data?.pagination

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
      <h3
        id="recovery-others-title"
        className={showHeading ? 'text-sm font-semibold text-foreground' : 'sr-only'}
      >
        Estado en todas las bases del blueprint
      </h3>
      <p className="text-xs text-muted-foreground">
        {summary.total} {summary.total === 1 ? 'base' : 'bases'} · {summary.up_to_date} al día ·{' '}
        {summary.behind} {summary.behind === 1 ? 'atrasada' : 'atrasadas'} · {summary.never_applied}{' '}
        sin aplicar · {summary.error} con error
      </p>

      {canList && summary.total > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Filtrar por estado" className="flex flex-wrap gap-1.5">
              {DB_FILTER_OPTIONS.map((option) => (
                <Button
                  key={option.state ?? 'all'}
                  size="sm"
                  variant={state === option.state ? 'primary' : 'outline'}
                  aria-pressed={state === option.state}
                  onClick={() => {
                    setState(option.state)
                    setPage(1)
                  }}
                >
                  {option.label} · {countFor(summary, option.state)}
                </Button>
              ))}
            </div>
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
              aria-label="Buscar base"
              placeholder="Buscar base…"
              className="min-w-44 max-w-xs flex-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-sm text-foreground"
            />
          </div>

          {query.isError ? (
            <p
              className="rounded-lg border border-error/40 bg-error/5 p-2 text-xs text-error"
              role="alert"
            >
              No se pudo cargar la lista de bases.
            </p>
          ) : (
            <DataTable
              data={rows}
              columns={columns}
              enableGlobalFilter={false}
              getRowId={(item) => String(item.managed_database_id)}
              emptyState={
                <EmptyState
                  title={query.isLoading ? 'Cargando bases…' : 'Ninguna base coincide'}
                  description={
                    query.isLoading ? undefined : 'Prueba con otro estado o con otro texto.'
                  }
                />
              }
            />
          )}

          {pagination && pagination.pages > 1 && (
            <Pagination
              page={pagination.page}
              pages={pagination.pages}
              total={pagination.total}
              size={pagination.size}
              hasNext={pagination.has_next}
              hasPrev={pagination.has_prev}
              onPageChange={setPage}
              sizeOptions={[PAGE_SIZE]}
              isFetching={query.isFetching}
            />
          )}
        </>
      )}
    </section>
  )
}
