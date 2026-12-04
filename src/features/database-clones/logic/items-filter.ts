import {
  PAGINATION,
  type CloneItemKind,
  type CloneItemOut,
  type CloneItemStatus,
} from '@/lib/contracts'

/** Parámetros de URL del detalle de un clon (comparten espacio con `jobId` y los demás). */
export const ITEMS_PAGE_PARAM = 'pasosPagina'
export const ITEMS_SIZE_PARAM = 'pasosTamano'
export const ITEMS_STATUS_PARAM = 'pasosEstado'
export const ITEMS_PHASE_PARAM = 'pasosFase'

/** Tamaño de página por defecto de la tabla de pasos (el que se usaba antes de ser elegible). */
export const DEFAULT_ITEMS_PAGE_SIZE = 50

/** Tamaños ofrecidos; se descartan los que superen `VITE_MAX_PAGE_SIZE` (el backend daría 422). */
export const ITEMS_PAGE_SIZE_OPTIONS = [25, 50, 100, 200]

/**
 * Grupos de estado del filtro. `all` no filtra. Un paso sin estado todavía (`status: null`) se
 * trata como pendiente, igual que lo muestra la tabla.
 */
export type ItemsStatusFilter = 'all' | 'failed' | 'skipped' | 'applied'
export type ItemsPhaseFilter = 'all' | CloneItemKind

export const ITEMS_STATUS_FILTERS: { value: ItemsStatusFilter; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'failed', label: 'Fallidos' },
  { value: 'skipped', label: 'Omitidos' },
  { value: 'applied', label: 'Aplicados' },
]

export const ITEMS_PHASE_FILTERS: { value: ItemsPhaseFilter; label: string }[] = [
  { value: 'all', label: 'Todas las fases' },
  { value: 'clean', label: 'Limpieza' },
  { value: 'structure', label: 'Estructura' },
  { value: 'data', label: 'Datos' },
  { value: 'adopt', label: 'Adopción' },
]

const STATUS_VALUES = new Set<string>(ITEMS_STATUS_FILTERS.map((option) => option.value))
const PHASE_VALUES = new Set<string>(ITEMS_PHASE_FILTERS.map((option) => option.value))

/** Un valor desconocido en la URL (link viejo o editado a mano) cae en «sin filtro». */
export function parseStatusFilter(raw: string | null): ItemsStatusFilter {
  return raw !== null && STATUS_VALUES.has(raw) ? (raw as ItemsStatusFilter) : 'all'
}

export function parsePhaseFilter(raw: string | null): ItemsPhaseFilter {
  return raw !== null && PHASE_VALUES.has(raw) ? (raw as ItemsPhaseFilter) : 'all'
}

/**
 * El tamaño sale de la URL, así que se valida contra las opciones ofrecidas Y contra el máximo
 * del backend: pedir más de su tope devuelve 422.
 */
export function parsePageSize(raw: string | null): number {
  const requested = Number(raw)
  const allowed = ITEMS_PAGE_SIZE_OPTIONS.filter((option) => option <= PAGINATION.maxSize)
  if (allowed.includes(requested)) return requested
  return Math.min(DEFAULT_ITEMS_PAGE_SIZE, PAGINATION.maxSize)
}

export function parsePage(raw: string | null): number {
  const requested = Math.floor(Number(raw))
  return Number.isFinite(requested) && requested >= 1 ? requested : 1
}

function matchesStatus(item: CloneItemOut, filter: ItemsStatusFilter): boolean {
  if (filter === 'all') return true
  const status: CloneItemStatus = item.status ?? 'pending'
  return status === filter
}

export function filterCloneItems(
  items: CloneItemOut[],
  status: ItemsStatusFilter,
  phase: ItemsPhaseFilter,
): CloneItemOut[] {
  return items.filter(
    (item) => matchesStatus(item, status) && (phase === 'all' || item.kind === phase),
  )
}

export function countFailedItems(items: CloneItemOut[]): number {
  return items.filter((item) => item.status === 'failed').length
}

/** Corte de una lista ya filtrada en la forma que espera `Pagination`. */
export function paginateInMemory<T>(rows: T[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(rows.length / size))
  const currentPage = Math.min(page, pages)
  const start = (currentPage - 1) * size
  return {
    rows: rows.slice(start, start + size),
    page: currentPage,
    pages,
    total: rows.length,
    size,
    hasNext: currentPage < pages,
    hasPrev: currentPage > 1,
  }
}
