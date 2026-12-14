import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  Badge,
  Button,
  Callout,
  Checkbox,
  ErrorState,
  Input,
  Modal,
  Spinner,
  Textarea,
} from '@/components/ui'
import { ForbiddenState } from '@/features/auth'
import {
  APPROVAL_REASON_MAX_LENGTH,
  APPROVAL_REASON_MIN_LENGTH,
  BATCH_PREVIEW_ALREADY_DONE,
  BATCH_PREVIEW_READY,
  BATCH_RESULT_ALREADY_DONE,
  BATCH_RESULT_APPROVED,
  BATCH_RESULT_FAILED,
  destructiveMigrationDetailSchema,
  PENDING_APPROVAL_TYPES,
  PENDING_BATCH_PROOF_EXPIRED_CODE,
  unreviewedVersionDetailSchema,
  type BatchPreviewItem,
  type PendingBatchApproveItemInput,
  type PendingBatchResult,
  type PendingBatchResultItem,
} from '@/lib/contracts'
import { formatUtcDateTime } from '@/lib/utils/format'
import { useApprovePendingBatch, useBatchPreview } from '../hooks/use-pending-approvals'
import {
  batchBlockedMessage,
  batchEffect,
  batchItemErrorMessage,
  isPendingForbidden,
  pendingTypeLabel,
  pluralItems,
} from '../messages'
import { DestructiveMigrationSection } from './DestructiveMigrationSection'
import { UnreviewedVersionContent } from './UnreviewedVersionSection'

interface PendingBatchDialogProps {
  /** Tipo de la pestaña: un lote nunca mezcla tipos. */
  type: string
  /** `migration_id` de lo seleccionado (1 a 50). */
  migrationIds: readonly number[]
  /** `finished` es `true` si el lote llegó a aprobarse (aunque sea en parte): la lista se recarga. */
  onClose: (finished: boolean) => void
}

/** Un ítem de la vista previa listo para aprobar: trae huella, prueba y el SQL que se muestra. */
interface ApprovableItem {
  item: BatchPreviewItem
  input: PendingBatchApproveItemInput
  selectCount: number
}

function versionLabel(item: {
  version?: string | null
  model_name?: string | null
  migration_id: number
}) {
  const version = item.version ?? `#${item.migration_id}`
  return item.model_name ? `${item.model_name} · ${version}` : version
}

/**
 * Aprobación en lote de una pestaña (api-reference §26.3): vista previa → revisión del SQL →
 * confirmación → resultado parcial.
 *
 * Reglas que el diálogo hace cumplir:
 * - Lo que se aprueba es exactamente lo que se muestra: cada ítem viaja con la huella y la prueba
 *   de la vista previa, y uno sin SQL legible no se puede aprobar.
 * - Las capturas de SELECT y las destructivas piden además repetir cuántos ítems se aprueban, para
 *   que nadie confirme un lote sin haber mirado de qué tamaño es.
 * - El resultado es PARCIAL: lo aprobado queda aprobado, lo que falló se explica y se puede volver
 *   a revisar (nueva vista previa solo de esos ítems). Una prueba vencida (410) también se rehace así.
 */
export function PendingBatchDialog({ type, migrationIds, onClose }: PendingBatchDialogProps) {
  const [activeIds, setActiveIds] = useState<readonly number[]>(migrationIds)
  const [result, setResult] = useState<PendingBatchResult | null>(null)
  const [reviewed, setReviewed] = useState(false)
  const [typedCount, setTypedCount] = useState('')
  const [reason, setReason] = useState('')
  const resultHeadingRef = useRef<HTMLHeadingElement>(null)
  const reasonId = useId()

  const preview = useBatchPreview(type, activeIds, result === null)
  const approve = useApprovePendingBatch(setResult)

  const isDestructive = type === PENDING_APPROVAL_TYPES.destructiveMigration
  const isCapture = type === PENDING_APPROVAL_TYPES.captureReview
  const needsTypedCount = isDestructive || isCapture

  const approvable = useMemo<ApprovableItem[]>(() => {
    const items = preview.data?.items ?? []
    return items.flatMap((item) => {
      if (item.status !== BATCH_PREVIEW_READY || !item.expected_hash || !item.review_proof)
        return []
      const input: PendingBatchApproveItemInput = {
        migrationId: item.migration_id,
        expectedHash: item.expected_hash,
        reviewProof: item.review_proof,
      }
      if (isDestructive) {
        const parsed = destructiveMigrationDetailSchema.safeParse(item.detail)
        return parsed.success ? [{ item, input, selectCount: 0 }] : []
      }
      const parsed = unreviewedVersionDetailSchema.safeParse(item.detail)
      return parsed.success ? [{ item, input, selectCount: parsed.data.select_count }] : []
    })
  }, [preview.data, isDestructive])

  const modelNameById = new Map<number, string>(
    (preview.data?.items ?? []).flatMap((item) =>
      item.model_name ? [[item.migration_id, item.model_name] as [number, string]] : [],
    ),
  )
  const approvableIds = new Set(approvable.map((entry) => entry.item.migration_id))
  const totalSelects = approvable.reduce((sum, entry) => sum + entry.selectCount, 0)
  const approvableCount = approvable.length

  const trimmedReason = reason.trim()
  // El motivo solo es obligatorio en las destructivas; en las demás es opcional pero acotado.
  const minimumReasonLength = isDestructive ? APPROVAL_REASON_MIN_LENGTH : 0
  const reasonIsValid =
    trimmedReason.length >= minimumReasonLength &&
    trimmedReason.length <= APPROVAL_REASON_MAX_LENGTH
  const countConfirmed = !needsTypedCount || typedCount.trim() === String(approvableCount)
  const canSubmit =
    approvableCount > 0 && reviewed && reasonIsValid && countConfirmed && !approve.isPending

  const submit = () => {
    // Segundo cinturón contra el doble clic: el botón ya se deshabilita, pero un Enter repetido
    // entra antes de que React repinte.
    if (!canSubmit || approve.isPending) return
    approve.mutate({
      type,
      reason: trimmedReason,
      items: approvable.map((entry) => entry.input),
    })
  }

  // Al llegar el resultado el foco pasa a su título: quien navega con teclado o lector de pantalla
  // lo oye sin tener que buscar qué pasó con el botón que acaba de desaparecer.
  useEffect(() => {
    if (result) resultHeadingRef.current?.focus()
  }, [result])

  const failedResults =
    result?.results.filter((entry) => entry.status === BATCH_RESULT_FAILED) ?? []
  const proofExpired = failedResults.some(
    (entry) => entry.error?.code === PENDING_BATCH_PROOF_EXPIRED_CODE,
  )

  // Nueva vista previa solo de lo que falló: las pruebas se rehacen y el SQL se vuelve a leer.
  const reviewFailedAgain = () => {
    setActiveIds(failedResults.map((entry) => entry.migration_id))
    setResult(null)
    setReviewed(false)
    setTypedCount('')
  }

  const closeAfter = () => onClose(result !== null && result.approved_count > 0)

  const title = `Aprobar en lote: ${pendingTypeLabel(type)}`

  const footer = result ? (
    <div className="flex flex-wrap justify-end gap-2">
      {failedResults.length > 0 && (
        <Button variant="outline" onClick={reviewFailedAgain}>
          Revisar de nuevo los que fallaron ({failedResults.length})
        </Button>
      )}
      <Button variant="primary" onClick={closeAfter}>
        Cerrar
      </Button>
    </div>
  ) : (
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="ghost" onClick={closeAfter} disabled={approve.isPending}>
        Cancelar
      </Button>
      <Button
        variant={isDestructive ? 'danger' : 'primary'}
        onClick={submit}
        disabled={!canSubmit}
        isLoading={approve.isPending}
      >
        {`Aprobar ${approvableCount > 0 ? approvableCount : ''}`.trim()}
      </Button>
    </div>
  )

  return (
    <Modal
      open
      onClose={approve.isPending ? () => undefined : closeAfter}
      title={title}
      description={batchEffect(type)}
      size="lg"
      footer={footer}
    >
      <div className="flex flex-col gap-4">
        {result ? (
          <BatchResult
            result={result}
            headingRef={resultHeadingRef}
            proofExpired={proofExpired}
            modelNameById={modelNameById}
          />
        ) : preview.isFetching ? (
          <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner className="h-4 w-4" label="Preparando la vista previa" /> Preparando la vista
            previa del SQL…
          </div>
        ) : preview.isError ? (
          isPendingForbidden(preview.error) ? (
            <ForbiddenState title="No podés aprobar este lote" />
          ) : (
            <ErrorState
              error={preview.error}
              onRetry={() => void preview.refetch()}
              title="No se pudo preparar la vista previa"
            />
          )
        ) : preview.data ? (
          <>
            <p role="status" className="text-sm text-foreground">
              {approvableCount === 0
                ? 'Ninguno de los seleccionados se puede aprobar ahora.'
                : `Se aprobarán ${pluralItems(approvableCount)}.`}{' '}
              <span className="text-muted-foreground">
                La vista previa vale hasta {formatUtcDateTime(preview.data.proof_expires_at)}.
              </span>
            </p>

            {isCapture && approvableCount > 0 && (
              <Callout tone="warning" title="Esto autoriza guardar datos de negocio">
                <p>
                  Estas {approvableCount} versiones ejecutan {totalSelects} consultas SELECT y
                  guardan cifrado lo que devuelven. Abrí cada una y leé sus consultas antes de
                  confirmar.
                </p>
              </Callout>
            )}
            {isDestructive && approvableCount > 0 && (
              <Callout tone="warning" title="Esto habilita SQL destructivo">
                <p>
                  Cada SQL puede borrar datos o estructura en las bases protegidas de su blueprint.
                  Aprobás exactamente el SQL que ves: si cambia, ese ítem no se aprueba.
                </p>
              </Callout>
            )}

            <ul className="flex flex-col gap-2" aria-label="Pendientes del lote">
              {preview.data.items.map((item) => {
                const isApprovable = approvableIds.has(item.migration_id)
                return (
                  <li key={item.migration_id} className="rounded-card border border-border p-3">
                    <PreviewItem
                      item={item}
                      isApprovable={isApprovable}
                      isDestructive={isDestructive}
                    />
                  </li>
                )
              })}
            </ul>

            {approvableCount > 0 && (
              <div className="flex flex-col gap-4">
                <Textarea
                  id={reasonId}
                  label={isDestructive ? 'Motivo de la aprobación' : 'Motivo (opcional)'}
                  rows={3}
                  maxLength={APPROVAL_REASON_MAX_LENGTH}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  hint={
                    isDestructive
                      ? `Entre ${APPROVAL_REASON_MIN_LENGTH} y ${APPROVAL_REASON_MAX_LENGTH} caracteres. Es común a todo el lote y queda en la auditoría.`
                      : 'Es común a todo el lote y queda en la auditoría.'
                  }
                  required={isDestructive}
                />
                <Checkbox
                  label={
                    isCapture
                      ? `Revisé las ${totalSelects} consultas de estas ${approvableCount} versiones`
                      : `Revisé el SQL de ${pluralItems(approvableCount)}`
                  }
                  checked={reviewed}
                  onChange={(event) => setReviewed(event.target.checked)}
                />
                {needsTypedCount && (
                  <Input
                    label={`Escribí ${approvableCount} para confirmar`}
                    value={typedCount}
                    onChange={(event) => setTypedCount(event.target.value)}
                    inputMode="numeric"
                    autoComplete="off"
                    hint="Es la cantidad de pendientes que se aprueban. Solo confirma en pantalla: no se envía."
                  />
                )}
              </div>
            )}
          </>
        ) : null}
      </div>
    </Modal>
  )
}

/** Una fila de la vista previa: estado, motivo si no se aprueba y, si se aprueba, su SQL plegable. */
function PreviewItem({
  item,
  isApprovable,
  isDestructive,
}: {
  item: BatchPreviewItem
  isApprovable: boolean
  isDestructive: boolean
}) {
  const label = versionLabel(item)
  const alreadyDone = item.status === BATCH_PREVIEW_ALREADY_DONE

  let statusBadge = <Badge tone="error">Bloqueado</Badge>
  let statusNote: string | null = batchBlockedMessage(item.blocked_code)
  if (isApprovable) {
    statusBadge = <Badge tone="success">Listo para aprobar</Badge>
    statusNote = null
  } else if (alreadyDone) {
    statusBadge = <Badge tone="neutral">Ya aprobado</Badge>
    statusNote = 'Alguien ya lo aprobó: no se vuelve a aprobar.'
  } else if (item.status === BATCH_PREVIEW_READY) {
    // El backend lo dio por listo pero la respuesta no trae un SQL legible: sin verlo no se aprueba.
    statusNote = 'No se pudo leer su SQL desde la vista previa, así que no se puede aprobar.'
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 break-words text-sm font-medium text-foreground">{label}</span>
        {statusBadge}
      </div>
      {statusNote && <p className="text-xs text-muted-foreground">{statusNote}</p>}
      {isApprovable && (
        <details className="text-sm">
          <summary className="cursor-pointer rounded text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Ver el SQL<span className="sr-only"> de {label}</span>
          </summary>
          <div className="mt-3">
            <PreviewDetail item={item} isDestructive={isDestructive} />
          </div>
        </details>
      )}
    </div>
  )
}

function PreviewDetail({
  item,
  isDestructive,
}: {
  item: BatchPreviewItem
  isDestructive: boolean
}) {
  if (isDestructive) {
    const parsed = destructiveMigrationDetailSchema.safeParse(item.detail)
    if (!parsed.success) return null
    return (
      <DestructiveMigrationSection
        detail={parsed.data}
        isLoading={false}
        error={null}
        onRetry={() => undefined}
      />
    )
  }
  const parsed = unreviewedVersionDetailSchema.safeParse(item.detail)
  if (!parsed.success) return null
  return <UnreviewedVersionContent detail={parsed.data} hideDataWarning />
}

/** Resultado parcial: lo aprobado, lo que ya estaba hecho y lo que falló con su motivo. */
function BatchResult({
  result,
  headingRef,
  proofExpired,
  modelNameById,
}: {
  result: PendingBatchResult
  headingRef: React.RefObject<HTMLHeadingElement | null>
  proofExpired: boolean
  /** El resultado solo trae `model_id`; el nombre sale de la vista previa, por `migration_id`. */
  modelNameById: ReadonlyMap<number, string>
}) {
  // Un lote puede mezclar blueprints con la misma versión («V3»): sin el nombre no se distingue.
  const labelOf = (entry: PendingBatchResultItem) =>
    versionLabel({ ...entry, model_name: modelNameById.get(entry.migration_id) })
  const failed = result.results.filter((entry) => entry.status === BATCH_RESULT_FAILED)
  const alreadyDone = result.results.filter((entry) => entry.status === BATCH_RESULT_ALREADY_DONE)
  const approved = result.results.filter((entry) => entry.status === BATCH_RESULT_APPROVED)

  return (
    <div role="status" className="flex flex-col gap-4">
      <h3
        ref={headingRef}
        tabIndex={-1}
        className="text-base font-semibold text-foreground focus-visible:outline-none"
      >
        {result.failed_count === 0
          ? 'Lote aprobado'
          : result.approved_count > 0
            ? 'Lote aprobado en parte'
            : 'No se aprobó ninguno'}
      </h3>
      <p className="text-sm text-foreground">
        {result.approved_count} aprobados, {result.already_done_count} que ya estaban hechos y{' '}
        {result.failed_count} con error, de {result.total}.
      </p>

      {proofExpired && (
        <Callout tone="warning" title="La vista previa venció">
          <p>
            Pasaron más de 15 minutos. Repetí la vista previa de los que fallaron, leé su SQL de
            nuevo y aprobalos otra vez.
          </p>
        </Callout>
      )}

      {failed.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium text-foreground">Con error ({failed.length})</p>
          <ul className="flex flex-col gap-1.5 text-sm">
            {failed.map((entry) => (
              <li key={entry.migration_id} className="rounded-card border border-error/40 p-2">
                <span className="font-medium text-foreground">{labelOf(entry)}</span>
                <span className="block text-xs text-muted-foreground">
                  {entry.error
                    ? batchItemErrorMessage(entry.error.code, entry.error.message)
                    : 'No se pudo aprobar.'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {approved.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Aprobados: {approved.map((entry) => labelOf(entry)).join(', ')}.
        </p>
      )}
      {alreadyDone.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Ya estaban hechos: {alreadyDone.map((entry) => labelOf(entry)).join(', ')}.
        </p>
      )}
    </div>
  )
}
