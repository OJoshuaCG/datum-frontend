import { createContext, useCallback, useContext, useId, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import {
  Badge,
  Callout,
  DataTable,
  EmptyState,
  ErrorState,
  Button,
  PageHeader,
  Pagination,
  RowActionButton,
  TabButton,
} from '@/components/ui'
import { ForbiddenState } from '@/features/auth'
import {
  PENDING_APPROVAL_TYPE_LIST,
  PENDING_BATCHABLE_TYPES,
  PENDING_BATCH_MAX_ITEMS,
  type PendingApproval,
} from '@/lib/contracts'
import { formatUtcDateTime } from '@/lib/utils/format'
import { PendingBatchDialog } from '../components/PendingBatchDialog'
import { PendingDetailModal } from '../components/PendingDetailModal'
import { usePendingApprovalCount, usePendingApprovals } from '../hooks/use-pending-approvals'
import {
  blockedReasonMessage,
  isPendingForbidden,
  PENDING_ITEM_PARAM,
  pendingTypeLabel,
} from '../messages'
import { migrationIdOf } from '../pending-item'

/** Filas por página: fijo, la bandeja es una lista corta de trabajo y no un listado a explorar. */
const PENDING_PAGE_SIZE = 20

/**
 * En las pestañas con lote la página trae hasta el tope del lote: «Seleccionar todo» marca lo de la
 * página visible, así que con 20 filas el tope de 50 nunca se alcanzaría.
 */
const PENDING_BATCH_PAGE_SIZE = PENDING_BATCH_MAX_ITEMS

/** Lo que la casilla de cada fila necesita de la página; ver `SelectCell`. */
interface SelectionContextValue {
  selectedIds: ReadonlySet<number>
  selectionIsFull: boolean
  limitNoticeId: string
  onToggle: (migrationId: number, checked: boolean) => void
}

/**
 * La selección llega a las casillas por contexto y no por las columnas: si las columnas dependieran
 * de ella cambiarían de identidad en cada clic, la tabla volvería a montar las celdas y la casilla
 * pulsada perdería el foco (rompe el uso con teclado y lector de pantalla).
 */
const SelectionContext = createContext<SelectionContextValue | null>(null)

function SelectCell({ item }: { item: PendingApproval }) {
  const selection = useContext(SelectionContext)
  if (selection === null) return null
  const migrationId = migrationIdOf(item)
  const checked = migrationId !== null && selection.selectedIds.has(migrationId)
  const blocked = !item.can_decide || migrationId === null
  const limitReached = selection.selectionIsFull && !checked
  return (
    // Un `label` alrededor da un área de toque de ≥24 px (WCAG 2.5.8) sin texto visible extra.
    <label className="-m-1.5 inline-flex p-1.5">
      <input
        type="checkbox"
        aria-label={`Seleccionar ${item.title}`}
        aria-describedby={
          !item.can_decide
            ? `pending-blocked-${item.key}`
            : limitReached
              ? selection.limitNoticeId
              : undefined
        }
        className="h-5 w-5 shrink-0 rounded border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
        checked={checked}
        disabled={blocked || limitReached}
        onChange={(event) => {
          if (migrationId !== null) selection.onToggle(migrationId, event.target.checked)
        }}
      />
    </label>
  )
}

interface BatchSelection {
  scope: string
  ids: ReadonlySet<number>
  /** Cuántos aprobables había cuando «Seleccionar todo» no pudo marcarlos todos. */
  limit: { selected: number; total: number } | null
}
const EMPTY_SELECTION: BatchSelection = { scope: '', ids: new Set(), limit: null }

const ALL_TYPES = 'all'
const TYPE_PARAM = 'tipo'
const PAGE_PARAM = 'page'

/**
 * «Pendientes» (`/pending-approvals`, api-reference §26) — todo lo que hoy espera una aprobación,
 * en un solo lugar. La lista es de solo lectura: aprobar y rechazar se hace desde el detalle y usa
 * los endpoints de cada tipo, con sus mismos permisos y su step-up.
 *
 * El tipo, la página y el ítem abierto viven en la URL: un filtro o un detalle se comparte y
 * «atrás» lo deshace. Orden y paginación son del servidor, así que la tabla no ofrece búsqueda ni
 * ordenación local (actuarían solo sobre la página visible).
 */
export function PendingApprovalsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [notice, setNotice] = useState<string | null>(null)
  // Selección del lote: `migration_id` marcados en la pestaña visible. Se vacía al cambiar de
  // pestaña o de página (en el mismo manejador, no en un efecto) para no aprobar lo que no se ve.
  // Va atada a la pestaña y página donde se marcó: atrás/adelante del navegador o una URL editada
  // cambian de vista sin pasar por nuestros manejadores, y esa selección deja de valer sola.
  const [selection, setSelection] = useState<BatchSelection>(EMPTY_SELECTION)
  const [batchIds, setBatchIds] = useState<readonly number[] | null>(null)

  const typeParam = searchParams.get(TYPE_PARAM) ?? ALL_TYPES
  const page = Math.max(1, Number(searchParams.get(PAGE_PARAM)) || 1)
  const openKey = searchParams.get(PENDING_ITEM_PARAM)

  const countQuery = usePendingApprovalCount()
  const typesVisible = countQuery.data?.types_visible
  const byType = countQuery.data?.by_type ?? {}
  const filterTypes = PENDING_APPROVAL_TYPE_LIST.filter(
    (type) => typesVisible === undefined || typesVisible.includes(type),
  )
  // Un `?tipo=` que la persona no ve (o inventado) vuelve a «Todos» en vez de pedir un 422.
  const activeType = filterTypes.some((type) => type === typeParam) ? typeParam : ALL_TYPES

  // En «Todos» no hay selección: un lote nunca mezcla tipos (una pestaña = una función).
  const isBatchTab = PENDING_BATCHABLE_TYPES.some((type) => type === activeType)

  const list = usePendingApprovals({
    type: activeType === ALL_TYPES ? undefined : activeType,
    page,
    size: isBatchTab ? PENDING_BATCH_PAGE_SIZE : PENDING_PAGE_SIZE,
  })
  const items = useMemo(() => list.data?.items ?? [], [list.data])

  // Aprobables = la persona puede decidirlos y traen su `migration_id`, en el orden mostrado.
  const approvableIds = useMemo(
    () =>
      items.flatMap((item) => {
        const migrationId = migrationIdOf(item)
        return item.can_decide && migrationId !== null ? [migrationId] : []
      }),
    [items],
  )
  const selectionScope = `${activeType}:${page}`
  const currentSelection = selection.scope === selectionScope ? selection : EMPTY_SELECTION
  const selectedIds = currentSelection.ids
  const selectAllLimit = currentSelection.limit
  // Solo cuenta lo que sigue en pantalla: tras recargar, lo aprobado ya no está en la lista.
  const selectedCount = approvableIds.filter((id) => selectedIds.has(id)).length
  const selectionIsFull = selectedCount >= PENDING_BATCH_MAX_ITEMS
  const batchLimitId = useId()
  const totalInTab = list.data?.pagination.total ?? approvableIds.length

  const clearSelection = () => setSelection(EMPTY_SELECTION)
  const toggleSelected = useCallback(
    (migrationId: number, checked: boolean) => {
      setSelection((previous) => {
        const ids = new Set(previous.scope === selectionScope ? previous.ids : [])
        if (checked) ids.add(migrationId)
        else ids.delete(migrationId)
        return { scope: selectionScope, ids, limit: null }
      })
    },
    [selectionScope],
  )
  const selectAll = () => {
    const firstApprovable = approvableIds.slice(0, PENDING_BATCH_MAX_ITEMS)
    // El aviso «N de M» sale cuando quedó algo sin marcar: por el tope o porque hay más páginas.
    setSelection({
      scope: selectionScope,
      ids: new Set(firstApprovable),
      limit:
        totalInTab > firstApprovable.length
          ? { selected: firstApprovable.length, total: totalInTab }
          : null,
    })
  }
  const openItem = openKey === null ? null : (items.find((item) => item.key === openKey) ?? null)

  // Cambiar el filtro vuelve a la página 1 en el mismo manejador (ver docs/ui-conventions.md §8).
  const selectType = (type: string) => {
    setNotice(null)
    clearSelection()
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous)
      next.delete(PAGE_PARAM)
      next.delete(PENDING_ITEM_PARAM)
      if (type === ALL_TYPES) next.delete(TYPE_PARAM)
      else next.set(TYPE_PARAM, type)
      return next
    })
  }
  const selectPage = (nextPage: number) => {
    clearSelection()
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous)
      if (nextPage <= 1) next.delete(PAGE_PARAM)
      else next.set(PAGE_PARAM, String(nextPage))
      return next
    })
  }
  // `useCallback` con `setSearchParams` en las deps: el actualizador recibe los parámetros de la
  // URL del momento en que se creó la función, así que una copia vieja (columnas memorizadas)
  // perdería el filtro y la página al abrir un detalle.
  const openDetail = useCallback(
    (key: string | null) =>
      setSearchParams((previous) => {
        const next = new URLSearchParams(previous)
        if (key === null) next.delete(PENDING_ITEM_PARAM)
        else next.set(PENDING_ITEM_PARAM, key)
        return next
      }),
    [setSearchParams],
  )
  const closeDetail = (closingNotice?: string) => {
    setNotice(closingNotice ?? null)
    openDetail(null)
  }

  const columns = useMemo<ColumnDef<PendingApproval>[]>(() => {
    const selectColumn: ColumnDef<PendingApproval> = {
      id: 'select',
      header: 'Seleccionar',
      enableSorting: false,
      enableHiding: false,
      cell: ({ row }) => <SelectCell item={row.original} />,
    }
    const baseColumns: ColumnDef<PendingApproval>[] = [
      {
        id: 'type',
        header: 'Tipo',
        enableSorting: false,
        cell: ({ row }) => <Badge tone="neutral">{pendingTypeLabel(row.original.type)}</Badge>,
      },
      {
        id: 'title',
        header: 'Pendiente',
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex min-w-0 flex-col gap-0.5 break-words">
            <span className="font-medium text-foreground">{row.original.title}</span>
            <span className="text-xs text-muted-foreground">{row.original.summary}</span>
            {isBatchTab && !row.original.can_decide && (
              // El motivo del bloqueo va visible y enlazado desde la casilla (docs/ui-conventions §4).
              <span
                id={`pending-blocked-${row.original.key}`}
                className="text-xs text-muted-foreground"
              >
                {blockedReasonMessage(row.original.blocked_reason)}
              </span>
            )}
          </div>
        ),
      },
      {
        id: 'requested_by',
        header: 'Lo pidió',
        enableSorting: false,
        cell: ({ row }) => row.original.requested_by?.username ?? '—',
      },
      {
        id: 'created_at',
        header: 'Fecha',
        enableSorting: false,
        cell: ({ row }) => formatUtcDateTime(row.original.created_at),
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => (
          <RowActionButton
            label="Revisar"
            subject={row.original.title}
            variant="outline"
            onClick={() => openDetail(row.original.key)}
          />
        ),
      },
    ]
    return isBatchTab ? [selectColumn, ...baseColumns] : baseColumns
  }, [openDetail, isBatchTab])

  const forbidden = isPendingForbidden(list.error) || isPendingForbidden(countQuery.error)

  const emptyState = (
    <EmptyState
      title={
        page > 1
          ? 'Esta página ya no tiene pendientes'
          : activeType === ALL_TYPES
            ? 'No hay nada pendiente de aprobar'
            : `No hay pendientes de «${pendingTypeLabel(activeType)}»`
      }
      description={
        page > 1
          ? 'Se resolvieron los que estaban acá. Volvé a una página anterior con el paginador.'
          : 'Acá aparecen las migraciones destructivas, las versiones sin revisar, las elevaciones de acceso, las capacidades puntuales y los accesos a datos que esperan una decisión. Cuando haya una, la vas a ver en esta lista y en el contador del menú.'
      }
    />
  )

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Pendientes"
        description="Lo que espera tu aprobación, en un solo lugar. Cada decisión usa el mismo permiso y la misma confirmación que en su pantalla de origen."
      />

      {forbidden ? (
        <ForbiddenState title="No tenés pendientes para ver" />
      ) : (
        <>
          {notice && (
            <Callout tone="info" title="Lista actualizada">
              <p>{notice}</p>
            </Callout>
          )}

          <div
            role="tablist"
            aria-label="Filtrar por tipo"
            className="flex flex-wrap gap-1 border-b border-border"
          >
            <TabButton active={activeType === ALL_TYPES} onClick={() => selectType(ALL_TYPES)}>
              Todos{countQuery.data ? ` (${countQuery.data.total})` : ''}
            </TabButton>
            {filterTypes.map((type) => (
              <TabButton key={type} active={activeType === type} onClick={() => selectType(type)}>
                {pendingTypeLabel(type)}
                {countQuery.data ? ` (${byType[type] ?? 0})` : ''}
              </TabButton>
            ))}
          </div>

          <div role="tabpanel" className="flex flex-col gap-4">
            {list.isError && !list.data ? (
              <ErrorState
                error={list.error}
                onRetry={() => void list.refetch()}
                title="No se pudieron cargar los pendientes"
              />
            ) : (
              <>
                {isBatchTab && (
                  <div className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={selectAll}
                        disabled={approvableIds.length === 0}
                      >
                        Seleccionar todo
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={clearSelection}
                        disabled={selectedCount === 0}
                      >
                        Deseleccionar todo
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        className="sm:ml-auto"
                        disabled={selectedCount === 0}
                        onClick={() =>
                          setBatchIds(approvableIds.filter((id) => selectedIds.has(id)))
                        }
                      >
                        Aprobar seleccionados ({selectedCount})
                      </Button>
                    </div>
                    {/* Región viva: el lector de pantalla oye el conteo al marcar y desmarcar. */}
                    <p role="status" className="text-sm text-muted-foreground">
                      {selectedCount === 0
                        ? `Marcá hasta ${PENDING_BATCH_MAX_ITEMS} pendientes para aprobarlos juntos.`
                        : `${selectedCount} ${selectedCount === 1 ? 'seleccionado' : 'seleccionados'} (máximo ${PENDING_BATCH_MAX_ITEMS} por lote).`}
                    </p>
                    {selectAllLimit && (
                      <p role="status" className="text-sm text-foreground">
                        Se seleccionaron {selectAllLimit.selected} de {selectAllLimit.total}. Los
                        demás están bloqueados, en otra página o no caben en el lote.
                      </p>
                    )}
                    {selectionIsFull && (
                      <p id={batchLimitId} className="text-xs text-muted-foreground">
                        Llegaste al máximo de {PENDING_BATCH_MAX_ITEMS} por lote: desmarcá alguno
                        para elegir otro.
                      </p>
                    )}
                  </div>
                )}
                <SelectionContext.Provider
                  value={{
                    selectedIds,
                    selectionIsFull,
                    limitNoticeId: batchLimitId,
                    onToggle: toggleSelected,
                  }}
                >
                  <DataTable
                    data={items}
                    columns={columns}
                    isLoading={list.isLoading}
                    isFetching={list.isFetching}
                    emptyState={emptyState}
                    enableGlobalFilter={false}
                    enableColumnVisibility={false}
                    getRowId={(row) => row.key}
                  />
                </SelectionContext.Provider>
                {list.data && (list.data.pagination.pages > 1 || page > 1) && (
                  <Pagination
                    page={list.data.pagination.page}
                    pages={list.data.pagination.pages}
                    total={list.data.pagination.total}
                    size={list.data.pagination.size}
                    hasNext={list.data.pagination.has_next}
                    hasPrev={list.data.pagination.has_prev}
                    onPageChange={selectPage}
                    isFetching={list.isFetching}
                  />
                )}
              </>
            )}
          </div>
        </>
      )}

      {batchIds !== null && isBatchTab && (
        <PendingBatchDialog
          type={activeType}
          migrationIds={batchIds}
          onClose={(finished) => {
            setBatchIds(null)
            // Lo aprobado sale de la pestaña al recargar: la selección vieja ya no vale.
            if (finished) clearSelection()
          }}
        />
      )}

      {openItem && (
        // `key` por ítem: abrir otro empieza con estado limpio (diálogo cerrado, aviso apagado).
        <PendingDetailModal key={openItem.key} item={openItem} onClose={closeDetail} />
      )}
    </div>
  )
}
