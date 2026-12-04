import { useState } from 'react'
import { Button, Callout, Input, Modal, Textarea } from '@/components/ui'
import {
  APPROVAL_REASON_MAX_LENGTH,
  APPROVAL_REASON_MIN_LENGTH,
  dataAccessDetailSchema,
  PENDING_APPROVAL_TYPES,
  type DestructiveMigrationDetail,
  type PendingApproval,
} from '@/lib/contracts'
import type { PendingDecision } from '../api/pending-approvals.api'
import { useDecidePending, type DecisionOutcome } from '../hooks/use-pending-approvals'
import { approveEffect, rejectEffect } from '../messages'

export type DecisionKind = 'approve' | 'reject'

interface PendingDecisionDialogProps {
  item: PendingApproval
  kind: DecisionKind
  /** Detalle leído de una migración destructiva: de ahí salen el SQL firmado y el nombre a repetir. */
  destructiveDetail?: DestructiveMigrationDetail
  onClose: () => void
  onOutcome: (outcome: DecisionOutcome) => void
}

/**
 * Convierte el ítem en lo que necesita el endpoint existente de su tipo. Devuelve `null` si falta
 * algo que el backend debía mandar (p. ej. el detalle de una destructiva): sin eso no se decide,
 * porque lo que se firma no se vería.
 */
function buildDecision(
  item: PendingApproval,
  kind: DecisionKind,
  reason: string,
  destructiveDetail: DestructiveMigrationDetail | undefined,
): PendingDecision | null {
  const id = Number(item.key.split(':')[1])
  switch (item.type) {
    case PENDING_APPROVAL_TYPES.accessElevation:
    case PENDING_APPROVAL_TYPES.capabilityGrant:
      if (!Number.isInteger(id)) return null
      return { kind, type: item.type, id, reason }
    case PENDING_APPROVAL_TYPES.dataAccess: {
      const parsed = dataAccessDetailSchema.safeParse(item.detail)
      if (!parsed.success) return null
      return { kind, type: item.type, managedDatabaseId: parsed.data.managed_database_id }
    }
    case PENDING_APPROVAL_TYPES.destructiveMigration:
      // Solo se aprueba (el backend no tiene rechazo) y siempre atado a la huella que se vio.
      if (kind !== 'approve' || !destructiveDetail) return null
      return {
        kind,
        type: item.type,
        migrationId: destructiveDetail.migration_id,
        modelId: destructiveDetail.model_id,
        version: destructiveDetail.version,
        expectedSqlHash: destructiveDetail.sql_hash,
        reason,
      }
    default:
      return null
  }
}

/**
 * Confirmación de aprobar o rechazar un pendiente. Las destructivas piden una confirmación
 * reforzada —repetir el nombre del blueprint— y un motivo obligatorio; el resto, un motivo opcional.
 * El nombre repetido NO viaja al servidor: es fricción de pantalla, igual que en el flujo de
 * aprobación por blueprint.
 */
export function PendingDecisionDialog({
  item,
  kind,
  destructiveDetail,
  onClose,
  onOutcome,
}: PendingDecisionDialogProps) {
  const [reason, setReason] = useState('')
  const [typedName, setTypedName] = useState('')
  const decide = useDecidePending({ onOutcome })

  const isDestructive = item.type === PENDING_APPROVAL_TYPES.destructiveMigration
  const confirmWord = isDestructive ? (destructiveDetail?.model_name ?? null) : null
  const trimmedReason = reason.trim()
  const reasonIsRequired = isDestructive
  const reasonIsValid = reasonIsRequired
    ? trimmedReason.length >= APPROVAL_REASON_MIN_LENGTH &&
      trimmedReason.length <= APPROVAL_REASON_MAX_LENGTH
    : trimmedReason.length <= APPROVAL_REASON_MAX_LENGTH
  const reinforcedConfirmationMet =
    confirmWord === null ? !isDestructive : typedName === confirmWord
  const decision = buildDecision(item, kind, trimmedReason, destructiveDetail)
  const canSubmit =
    decision !== null && reasonIsValid && reinforcedConfirmationMet && !decide.isPending

  const submit = () => {
    // Segundo cinturón contra el doble clic: el botón ya se deshabilita, pero un Enter repetido
    // o un clic en el mismo tick entran antes de que React lo repinte.
    if (!canSubmit || decision === null || decide.isPending) return
    decide.mutate(decision)
  }

  const isApprove = kind === 'approve'
  const title = isApprove ? `Aprobar: ${item.title}` : `Rechazar: ${item.title}`
  const reasonHint = reasonIsRequired
    ? `Entre ${APPROVAL_REASON_MIN_LENGTH} y ${APPROVAL_REASON_MAX_LENGTH} caracteres. Queda en la auditoría.`
    : 'Opcional. Queda en la auditoría.'
  // Los tipos que no reciben motivo en su endpoint (acceso a datos) no muestran el campo.
  const acceptsReason = item.type !== PENDING_APPROVAL_TYPES.dataAccess

  return (
    <Modal
      open
      onClose={decide.isPending ? () => undefined : onClose}
      title={title}
      description={isApprove ? approveEffect(item.type) : rejectEffect(item.type)}
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={decide.isPending}>
            Cancelar
          </Button>
          <Button
            variant={isApprove && !isDestructive ? 'primary' : 'danger'}
            onClick={submit}
            disabled={!canSubmit}
            isLoading={decide.isPending}
          >
            {isApprove ? 'Aprobar' : 'Rechazar'}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {isDestructive && (
          <Callout tone="warning" title="Esto habilita un SQL destructivo">
            <p>
              Aprobar permite ejecutar este SQL —que puede borrar datos o estructura— en las bases
              protegidas del blueprint. Aprobás exactamente el SQL que viste: si cambia, no se
              aprueba nada.
            </p>
          </Callout>
        )}

        {acceptsReason && (
          <Textarea
            label={isApprove ? 'Motivo de la aprobación' : 'Motivo del rechazo'}
            rows={3}
            maxLength={APPROVAL_REASON_MAX_LENGTH}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            hint={reasonHint}
            required={reasonIsRequired}
          />
        )}

        {confirmWord !== null && (
          <Input
            label={`Escribí «${confirmWord}» para confirmar`}
            value={typedName}
            onChange={(event) => setTypedName(event.target.value)}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            hint="Es el nombre del blueprint. Solo confirma en pantalla: no se envía."
          />
        )}
      </div>
    </Modal>
  )
}
