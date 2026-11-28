import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ForbiddenState, isAccessForbidden } from '@/features/auth'
import { buttonClassName, Callout, ErrorState, TabButton } from '@/components/ui'
import { toApiError } from '@/lib/api/errors'
import { RECOVERY_NO_BLUEPRINT_CODE, type MigrationRecovery } from '@/lib/contracts'
import type { AgentAccessState } from '../agent-access'
import { useMigrationRecovery, useVerifyMigrationRecovery } from '../hooks/use-db-migrations'
import { AiTextSection } from './AiTextSection'
import { AttemptsTable } from './AttemptsTable'
import { CopyableText } from './CopyableText'
import { BlueprintDatabasesBlock } from './BlueprintDatabasesBlock'
import { FailureSummaryBlock } from './FailureSummaryBlock'
import { buildRecoveryStages, statementToSkip } from './recovery-actions-guide'
import { buildDiagnosis } from './recovery-diagnosis'
import {
  blueprintPath,
  editVersionPath,
  jobReturnPath,
  parseFixParam,
  parseJobParam,
  RECOVERY_FIX_PARAM,
  RECOVERY_JOB_PARAM,
} from './recovery-links'
import { RecoveryStages, type RecoveryStageHandlers } from './RecoveryStages'
import { SchemaVerificationBlock } from './SchemaVerificationBlock'
import { StatementList } from './StatementList'
import { formatVersionLabel } from '@/lib/utils'

export interface RecoveryPanelProps extends Omit<RecoveryStageHandlers, 'editHref'> {
  databaseId: number
  canExecute: boolean
  executeBlockedId?: string
  isApplying: boolean
  /** Motivo visible cuando la pantalla impide ejecutar (archivada, sin aprovisionar…). */
  blockedNote?: string | null
  /** Si la IA puede leer esta base por el MCP: el texto para IA lo dice. */
  agentAccess?: AgentAccessState
}

/**
 * Panel «Recuperar» de una base con migración fallida, dentro de «Estado y acciones».
 *
 * UN solo query (`useMigrationRecovery`) alimenta todos los bloques; las acciones invalidan el
 * prefijo `managed-databases` y el panel se recalcula desde el endpoint, que es lo que permite
 * releer el estado antes de la siguiente etapa. Es de solo lectura: las etapas disparan los flujos
 * existentes (reconciliar, stamp, apply, editor del blueprint) y no hay endpoint compuesto.
 *
 * Solo se pinta completo si la cuarentena viene de una migración. Si viene de otra causa, un
 * aviso; si ya no hay cuarentena, un aviso de que salió (para no hacer desaparecer de golpe el
 * panel justo cuando falta corregir el SQL y volver a aplicar).
 */
export function RecoveryPanel({
  databaseId,
  canExecute,
  executeBlockedId,
  isApplying,
  blockedNote,
  agentAccess,
  ...handlers
}: RecoveryPanelProps) {
  const query = useMigrationRecovery(databaseId, true)
  const verify = useVerifyMigrationRecovery(databaseId)
  const [searchParams] = useSearchParams()
  const fixVersion = parseFixParam(searchParams.get(RECOVERY_FIX_PARAM))
  const jobId = parseJobParam(searchParams.get(RECOVERY_JOB_PARAM))
  const headingRef = useRef<HTMLHeadingElement>(null)
  const arrivedRef = useRef(false)

  const data = query.data
  // Llegar con `?fix=` es llegar a ESTE panel: se lleva a la vista y se enfoca su título, una sola
  // vez. No escribe estado, así que no es el `setState` en efecto que el repo prohíbe.
  useEffect(() => {
    if (!data || fixVersion === null || arrivedRef.current) return
    arrivedRef.current = true
    const node = headingRef.current
    if (!node) return
    if (typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'start' })
    node.focus()
  }, [data, fixVersion])

  const stages = useMemo(
    () =>
      data
        ? buildRecoveryStages(data, {
            manualReconcileFirst: buildDiagnosis(data)?.manualReconcileFirst === true,
            verification: verify.data,
          })
        : [],
    [data, verify.data],
  )

  if (query.isError) {
    if (isAccessForbidden(query.error)) return <ForbiddenState />
    const apiError = toApiError(query.error)
    return (
      <ErrorState
        error={query.error}
        title="No se pudo cargar el diagnóstico de recuperación"
        message={
          apiError.code === RECOVERY_NO_BLUEPRINT_CODE
            ? 'Esta base no tiene un blueprint asignado, así que no hay una migración que recuperar.'
            : undefined
        }
        onRetry={
          apiError.code === RECOVERY_NO_BLUEPRINT_CODE ? undefined : () => void query.refetch()
        }
      />
    )
  }

  if (data?.state === 'healthy') return <HealthyNotice data={data} jobId={jobId} />
  if (data?.state === 'quarantined_other') return <OtherCauseNotice />

  return (
    <section
      className="flex flex-col gap-4 rounded-lg border border-error/40 bg-error/5 p-4"
      aria-labelledby="recovery-title"
      aria-busy={query.isLoading}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h2
            id="recovery-title"
            ref={headingRef}
            tabIndex={-1}
            className="text-sm font-semibold text-foreground focus-visible:outline-none"
          >
            Recuperar
          </h2>
          <p className="text-xs text-muted-foreground">
            Esta base quedó en cuarentena por una migración que falló. El panel es de lectura: cada
            etapa usa los flujos de siempre.
          </p>
        </div>
        {jobId !== null && data && (
          <Link
            to={jobReturnPath(data.blueprint.id, jobId)}
            className={buttonClassName({ variant: 'ghost', size: 'sm' })}
          >
            ← Volver a la ejecución #{jobId}
          </Link>
        )}
      </div>

      {data && fixVersion !== null && data.failure && data.failure.version !== fixVersion && (
        <Callout tone="info" title="El estado cambió desde el enlace">
          <p>
            El enlace apuntaba a la versión {fixVersion}, pero ahora la que falló es{' '}
            {formatVersionLabel(data.failure.version, data.failure.version_name)}.
          </p>
        </Callout>
      )}

      {blockedNote && <p className="text-xs text-error">{blockedNote}</p>}

      {query.isLoading || !data ? (
        <PanelSkeleton />
      ) : (
        <PanelBody
          data={data}
          stages={stages}
          canExecute={canExecute}
          executeBlockedId={executeBlockedId}
          isApplying={isApplying}
          handlers={handlers}
          verify={verify}
          agentAccess={agentAccess}
        />
      )}
      {query.isFetching && !query.isLoading && (
        <p className="text-xs text-muted-foreground" role="status">
          Actualizando el diagnóstico…
        </p>
      )}
    </section>
  )
}

function PanelBody({
  data,
  stages,
  canExecute,
  executeBlockedId,
  isApplying,
  handlers,
  verify,
  agentAccess,
}: {
  data: MigrationRecovery
  stages: ReturnType<typeof buildRecoveryStages>
  canExecute: boolean
  executeBlockedId?: string
  isApplying: boolean
  handlers: Omit<RecoveryStageHandlers, 'editHref'>
  verify: ReturnType<typeof useVerifyMigrationRecovery>
  agentAccess?: AgentAccessState
}) {
  const editTarget = data.failure?.version ?? data.progress?.version ?? ''
  const diagnosis = buildDiagnosis(data)
  // Dos agrupaciones, y solo dos: «Qué pasó» junto al «Texto para una IA» que lo cuenta, e
  // «Intentos» junto al estado de las demás bases. El resto de los bloques conserva su orden.
  const [whatTab, setWhatTab] = useState<'what' | 'ai'>('what')
  const [moreTab, setMoreTab] = useState<'attempts' | 'databases'>('attempts')
  return (
    <>
      <section className="flex flex-col gap-3" aria-label="Qué pasó">
        <div
          className="flex flex-wrap gap-1 border-b border-border"
          role="tablist"
          aria-label="Qué pasó y texto para una IA"
        >
          <TabButton active={whatTab === 'what'} onClick={() => setWhatTab('what')}>
            Qué pasó y dónde falló
          </TabButton>
          <TabButton active={whatTab === 'ai'} onClick={() => setWhatTab('ai')}>
            Texto para una IA
          </TabButton>
        </div>
        {whatTab === 'what' ? (
          <div role="tabpanel" aria-label="Qué pasó y dónde falló" className="flex flex-col gap-3">
            <FailureSummaryBlock data={data} showHeading={false} />
            {diagnosis && (
              <Callout tone="warning" title={diagnosis.title}>
                <ul className="flex list-disc flex-col gap-1 pl-4">
                  {diagnosis.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                {diagnosis.readOnlyQueries.length > 0 && (
                  <div className="mt-3 flex flex-col gap-1.5">
                    <p className="font-medium">
                      Consultas de solo lectura para ver qué hay en la base (Consola SQL sobre esta
                      base)
                    </p>
                    <CopyableText
                      text={diagnosis.readOnlyQueries.join('\n')}
                      label="Consultas de solo lectura"
                    />
                  </div>
                )}
              </Callout>
            )}
          </div>
        ) : (
          <div role="tabpanel" aria-label="Texto para una IA">
            <AiTextSection
              data={data}
              verification={verify.data}
              agentAccess={agentAccess}
              showHeading={false}
            />
          </div>
        )}
      </section>
      <StatementList
        statements={data.statements}
        truncated={data.statements_truncated}
        versionHref={editTarget ? editVersionPath(data.blueprint.id, editTarget) : null}
      />
      <SchemaVerificationBlock
        version={editTarget || null}
        result={verify.data}
        isLoading={verify.isPending}
        error={verify.error}
        canExecute={canExecute}
        executeBlockedId={executeBlockedId}
        onVerify={(version) => verify.mutate(version)}
      />
      <RecoveryStages
        stages={stages}
        reconcileVersion={data.progress?.version ?? null}
        skipStatement={statementToSkip(data)}
        repairVersion={editTarget || null}
        canExecute={canExecute}
        executeBlockedId={executeBlockedId}
        isApplying={isApplying}
        stageNotes={diagnosis?.stageNotes}
        editHref={editVersionPath(data.blueprint.id, editTarget)}
        {...handlers}
      />
      <section className="flex flex-col gap-3" aria-label="Más detalle">
        <div
          className="flex flex-wrap gap-1 border-b border-border"
          role="tablist"
          aria-label="Intentos y estado de las bases"
        >
          <TabButton active={moreTab === 'attempts'} onClick={() => setMoreTab('attempts')}>
            Intentos y acciones
          </TabButton>
          <TabButton active={moreTab === 'databases'} onClick={() => setMoreTab('databases')}>
            Estado en todas las bases del blueprint
          </TabButton>
        </div>
        {moreTab === 'attempts' ? (
          <div role="tabpanel" aria-label="Intentos y acciones">
            <AttemptsTable attempts={data.attempts} showHeading={false} />
          </div>
        ) : (
          <div role="tabpanel" aria-label="Estado en todas las bases del blueprint">
            <BlueprintDatabasesBlock data={data} showHeading={false} />
          </div>
        )}
      </section>
    </>
  )
}

/** Esqueleto por bloque: el diagnóstico llega en una sola respuesta, pero cada bloque ocupa su sitio. */
function PanelSkeleton() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label="Cargando el diagnóstico">
      {[28, 20, 24, 16].map((height) => (
        <div
          key={height}
          className="animate-pulse rounded-lg bg-border"
          style={{ height: `${height * 4}px` }}
        />
      ))}
    </div>
  )
}

function OtherCauseNotice() {
  return (
    <Callout tone="warning" title="La cuarentena no viene de una migración">
      <p>
        Esta base quedó en cuarentena por otra causa (por ejemplo un clonado, un cambio de collation
        o el alta), así que no hay una migración que deshacer ni corregir aquí. El historial y las
        acciones de más abajo siguen disponibles.
      </p>
    </Callout>
  )
}

function HealthyNotice({ data, jobId }: { data: MigrationRecovery; jobId: number | null }) {
  return (
    <Callout
      tone="success"
      title="La base ya no está en cuarentena"
      action={
        <>
          <Link
            to={blueprintPath(data.blueprint.id)}
            className={buttonClassName({ variant: 'outline', size: 'sm' })}
          >
            Ver el blueprint
          </Link>
          {jobId !== null && (
            <Link
              to={jobReturnPath(data.blueprint.id, jobId)}
              className={buttonClassName({ variant: 'ghost', size: 'sm' })}
            >
              ← Volver a la ejecución #{jobId}
            </Link>
          )}
        </>
      }
    >
      <p>
        Si todavía falta corregir el SQL de la versión que falló, editala en el blueprint y después
        usá «Actualizar a la última».
      </p>
    </Callout>
  )
}
