import { toApiError } from '@/lib/api/errors'
import {
  SELF_APPROVAL_FORBIDDEN_CODE,
  PENDING_APPROVAL_TYPES,
  PENDING_BATCH_PROOF_EXPIRED_CODE,
  REVIEW_CHECKSUM_CHANGED_CODE,
} from '@/lib/contracts'
import { destructiveApprovalMessage } from '@/features/destructive-approvals/messages'

/** Ruta de la bandeja. Una sola fuente para el menú, el router y los enlaces. */
export const PENDING_APPROVALS_PATH = '/pending-approvals'

/** Parámetro de la URL con la clave del ítem abierto (`<tipo>:<id>`): el detalle se comparte. */
export const PENDING_ITEM_PARAM = 'item'

/** Nombre corto de cada tipo, para filtros y etiquetas. Un tipo desconocido se muestra crudo. */
const TYPE_LABELS: Record<string, string> = {
  [PENDING_APPROVAL_TYPES.destructiveMigration]: 'Migración destructiva',
  [PENDING_APPROVAL_TYPES.accessElevation]: 'Elevación de acceso',
  [PENDING_APPROVAL_TYPES.capabilityGrant]: 'Capacidad puntual',
  [PENDING_APPROVAL_TYPES.dataAccess]: 'Acceso a datos',
  [PENDING_APPROVAL_TYPES.baselineReview]: 'Baseline sin revisar',
  [PENDING_APPROVAL_TYPES.captureReview]: 'Captura de SELECT sin revisar',
}

export function pendingTypeLabel(type: string): string {
  return TYPE_LABELS[type] ?? type
}

/** Qué hace «Aprobar» en cada tipo, dicho en una frase para el diálogo de confirmación. */
const APPROVE_EFFECTS: Record<string, string> = {
  [PENDING_APPROVAL_TYPES.destructiveMigration]:
    'Habilita ejecutar este SQL destructivo en todas las bases protegidas del blueprint.',
  [PENDING_APPROVAL_TYPES.accessElevation]:
    'Aplica la elevación: la persona recibe el acceso pedido.',
  [PENDING_APPROVAL_TYPES.capabilityGrant]: 'Activa la capacidad puntual para esa persona.',
  [PENDING_APPROVAL_TYPES.dataAccess]: 'Abre la lectura de datos de esa base.',
  [PENDING_APPROVAL_TYPES.baselineReview]:
    'Da por revisado el DDL capturado del motor: la versión podrá aplicarse y promoverse a un canal.',
  [PENDING_APPROVAL_TYPES.captureReview]:
    'Autoriza que esta versión ejecute sus SELECT y guarde cifrados los datos que devuelven.',
}

const REJECT_EFFECTS: Record<string, string> = {
  [PENDING_APPROVAL_TYPES.accessElevation]:
    'La solicitud se cierra sin aplicar nada y no se puede reabrir.',
  [PENDING_APPROVAL_TYPES.capabilityGrant]:
    'La solicitud se cierra sin activar nada y no se puede reabrir.',
  [PENDING_APPROVAL_TYPES.dataAccess]:
    'El pedido se cancela y la lectura de datos sigue cerrada. Hay que volver a pedirla.',
}

/** Texto de lo que bloquea cada versión sin revisar, a partir de los códigos del backend. */
const BLOCK_LABELS: Record<string, string> = {
  apply: 'aplicar',
  rollback: 'revertir',
  stamp: 'sellar',
  release_channel: 'promover a un canal',
}

export function blocksSummary(blocks: readonly string[]): string {
  return blocks.map((block) => BLOCK_LABELS[block] ?? block).join(', ')
}

export function approveEffect(type: string): string {
  return APPROVE_EFFECTS[type] ?? 'Aprueba este pendiente.'
}

export function rejectEffect(type: string): string {
  return REJECT_EFFECTS[type] ?? 'Rechaza este pendiente.'
}

/** Código que el backend manda cuando quien pidió el acceso a datos intenta aprobarlo. */
const OWN_DATA_ACCESS_REQUEST_CODE = 'data_access.self_approval_forbidden'

/**
 * Por qué no se puede decidir, a partir del `blocked_reason` del backend (nunca de su prosa).
 * Un código desconocido cae en un texto genérico: no se inventa un motivo.
 */
export function blockedReasonMessage(reason: string | null | undefined): string {
  if (reason === OWN_DATA_ACCESS_REQUEST_CODE) {
    return 'Pediste este acceso vos: lo tiene que aprobar otra persona.'
  }
  if (reason === SELF_APPROVAL_FORBIDDEN_CODE) {
    return (
      destructiveApprovalMessage(reason) ??
      'Escribiste o editaste esto: lo tiene que aprobar otra persona.'
    )
  }
  return 'No podés decidir este pendiente con tu acceso actual.'
}

/** Aviso cuando el SQL cambió mientras se revisaba: se recargó y hay que leerlo de nuevo. */
export const SQL_CHANGED_NOTICE =
  'El SQL cambió mientras lo revisabas. Ya cargamos la versión nueva: leela y aprobala de nuevo si corresponde. No se aprobó nada.'

/** Aviso de un acceso a datos que otra persona ya aprobó, canceló o rechazó. */
export const DATA_ACCESS_ALREADY_RESOLVED_NOTICE =
  'Esta solicitud de acceso a datos ya fue resuelta por otra persona. Actualizamos la lista y no se cambió nada.'

/** Aviso cuando otra persona se adelantó (409 por doble aprobación, o 404 porque ya no existe). */
export const ALREADY_RESOLVED_NOTICE =
  'Este pendiente ya fue resuelto o dejó de existir. Actualizamos la lista.'

/**
 * ¿La bandeja respondió 403? Se mira solo el status: el contrato dice «403 si no ves ningún tipo»
 * sin fijar un código, y con otro código `isAccessForbidden` lo trataría como un fallo reintentable
 * (un «Reintentar» que siempre vuelve a dar 403).
 */
export function isPendingForbidden(error: unknown): boolean {
  return error !== null && error !== undefined && toApiError(error).status === 403
}

/** Aviso de que la huella de la revisión ya no coincide: el SQL se editó mientras se revisaba. */
export const REVIEW_CHANGED_NOTICE =
  'El SQL cambió mientras lo revisabas. Ya cargamos la versión nueva: leela y aprobala de nuevo si corresponde. No se aprobó nada.'

// ── Aprobación en lote ──────────────────────────────────────────────────────────────────────

/** Qué hace «Aprobar» sobre un lote de cada tipo, para el encabezado del diálogo. */
const BATCH_EFFECTS: Record<string, string> = {
  [PENDING_APPROVAL_TYPES.destructiveMigration]:
    'Habilita ejecutar cada SQL destructivo en las bases protegidas de su blueprint.',
  [PENDING_APPROVAL_TYPES.baselineReview]:
    'Da por revisado el DDL de cada baseline: podrán aplicarse y promoverse a un canal.',
  [PENDING_APPROVAL_TYPES.captureReview]:
    'Autoriza que cada versión ejecute sus SELECT y guarde cifrados los datos que devuelven.',
}

export function batchEffect(type: string): string {
  return BATCH_EFFECTS[type] ?? 'Aprueba los pendientes seleccionados.'
}

/** Por qué un ítem de la vista previa quedó bloqueado, desde su `blocked_code`. */
export function batchBlockedMessage(code: string | null | undefined): string {
  switch (code) {
    case SELF_APPROVAL_FORBIDDEN_CODE:
      return 'Escribiste o editaste esta versión: la tiene que aprobar otra persona.'
    case 'access.forbidden':
      return 'No tenés permiso para aprobar esta versión.'
    case 'pending_batch.item_not_found':
      return 'Ya no existe o dejó de estar pendiente.'
    case 'pending_batch.type_mismatch':
      return 'Cambió de tipo desde que la seleccionaste.'
    default:
      return 'No se puede aprobar ahora.'
  }
}

/** Mensaje de un ítem que falló al aprobar el lote; el del backend es seguro de mostrar. */
export function batchItemErrorMessage(code: string, backendMessage: string): string {
  if (code === REVIEW_CHECKSUM_CHANGED_CODE) {
    return 'El SQL cambió después de la vista previa: no se aprobó. Revisalo de nuevo.'
  }
  if (code === PENDING_BATCH_PROOF_EXPIRED_CODE) {
    return 'La vista previa venció (15 min): repetila y revisá otra vez.'
  }
  return backendMessage
}

export function pluralItems(count: number): string {
  return count === 1 ? '1 pendiente' : `${count} pendientes`
}
