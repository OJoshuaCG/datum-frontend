import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import {
  Badge,
  Callout,
  DataTable,
  EmptyState,
  ErrorState,
  PageHeader,
  Pagination,
  RowActionButton,
  TabButton,
} from '@/components/ui'
import { ForbiddenState } from '@/features/auth'
import { PENDING_APPROVAL_TYPE_LIST, type PendingApproval } from '@/lib/contracts'
import { formatUtcDateTime } from '@/lib/utils/format'
import { PendingDetailModal } from '../components/PendingDetailModal'
import { usePendingApprovalCount, usePendingApprovals } from '../hooks/use-pending-approvals'
import { isPendingForbidden, PENDING_ITEM_PARAM, pendingTypeLabel } from '../messages'

/** Filas por página: fijo, la bandeja es una lista corta de trabajo y no un listado a explorar. */
const PENDING_PAGE_SIZE = 20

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

  const list = usePendingApprovals({
    type: activeType === ALL_TYPES ? undefined : activeType,
    page,
    size: PENDING_PAGE_SIZE,
  })
  const items = useMemo(() => list.data?.items ?? [], [list.data])
  const openItem = openKey === null ? null : (items.find((item) => item.key === openKey) ?? null)

  // Cambiar el filtro vuelve a la página 1 en el mismo manejador (ver docs/ui-conventions.md §8).
  const selectType = (type: string) => {
    setNotice(null)
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous)
      next.delete(PAGE_PARAM)
      next.delete(PENDING_ITEM_PARAM)
      if (type === ALL_TYPES) next.delete(TYPE_PARAM)
      else next.set(TYPE_PARAM, type)
      return next
    })
  }
  const selectPage = (nextPage: number) =>
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous)
      if (nextPage <= 1) next.delete(PAGE_PARAM)
      else next.set(PAGE_PARAM, String(nextPage))
      return next
    })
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

  const columns = useMemo<ColumnDef<PendingApproval>[]>(
    () => [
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
    ],
    [openDetail],
  )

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
          : 'Acá aparecen las migraciones destructivas, elevaciones de acceso, capacidades puntuales y accesos a datos que esperan a una segunda persona. Cuando haya una, la vas a ver en esta lista y en el contador del menú.'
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

      {openItem && (
        // `key` por ítem: abrir otro empieza con estado limpio (diálogo cerrado, aviso apagado).
        <PendingDetailModal key={openItem.key} item={openItem} onClose={closeDetail} />
      )}
    </div>
  )
}
