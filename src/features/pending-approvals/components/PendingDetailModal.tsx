import { useId, useState } from 'react'
import { Badge, Button, Callout, Modal } from '@/components/ui'
import {
  PENDING_APPROVAL_TYPES,
  type DestructiveMigrationDetail,
  type PendingApproval,
} from '@/lib/contracts'
import { formatUtcDateTime } from '@/lib/utils/format'
import { useDestructiveMigrationDetail } from '../hooks/use-pending-approvals'
import type { DecisionOutcome } from '../hooks/use-pending-approvals'
import {
  ALREADY_RESOLVED_NOTICE,
  DATA_ACCESS_REJECT_NOTICE,
  SQL_CHANGED_NOTICE,
  blockedReasonMessage,
  pendingTypeLabel,
} from '../messages'
import { DestructiveMigrationSection } from './DestructiveMigrationSection'
import { PendingDecisionDialog, type DecisionKind } from './PendingDecisionDialog'

interface PendingDetailModalProps {
  item: PendingApproval
  /** Con un aviso cuando se cierra por una causa que la lista debe contar (otra persona decidió). */
  onClose: (notice?: string) => void
}

/** `migration_id` de una destructiva: viene en el `detail` de la lista. */
function migrationIdOf(item: PendingApproval): number | null {
  const raw = item.detail.migration_id
  return typeof raw === 'number' && Number.isInteger(raw) ? raw : null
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
  } | null>(null)
  const [sqlChanged, setSqlChanged] = useState(false)
  const blockedId = useId()

  const isDestructive = item.type === PENDING_APPROVAL_TYPES.destructiveMigration
  const detailQuery = useDestructiveMigrationDetail(isDestructive ? migrationIdOf(item) : null)
  const destructiveDetail = detailQuery.data

  // Las destructivas deciden con el detalle (acciones y permiso del momento de abrirlo).
  const actions = isDestructive ? destructiveDetail?.actions : item.actions
  const canDecide = isDestructive ? (destructiveDetail?.can_decide ?? false) : item.can_decide
  const blockedReason = isDestructive ? destructiveDetail?.blocked_reason : item.blocked_reason
  const detailPending = isDestructive && destructiveDetail === undefined
  const canApprove = canDecide && Boolean(actions?.approve)
  const isDataAccess = item.type === PENDING_APPROVAL_TYPES.dataAccess
  // Acceso a datos: sin «Rechazar» aquí (ver DATA_ACCESS_REJECT_NOTICE), aunque el backend lo ofrezca.
  const canReject = canDecide && Boolean(actions?.reject) && !isDataAccess

  const handleOutcome = (outcome: DecisionOutcome) => {
    if (outcome === 'done') onClose()
    else if (outcome === 'already_resolved') onClose(ALREADY_RESOLVED_NOTICE)
    else if (outcome === 'sql_changed') {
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
                  setPendingDecision({ kind: 'reject', detailSeen: destructiveDetail })
                }
              >
                Rechazar
              </Button>
            )}
            {canApprove && (
              <Button
                variant={isDestructive ? 'danger-soft' : 'primary'}
                onClick={() =>
                  setPendingDecision({ kind: 'approve', detailSeen: destructiveDetail })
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
              <p>{SQL_CHANGED_NOTICE}</p>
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

          {canDecide && isDataAccess && (
            <Callout tone="info" title="El rechazo no se hace desde acá">
              <p>{DATA_ACCESS_REJECT_NOTICE}</p>
            </Callout>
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
          onClose={() => setPendingDecision(null)}
          onOutcome={handleOutcome}
        />
      )}
    </>
  )
}
