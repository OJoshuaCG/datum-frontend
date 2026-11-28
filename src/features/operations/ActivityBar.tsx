import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, buttonClassName, Button } from '@/components/ui'
import type { ActiveOperation } from '@/lib/contracts'
import { useNow } from '@/lib/utils/use-now'
import {
  describeOperation,
  elapsedText,
  minutesSince,
  operationKey,
  type OperationView,
} from './operation-view'
import { usePendingOperations, type PendingOperation } from './operation-meta'
import { useActiveOperations } from './use-active-operations'

/** Cuántas operaciones se ven sin expandir. El resto queda detrás de «Ver todas». */
const COLLAPSED_VISIBLE = 2

interface BarRow {
  key: string
  view: OperationView
  /** `true` para una petición síncrona en vuelo: no tiene avance real, solo «en curso desde». */
  synchronous: boolean
  startedText: string | null
  lastProgressText: string | null
  actor: string | null
  stalledMinutes: number | null
}

function jobRow(op: ActiveOperation, nowMs: number): BarRow {
  return {
    key: operationKey(op),
    view: describeOperation(op),
    synchronous: false,
    startedText: elapsedText(op.started_at, nowMs),
    lastProgressText: elapsedText(op.last_progress_at, nowMs),
    actor: op.created_by_username ?? null,
    stalledMinutes: op.stalled ? minutesSince(op.last_progress_at, nowMs) : null,
  }
}

function syncRow(op: PendingOperation, nowMs: number): BarRow {
  const minutes = Math.max(0, Math.floor((nowMs - op.submittedAt) / 60_000))
  return {
    key: `sync-${op.mutationId}`,
    view: {
      kindLabel: op.meta.label,
      target: `base #${op.meta.databaseId}`,
      progress: 'en curso en el motor',
      percent: null,
      href: op.meta.href,
    },
    synchronous: true,
    startedText: minutes < 1 ? 'hace menos de 1 min' : `hace ${minutes} min`,
    lastProgressText: null,
    actor: null,
    stalledMinutes: null,
  }
}

/**
 * Barra de actividad GLOBAL: queda fija bajo la barra superior, en cualquier vista, mientras algo se
 * está ejecutando sobre las bases.
 *
 * Existe porque cada pantalla pintaba el avance de su propia operación dentro de la página, y al
 * hacer scroll o navegar se perdía. Junta los dos orígenes: los jobs en segundo plano (apply-all,
 * clonados y lotes, exportaciones, conversiones de collation; los lista el backend y sobreviven a
 * recargar) y las operaciones SÍNCRONAS sobre una base (apply, rollback, stamp…; solo existen como
 * petición en vuelo, se leen del `meta` de la mutación). Sin nada en curso no ocupa espacio.
 *
 * «Posiblemente colgada» solo avisa (el backend marca >10 min sin cambios): no cierra ni cancela.
 */
export function ActivityBar() {
  const jobs = useActiveOperations()
  const pending = usePendingOperations()
  const nowMs = useNow()
  const [expanded, setExpanded] = useState(false)

  const rows: BarRow[] = [
    ...pending.map((op) => syncRow(op, nowMs)),
    ...(jobs.data?.operations ?? []).map((op) => jobRow(op, nowMs)),
  ]
  if (rows.length === 0) return null

  const visible = expanded ? rows : rows.slice(0, COLLAPSED_VISIBLE)
  const hidden = rows.length - visible.length
  const stalled = rows.filter((row) => row.stalledMinutes !== null).length

  return (
    <section
      aria-label="Actividad en curso"
      className="sticky top-[var(--topbar-h)] z-10 border-b border-border bg-surface/95 px-4 py-2 backdrop-blur sm:px-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-xs font-medium text-foreground" role="status">
          <span className="relative flex h-2 w-2" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
          </span>
          {rows.length === 1 ? '1 operación en curso' : `${rows.length} operaciones en curso`}
          {stalled > 0 && <Badge tone="warning">{stalled} sin avance</Badge>}
        </p>
        {rows.length > COLLAPSED_VISIBLE && (
          <Button variant="ghost" size="sm" onClick={() => setExpanded((value) => !value)}>
            {expanded ? 'Ver menos' : `Ver todas (${rows.length})`}
          </Button>
        )}
      </div>
      <ul className="mt-1.5 flex flex-col gap-1.5">
        {visible.map((row) => (
          <OperationRow key={row.key} row={row} />
        ))}
      </ul>
      {hidden > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">y {hidden} más sin mostrar</p>
      )}
    </section>
  )
}

function OperationRow({ row }: { row: BarRow }) {
  const { view } = row
  const details = [
    row.startedText && `desde ${row.startedText}`,
    !row.synchronous && row.lastProgressText && `último avance ${row.lastProgressText}`,
    row.actor && `lanzada por ${row.actor}`,
  ].filter(Boolean)
  return (
    <li className="flex flex-col gap-1 rounded-lg border border-border bg-background px-3 py-1.5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 text-sm text-foreground">
          <span className="font-medium">{view.kindLabel}</span>{' '}
          <span className="break-all text-muted-foreground">{view.target}</span>
        </p>
        <div className="flex items-center gap-2">
          {row.stalledMinutes !== null && (
            <Badge tone="warning">Sin avance desde hace {row.stalledMinutes} min</Badge>
          )}
          {view.href && (
            <Link to={view.href} className={buttonClassName({ variant: 'outline', size: 'sm' })}>
              Ver
            </Link>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {view.progress && <span>{view.progress}</span>}
        {details.length > 0 && <span>{details.join(' · ')}</span>}
      </div>
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-border"
        role="progressbar"
        aria-label={`Avance de ${view.kindLabel.toLowerCase()} ${view.target}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={view.percent ?? undefined}
        aria-valuetext={view.percent === null ? 'en curso, sin porcentaje' : `${view.percent}%`}
      >
        <div
          className={
            view.percent === null
              ? 'h-full w-1/3 animate-pulse rounded-full bg-primary'
              : 'h-full rounded-full bg-primary transition-all'
          }
          style={view.percent === null ? undefined : { width: `${view.percent}%` }}
        />
      </div>
    </li>
  )
}
