import { useId, useMemo } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import { Badge, Button, DataTable, ErrorState, Pagination, Spinner } from '@/components/ui'
import { cn, isClipboardAvailable } from '@/lib/utils'
import {
  CAPABILITIES,
  type ClonePhase,
  type CloneItemOut,
  type CloneItemStatus,
} from '@/lib/contracts'
import { CapabilityHint, useCapabilityGuard } from '@/features/auth'
import { useCloneDiagnostics } from '../../hooks/use-clone-diagnostics'
import {
  ITEMS_PAGE_SIZE_OPTIONS,
  ITEMS_PHASE_FILTERS,
  ITEMS_STATUS_FILTERS,
  countFailedItems,
  filterCloneItems,
  paginateInMemory,
  type ItemsPhaseFilter,
} from '../../logic/items-filter'
import type { DatabaseCloneWizard } from '../use-database-clone-wizard'

const PHASE_SELECT_CLASSES =
  'h-9 rounded-lg border border-input bg-surface px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

const PHASE_ORDER: ClonePhase[] = ['clean', 'structure', 'data', 'adopt', 'done']
const PHASE_LABELS: Record<ClonePhase, string> = {
  clean: 'Limpieza',
  structure: 'Estructura',
  data: 'Datos',
  adopt: 'Adopción',
  done: 'Listo',
}

const ITEM_STATUS_TONE: Record<CloneItemStatus, 'neutral' | 'success' | 'error' | 'warning'> = {
  pending: 'neutral',
  applied: 'success',
  failed: 'error',
  skipped: 'warning',
}

function PhaseBar({ phase }: { phase: ClonePhase | null }) {
  const currentIndex = phase ? PHASE_ORDER.indexOf(phase) : -1
  return (
    <ol className="flex flex-wrap items-center gap-2 text-xs">
      {PHASE_ORDER.map((step, index) => (
        <li
          key={step}
          className={cn(
            'rounded-full border px-3 py-1 font-medium',
            index === currentIndex
              ? 'border-primary bg-primary/10 text-primary'
              : index < currentIndex
                ? 'border-success/40 bg-success/10 text-success'
                : 'border-border text-muted-foreground',
          )}
        >
          {PHASE_LABELS[step]}
        </li>
      ))}
    </ol>
  )
}

/**
 * Vista 6 — monitor de ejecución: sigue el job en segundo plano por polling de `GET /{id}` y el
 * detalle de pasos por `GET /{id}/items`. Sin websockets: el polling es el único mecanismo.
 */
/**
 * Sin ordenar ni filtrar en el cliente: la tabla muestra UNA página del servidor, en el orden de
 * ejecución (`seq`). La paginación es la de `Pagination`, por eso no se pasa `clientPageSize`.
 */
const ITEM_COLUMNS: ColumnDef<CloneItemOut>[] = [
  {
    id: 'seq',
    header: 'Seq',
    enableSorting: false,
    cell: ({ row }) => <span className="text-muted-foreground">{row.original.seq}</span>,
  },
  {
    id: 'kind',
    header: 'Paso',
    enableSorting: false,
    cell: ({ row }) => row.original.kind,
  },
  {
    id: 'object',
    header: 'Objeto',
    enableSorting: false,
    cell: ({ row }) => (
      <span className="text-foreground">
        {row.original.object_type} · {row.original.object_name}
      </span>
    ),
  },
  {
    id: 'status',
    header: 'Estado',
    enableSorting: false,
    cell: ({ row }) =>
      row.original.status ? (
        <Badge tone={ITEM_STATUS_TONE[row.original.status]}>{row.original.status}</Badge>
      ) : (
        <Badge tone="neutral">pendiente</Badge>
      ),
  },
  {
    id: 'rows',
    header: 'Filas',
    enableSorting: false,
    cell: ({ row }) => (
      <span className="text-muted-foreground">{row.original.rows_copied ?? '—'}</span>
    ),
  },
  {
    id: 'execution_ms',
    header: 'ms',
    enableSorting: false,
    cell: ({ row }) => (
      <span className="text-muted-foreground">{row.original.execution_ms ?? '—'}</span>
    ),
  },
  {
    id: 'error',
    header: 'Error',
    enableSorting: false,
    cell: ({ row }) => <span className="text-muted-foreground">{row.original.error ?? '—'}</span>,
  },
]

export function MonitorStep({ wizard }: { wizard: DatabaseCloneWizard }) {
  const { job, items, allItems } = wizard
  const phaseSelectId = useId()
  const allItemsData = allItems.data
  const failedCount = useMemo(
    () => (allItemsData ? countFailedItems(allItemsData) : null),
    [allItemsData],
  )
  // Con filtro activo la tabla sale de la serie completa y se corta aquí; sin filtro es la
  // página del servidor tal cual (el seguimiento en vivo de siempre).
  const filteredView = useMemo(() => {
    if (!wizard.itemsFiltered || !allItemsData) return null
    const rows = filterCloneItems(allItemsData, wizard.itemsStatusFilter, wizard.itemsPhaseFilter)
    return paginateInMemory(rows, wizard.itemsPage, wizard.itemsSize)
  }, [
    wizard.itemsFiltered,
    wizard.itemsStatusFilter,
    wizard.itemsPhaseFilter,
    wizard.itemsPage,
    wizard.itemsSize,
    allItemsData,
  ])
  // Antes de los early returns: los hooks no pueden quedar detrás de un `return` condicional.
  const diagnostics = useCloneDiagnostics(job.data)
  // `POST /database-clones/{id}/cancel` → `clones.execute`, igual que lanzarlo.
  const cancelGuard = useCapabilityGuard(CAPABILITIES.clonesExecute, 'cancelar el clon')

  if (job.isLoading && !job.data) {
    return (
      <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
        <Spinner /> Cargando estado del job…
      </div>
    )
  }
  if (job.isError && !job.data) {
    return <ErrorState error={job.error} title="No se pudo cargar el estado del clon" />
  }
  const data = job.data
  if (!data) return null

  const canCancel = data.status === 'pending' || data.status === 'running'
  const tableProgress = Object.entries(data.progress?.tables ?? {})

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-foreground">
            Clonando {data.source_database_name} → {data.target_database_name}
          </h2>
          {canCancel && (
            <div className="flex flex-col items-end gap-1">
              <Button
                variant="outline"
                onClick={wizard.cancelClone}
                isLoading={wizard.cancel.isPending}
                disabled={!cancelGuard.allowed}
                aria-describedby={cancelGuard.describedBy}
              >
                Cancelar
              </Button>
              <CapabilityHint guard={cancelGuard} className="max-w-xs text-right" />
            </div>
          )}
        </div>
        <PhaseBar phase={data.phase} />
      </div>

      {data.include_data && data.phase === 'data' && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Progreso de datos
          </p>
          {tableProgress.length === 0 ? (
            <p className="text-xs text-muted-foreground">Copiando…</p>
          ) : (
            tableProgress.map(([table, rows]) => (
              <div
                key={table}
                className="flex items-center justify-between rounded-lg border border-border px-3 py-1.5 text-sm"
              >
                <span className="text-foreground">{table}</span>
                <span className="text-muted-foreground">{rows} filas</span>
              </div>
            ))
          )}
        </div>
      )}

      {data.status === 'succeeded' && (
        <div className="flex flex-col gap-2 rounded-lg border border-success/30 bg-success/5 p-4">
          <p className="text-sm font-semibold text-foreground">✅ Clon completado</p>
          <Button variant="outline" className="self-start" onClick={wizard.reset}>
            Nuevo clon
          </Button>
        </div>
      )}
      {data.status === 'failed' && (
        <div className="flex flex-col gap-2 rounded-lg border border-error/30 bg-error/5 p-4">
          <p className="text-sm font-semibold text-foreground">🔴 La clonación falló</p>
          {data.error && <p className="text-sm text-muted-foreground">{data.error}</p>}
          <p className="text-xs text-muted-foreground">
            Si el destino era una BD gestionada, quedó en cuarentena hasta que se revise.
          </p>
          <Button variant="outline" className="self-start" onClick={wizard.replan}>
            Replanear
          </Button>
        </div>
      )}
      {data.status === 'interrupted' && (
        <div className="flex flex-col gap-2 rounded-lg border border-warning/30 bg-warning/5 p-4">
          <p className="text-sm font-semibold text-foreground">⚠ El proceso se reinició a mitad</p>
          <p className="text-xs text-muted-foreground">
            Los jobs no son durables: replanea y reejecuta.
          </p>
          <Button variant="outline" className="self-start" onClick={wizard.replan}>
            Replanear
          </Button>
        </div>
      )}
      {data.status === 'canceled' && (
        <div className="flex flex-col gap-2 rounded-lg border border-warning/30 bg-warning/5 p-4">
          <p className="text-sm font-semibold text-foreground">⏹ Cancelado</p>
          <p className="text-xs text-muted-foreground">Revisá los pasos ya aplicados abajo.</p>
          <Button variant="outline" className="self-start" onClick={wizard.reset}>
            Nuevo clon
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Pasos ejecutados
          </p>
          {/*
            La tabla de abajo muestra una página de pasos, y el reparto del tiempo solo cierra
            con la serie completa: estos botones traen TODAS las páginas y entregan el
            diagnóstico ya calculado. Se ofrecen con el job terminado —mientras corre, el reparto
            mediría un job a medio hacer y engañaría más de lo que ayuda.

            La descarga va PRIMERA y como acción principal porque es la que siempre funciona:
            este gateway se sirve por HTTP plano y ahí `navigator.clipboard` no existe. El copiar
            solo aparece cuando el contexto es seguro, en vez de ofrecer un botón que falla.
          */}
          {!canCancel && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => diagnostics.mutate('download')}
                isLoading={diagnostics.isPending && diagnostics.variables === 'download'}
              >
                Descargar diagnóstico (.txt)
              </Button>
              {isClipboardAvailable() && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => diagnostics.mutate('clipboard')}
                  isLoading={diagnostics.isPending && diagnostics.variables === 'clipboard'}
                >
                  Copiar
                </Button>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {failedCount !== null && failedCount > 0 && (
            <Button
              variant={wizard.itemsStatusFilter === 'failed' ? 'danger' : 'danger-soft'}
              size="sm"
              aria-pressed={wizard.itemsStatusFilter === 'failed'}
              onClick={() =>
                wizard.setItemsStatusFilter(
                  wizard.itemsStatusFilter === 'failed' ? 'all' : 'failed',
                )
              }
            >
              {failedCount} {failedCount === 1 ? 'paso fallido' : 'pasos fallidos'}
            </Button>
          )}
          <div
            role="group"
            aria-label="Filtrar pasos por estado"
            className="flex flex-wrap gap-1.5"
          >
            {ITEMS_STATUS_FILTERS.map((option) => (
              <Button
                key={option.value}
                variant={wizard.itemsStatusFilter === option.value ? 'primary' : 'outline'}
                size="sm"
                aria-pressed={wizard.itemsStatusFilter === option.value}
                onClick={() => wizard.setItemsStatusFilter(option.value)}
              >
                {option.label}
              </Button>
            ))}
          </div>
          <label htmlFor={phaseSelectId} className="sr-only">
            Filtrar pasos por fase
          </label>
          <select
            id={phaseSelectId}
            value={wizard.itemsPhaseFilter}
            onChange={(event) => wizard.setItemsPhaseFilter(event.target.value as ItemsPhaseFilter)}
            className={PHASE_SELECT_CLASSES}
          >
            {ITEMS_PHASE_FILTERS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        {wizard.itemsFiltered && allItems.isLoading && !allItemsData ? (
          <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
            <Spinner /> Cargando todos los pasos para filtrar…
          </div>
        ) : wizard.itemsFiltered && allItems.isError ? (
          <ErrorState error={allItems.error} title="No se pudieron cargar los pasos" />
        ) : filteredView ? (
          filteredView.total === 0 ? (
            <p className="text-xs text-muted-foreground">Ningún paso coincide con el filtro.</p>
          ) : (
            <>
              <DataTable
                data={filteredView.rows}
                columns={ITEM_COLUMNS}
                enableGlobalFilter={false}
                getRowId={(item) => String(item.id)}
              />
              <Pagination
                page={filteredView.page}
                pages={filteredView.pages}
                total={filteredView.total}
                size={filteredView.size}
                hasNext={filteredView.hasNext}
                hasPrev={filteredView.hasPrev}
                onPageChange={wizard.setItemsPage}
                onSizeChange={wizard.setItemsSize}
                sizeOptions={ITEMS_PAGE_SIZE_OPTIONS}
                isFetching={allItems.isFetching}
              />
            </>
          )
        ) : items.isLoading && !items.data ? (
          <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
            <Spinner /> Cargando pasos…
          </div>
        ) : items.isError ? (
          <ErrorState error={items.error} title="No se pudieron cargar los pasos" />
        ) : items.data && items.data.items.length > 0 ? (
          <>
            <DataTable
              data={items.data.items}
              columns={ITEM_COLUMNS}
              enableGlobalFilter={false}
              getRowId={(item) => String(item.id)}
            />
            <Pagination
              page={items.data.pagination.page}
              pages={items.data.pagination.pages}
              total={items.data.pagination.total}
              size={items.data.pagination.size}
              hasNext={items.data.pagination.has_next}
              hasPrev={items.data.pagination.has_prev}
              onPageChange={wizard.setItemsPage}
              onSizeChange={wizard.setItemsSize}
              sizeOptions={ITEMS_PAGE_SIZE_OPTIONS}
              isFetching={items.isFetching}
            />
          </>
        ) : (
          <p className="text-xs text-muted-foreground">Aún no hay pasos registrados.</p>
        )}
      </div>
    </div>
  )
}
