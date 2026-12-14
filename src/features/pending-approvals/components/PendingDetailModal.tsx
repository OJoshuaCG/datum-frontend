import { useId, useState } from 'react'
import { Badge, Button, Callout, Modal } from '@/components/ui'
import {
  PENDING_APPROVAL_TYPES,
  type DestructiveMigrationDetail,
  type PendingApproval,
  type UnreviewedVersionDetail,
} from '@/lib/contracts'
import { formatUtcDateTime } from '@/lib/utils/format'
import {
  useDestructiveMigrationDetail,
  useUnreviewedVersionDetail,
} from '../hooks/use-pending-approvals'
import type { DecisionOutcome } from '../hooks/use-pending-approvals'
import {
  ALREADY_RESOLVED_NOTICE,
  DATA_ACCESS_ALREADY_RESOLVED_NOTICE,
  REVIEW_CHANGED_NOTICE,
  SQL_CHANGED_NOTICE,
  blockedReasonMessage,
  pendingTypeLabel,
} from '../messages'
import { DestructiveMigrationSection } from './DestructiveMigrationSection'
import { PendingDecisionDialog, type DecisionKind } from './PendingDecisionDialog'
import { UnreviewedVersionSection } from './UnreviewedVersionSection'
import { migrationIdOf } from '../pending-item'

interface PendingDetailModalProps {
  item: PendingApproval
  /** Con un aviso cuando se cierra por una causa que la lista debe contar (otra persona decidió). */
  onClose: (notice?: string) => void
}

/**
 * Detalle de un pendiente y punto de decisión. Muestra solo lo que el backend devolvió.
 *
 * Las migraciones destructivas se leen aparte (`detail_path`): el ítem de la lista no trae ni
 * acciones ni SQL, y lo que se aprueba es el SQL que se ve acá, atado a su huella. Los botones
 * salen de `actions` y de `can_decide`: sin `actions.reject` no hay «Rechazar» (las destructivas
 * hoy no se rechazan), y con `can_decide=false` no hay ningún botón, solo el motivo.
 */
export function PendingDetailModal({ item, onClose }: PendingDetailModalProps) {
  // Se guarda el detalle que la persona tenía en pantalla al pulsar el botón: aunque la consulta se
  // refresque con el diálogo abierto, la huella que viaja es la del SQL que se leyó al decidir.
  const [pendingDecision, setPendingDecision] = useState<{
    kind: DecisionKind
    detailSeen: DestructiveMigrationDetail | undefined
    reviewSeen: UnreviewedVersionDetail | undefined
  } | null>(null)
  const [sqlChanged, setSqlChanged] = useState(false)
  // Distingue el aviso del SQL destructivo del de una revisión (mismo hecho, otra huella).
  const [reviewChanged, setReviewChanged] = useState(false)
  const blockedId = useId()

  const isDestructive = item.type === PENDING_APPROVAL_TYPES.destructiveMigration
  const detailQuery = useDestructiveMigrationDetail(isDestructive ? migrationIdOf(item) : null)
  const destructiveDetail = detailQuery.data

  const isReview =
    item.type === PENDING_APPROVAL_TYPES.baselineReview ||
    item.type === PENDING_APPROVAL_TYPES.captureReview
  const reviewQuery = useUnreviewedVersionDetail(isReview ? migrationIdOf(item) : null)
  const reviewDetail = reviewQuery.data

  // Las destructivas y las revisiones deciden con el detalle (acciones y permiso del momento de
  // abrirlo): el ítem de la lista trae `actions` en null.
  const decidesFromDetail = isDestructive || isReview
  const detailActions = isDestructive ? destructiveDetail?.actions : reviewDetail?.actions
  const actions = decidesFromDetail ? detailActions : item.actions
  const detailCanDecide = isDestructive ? destructiveDetail?.can_decide : reviewDetail?.can_decide
  const canDecide = decidesFromDetail ? (detailCanDecide ?? false) : item.can_decide
  const blockedReason = isDestructive
    ? destructiveDetail?.blocked_reason
    : isReview
      ? reviewDetail?.blocked_reason
      : item.blocked_reason
  const detailPending =
    (isDestructive && destructiveDetail === undefined) || (isReview && reviewDetail === undefined)
  const canApprove = canDecide && Boolean(actions?.approve)
  const isDataAccess = item.type === PENDING_APPROVAL_TYPES.dataAccess
  const canReject = canDecide && Boolean(actions?.reject)

  const handleOutcome = (outcome: DecisionOutcome) => {
    if (outcome === 'done') onClose()
    else if (outcome === 'already_resolved')
      onClose(isDataAccess ? DATA_ACCESS_ALREADY_RESOLVED_NOTICE : ALREADY_RESOLVED_NOTICE)
    else if (outcome === 'sql_changed') {
      setReviewChanged(isReview)
      // El detalle se recarga solo (la mutación lo invalidó); hay que leerlo de nuevo antes de aprobar.
      setSqlChanged(true)
      setPendingDecision(null)
    }
    // `failed`: el diálogo queda abierto con el error ya avisado en el toast.
  }

  return (
    <>
      <Modal
        open
        onClose={() => onClose()}
        title={item.title}
        description={pendingTypeLabel(item.type)}
        size="lg"
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => onClose()}>
              Cerrar
            </Button>
            {canReject && (
              <Button
                variant="danger-soft"
                onClick={() =>
                  setPendingDecision({
                    kind: 'reject',
                    detailSeen: destructiveDetail,
                    reviewSeen: reviewDetail,
                  })
                }
              >
                Rechazar
              </Button>
            )}
            {canApprove && (
              <Button
                variant={isDestructive ? 'danger-soft' : 'primary'}
                onClick={() =>
                  setPendingDecision({
                    kind: 'approve',
                    detailSeen: destructiveDetail,
                    reviewSeen: reviewDetail,
                  })
                }
              >
                Aprobar
              </Button>
            )}
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          {sqlChanged && (
            <Callout tone="warning" title="El SQL cambió">
              <p>{reviewChanged ? REVIEW_CHANGED_NOTICE : SQL_CHANGED_NOTICE}</p>
            </Callout>
          )}

          <p className="text-sm text-foreground">{item.summary}</p>

          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Tipo</dt>
              <dd>
                <Badge tone="neutral">{pendingTypeLabel(item.type)}</Badge>
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Lo pidió</dt>
              <dd className="text-foreground">{item.requested_by?.username ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Fecha</dt>
              <dd className="text-foreground">{formatUtcDateTime(item.created_at)}</dd>
            </div>
            {item.expires_at && (
              <div>
                <dt className="text-muted-foreground">Vence</dt>
                <dd className="text-foreground">{formatUtcDateTime(item.expires_at)}</dd>
              </div>
            )}
          </dl>

          {isDestructive && (
            <DestructiveMigrationSection
              detail={destructiveDetail}
              isLoading={detailQuery.isLoading}
              error={detailQuery.error}
              onRetry={() => void detailQuery.refetch()}
            />
          )}

          {isReview && (
            <UnreviewedVersionSection
              detail={reviewDetail}
              isLoading={reviewQuery.isLoading}
              error={reviewQuery.error}
              onRetry={() => void reviewQuery.refetch()}
            />
          )}

          {!canDecide && !detailPending && (
            <Callout tone="info" title="No podés decidir este pendiente" id={blockedId}>
              <p>{blockedReasonMessage(blockedReason)}</p>
            </Callout>
          )}
        </div>
      </Modal>

      {pendingDecision !== null && (
        <PendingDecisionDialog
          item={item}
          kind={pendingDecision.kind}
          destructiveDetail={pendingDecision.detailSeen}
          reviewDetail={pendingDecision.reviewSeen}
          onClose={() => setPendingDecision(null)}
          onOutcome={handleOutcome}
        />
      )}
    </>
  )
}
