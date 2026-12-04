import { toApiError } from '@/lib/api/errors'
import { SELF_APPROVAL_FORBIDDEN_CODE, PENDING_APPROVAL_TYPES } from '@/lib/contracts'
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
}

const REJECT_EFFECTS: Record<string, string> = {
  [PENDING_APPROVAL_TYPES.accessElevation]:
    'La solicitud se cierra sin aplicar nada y no se puede reabrir.',
  [PENDING_APPROVAL_TYPES.capabilityGrant]:
    'La solicitud se cierra sin activar nada y no se puede reabrir.',
  [PENDING_APPROVAL_TYPES.dataAccess]:
    'El pedido se cancela y la lectura de datos sigue cerrada. Hay que volver a pedirla.',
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
/**
 * Un pedido de acceso a datos no se rechaza desde la bandeja: su único «rechazo» es el `DELETE` del
 * acceso, que también revoca un acceso ya aprobado por otra persona entre la carga y el clic. Hasta
 * que el backend confirme el estado del pedido, se rechaza desde la pantalla de la base.
 */
export const DATA_ACCESS_REJECT_NOTICE =
  'Para rechazar este pedido, usá la sección de acceso a datos de la base en «Bases de datos».'

export const SQL_CHANGED_NOTICE =
  'El SQL cambió mientras lo revisabas. Ya cargamos la versión nueva: leela y aprobala de nuevo si corresponde. No se aprobó nada.'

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
