import { useId } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, buttonClassName } from '@/components/ui'
import type { RecoveryActionKey } from '@/lib/contracts'
import { describeBlockedReason, type RecoveryStage } from './recovery-actions-guide'

/** Qué hace cada botón de etapa. Los flujos viven en la pantalla de migraciones: acá solo se disparan. */
export interface RecoveryStageHandlers {
  onReconcile: (version: string) => void
  onClearState: () => void
  onApply: () => void
  /** «Reintentar apply (force)»: reintenta la sentencia que falló sobre la base en cuarentena. */
  onApplyForce: () => void
  /** «Dar por hecha la sentencia…»: abre la confirmación para la sentencia N. */
  onSkipStatement: (statement: number, version: string) => void
  /** «Marcar la versión que falló…»: abre la confirmación de dar la versión por aplicada. */
  onMarkApplied: (version: string) => void
  /** Ruta al editor de la versión en el blueprint. */
  editHref: string
}

export interface RecoveryStagesProps extends RecoveryStageHandlers {
  stages: RecoveryStage[]
  /** Versión con avance guardado a deshacer (`progress.version`); `null` si no hay. */
  reconcileVersion: string | null
  /** Sentencia que «Dar por hecha…» saltaría (la siguiente al avance guardado); `null` si no hay. */
  skipStatement: number | null
  /** Versión que se repara (la que falló); `null` si no se conoce. */
  repairVersion: string | null
  /** `false` deshabilita los botones que ejecutan (sin capacidad, archivada, sin aprovisionar…). */
  canExecute: boolean
  /** `id` del aviso visible que explica por qué `canExecute` es `false`. */
  executeBlockedId?: string
  isApplying: boolean
  /** Avisos extra por etapa (del diagnóstico del error); se pintan bajo la tarjeta. */
  stageNotes?: Partial<Record<RecoveryActionKey, string>>
}

/**
 * «Qué hacer, en este orden»: una tarjeta por etapa, generadas desde la guía de acciones.
 *
 * Cada tarjeta dice qué consigue la etapa, trae su botón y, si no está disponible, la razón en
 * lenguaje claro (`describeBlockedReason`, el único mapeo). Los botones NO reimplementan nada:
 * disparan los flujos que ya existen en la pantalla de migraciones.
 */
export function RecoveryStages({ stages, ...rest }: RecoveryStagesProps) {
  return (
    <section className="flex flex-col gap-2" aria-labelledby="recovery-stages-title">
      <h3 id="recovery-stages-title" className="text-sm font-semibold text-foreground">
        Qué hacer, en este orden
      </h3>
      <ol className="flex flex-col gap-2">
        {stages.map((stage) => (
          <StageCard key={stage.guide.key} stage={stage} {...rest} />
        ))}
      </ol>
    </section>
  )
}

function StageCard({
  stage,
  canExecute,
  executeBlockedId,
  isApplying,
  stageNotes,
  reconcileVersion,
  skipStatement,
  repairVersion,
  onReconcile,
  onClearState,
  onApply,
  onApplyForce,
  onSkipStatement,
  onMarkApplied,
  editHref,
}: { stage: RecoveryStage } & Omit<RecoveryStagesProps, 'stages'>) {
  const reasonId = useId()
  const { guide, state } = stage
  const blocked = !state.available
  const reason = blocked ? describeBlockedReason(state.reason) : null
  const note = stageNotes?.[guide.key]
  // El enlace de edición no ejecuta nada: navega al blueprint, que tiene sus propios guards.
  const isLink = guide.key === 'edit_version'
  const disabled =
    blocked ||
    (!isLink && !canExecute) ||
    (guide.key === 'reconcile' && reconcileVersion === null) ||
    (guide.key === 'skip_statement' && skipStatement === null) ||
    ((guide.key === 'skip_statement' || guide.key === 'mark_failed_version') &&
      repairVersion === null)
  const describedBy = blocked ? reasonId : !isLink && !canExecute ? executeBlockedId : undefined

  const run = () => {
    if (guide.key === 'reconcile' && reconcileVersion !== null) onReconcile(reconcileVersion)
    else if (guide.key === 'clear_state') onClearState()
    else if (guide.key === 'apply') onApply()
    else if (guide.key === 'apply_force') onApplyForce()
    else if (guide.key === 'skip_statement' && skipStatement !== null && repairVersion !== null)
      onSkipStatement(skipStatement, repairVersion)
    else if (guide.key === 'mark_failed_version' && repairVersion !== null)
      onMarkApplied(repairVersion)
  }

  return (
    <li
      className={
        stage.isNext
          ? 'flex flex-col gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3'
          : 'flex flex-col gap-2 rounded-lg border border-border bg-surface p-3'
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
            {stage.step !== null ? `${stage.step}. ${guide.title}` : guide.title}
            {stage.isNext && <Badge tone="primary">Siguiente paso</Badge>}
            {blocked && <Badge tone="neutral">No disponible ahora</Badge>}
          </p>
          <p className="text-xs text-muted-foreground">{guide.summary}</p>
        </div>
        {isLink && !disabled ? (
          <Link to={editHref} className={buttonClassName({ variant: 'outline', size: 'sm' })}>
            {guide.buttonLabel}
          </Link>
        ) : (
          <Button
            variant="outline"
            size="sm"
            disabled={disabled}
            aria-describedby={describedBy}
            isLoading={(guide.key === 'apply' || guide.key === 'apply_force') && isApplying}
            onClick={run}
          >
            {guide.buttonLabel}
          </Button>
        )}
      </div>
      {reason && (
        <p id={reasonId} className="text-xs text-foreground">
          {reason}
        </p>
      )}
      {note && <p className="text-xs text-warning">Ojo: {note}</p>}
    </li>
  )
}
