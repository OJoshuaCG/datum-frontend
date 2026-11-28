import type { ActiveOperation, OperationKind } from '@/lib/contracts'

/**
 * Cómo se NOMBRA y adónde lleva cada operación de la barra. Puro: sin red ni estado, para que
 * un tipo nuevo del backend se agregue en UN solo sitio y se pruebe sin renderizar nada.
 */

export interface OperationView {
  /** Rótulo corto del tipo («Apply-all», «Clonado»…). */
  kindLabel: string
  /** Sobre qué corre: blueprint, base o par origen → destino. */
  target: string
  /** Una línea de avance: «3 de 18 bases · 1 fallida». */
  progress: string | null
  /** 0–100 si el tipo cuenta unidades; `null` si no (barra indeterminada). */
  percent: number | null
  /** Ruta de la pantalla donde se ve completa. `null` si no hay a dónde llevar. */
  href: string | null
}

const KIND_LABEL: Record<OperationKind, string> = {
  apply_all: 'Aplicando migraciones',
  clone: 'Clonando',
  clone_batch: 'Clonando por lote',
  export: 'Exportando',
  collation: 'Convirtiendo collation',
}

const PHASE_LABEL: Record<string, string> = {
  clean: 'limpiando',
  structure: 'estructura',
  data: 'datos',
  adopt: 'adoptando',
  bodies: 'rutinas y vistas',
  database: 'base',
  tables: 'tablas',
  objects: 'objetos',
  done: 'terminando',
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

function target(op: ActiveOperation): string {
  switch (op.kind) {
    case 'apply_all':
      return [op.model_name ?? `blueprint #${op.model_id ?? '?'}`, op.target_version]
        .filter(Boolean)
        .join(' → ')
    case 'clone':
      return `${op.source_database_name ?? '?'} → ${op.target_database_name ?? '?'}`
    case 'clone_batch':
      return `lote #${op.id}`
    case 'export':
    case 'collation':
      return op.database_name ?? '?'
  }
}

function progress(op: ActiveOperation): { text: string | null; percent: number | null } {
  const parts: string[] = []
  let percent: number | null = null
  if (op.total != null && op.total > 0 && op.done != null) {
    const unit = op.kind === 'clone_batch' ? ['clonado', 'clonados'] : ['base', 'bases']
    parts.push(`${op.done} de ${op.total} ${unit[1] ?? unit[0]}`)
    percent = Math.min(100, Math.round((op.done / op.total) * 100))
  }
  if (op.failed != null && op.failed > 0) {
    parts.push(plural(op.failed, 'fallida', 'fallidas'))
  }
  if (op.phase) parts.push(PHASE_LABEL[op.phase] ?? op.phase)
  if (op.status === 'pending') parts.unshift('en cola')
  if (op.cancel_requested) parts.push('cancelación pedida')
  return { text: parts.length > 0 ? parts.join(' · ') : null, percent }
}

/** Ruta de la pantalla donde se sigue la operación (la misma a la que ya lleva su flujo). */
export function operationHref(op: ActiveOperation): string | null {
  switch (op.kind) {
    case 'apply_all':
      return op.model_id != null ? `/database-models/${op.model_id}/migrations?job=${op.id}` : null
    case 'clone':
      return `/database-clones/${op.id}`
    case 'clone_batch':
      return `/database-clones/lotes/${op.id}`
    case 'export':
      return op.server_id != null && op.database_name
        ? `/database-exports?serverId=${op.server_id}&database=${encodeURIComponent(op.database_name)}&jobId=${op.id}`
        : null
    case 'collation':
      return op.server_id != null && op.database_name
        ? `/collation-conversions?serverId=${op.server_id}&database=${encodeURIComponent(op.database_name)}&jobId=${op.id}`
        : null
  }
}

export function describeOperation(op: ActiveOperation): OperationView {
  const { text, percent } = progress(op)
  return {
    kindLabel: KIND_LABEL[op.kind],
    target: target(op),
    progress: text,
    percent,
    href: operationHref(op),
  }
}

/** Identidad estable de una operación en la lista (el mismo `id` puede repetirse entre tipos). */
export function operationKey(op: Pick<ActiveOperation, 'kind' | 'id'>): string {
  return `${op.kind}-${op.id}`
}

/** Minutos desde `iso` (fecha-hora UTC del backend, con o sin zona) hasta `nowMs`. */
export function minutesSince(iso: string | null | undefined, nowMs: number): number | null {
  if (!iso) return null
  const withZone = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(iso) ? iso : `${iso}Z`
  const time = new Date(withZone).getTime()
  return Number.isNaN(time) ? null : Math.max(0, Math.floor((nowMs - time) / 60_000))
}

/** «hace 4 min» / «hace 1 h 5 min»; `null` si no se puede calcular. */
export function elapsedText(iso: string | null | undefined, nowMs: number): string | null {
  const minutes = minutesSince(iso, nowMs)
  if (minutes === null) return null
  if (minutes < 1) return 'hace menos de 1 min'
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `hace ${hours} h` : `hace ${hours} h ${rest} min`
}
