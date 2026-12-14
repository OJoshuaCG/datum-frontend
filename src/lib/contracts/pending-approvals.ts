import { z } from 'zod'

/**
 * Bandeja «Pendientes» (`/pending-approvals`, api-reference §26): lo que hoy espera una
 * aprobación, de cuatro orígenes distintos, en una sola lista de SOLO LECTURA. Aprobar y rechazar
 * siguen siendo los endpoints que ya existían para cada tipo.
 *
 * `type` va como `string` y no como `z.enum`: si el backend suma un tipo nuevo, un enum duro
 * rechazaría el envelope entero y desaparecería la pantalla. La UI degrada mostrando el valor crudo.
 */

/** Tipos que la pantalla sabe decidir. Un tipo desconocido se lista pero no se puede decidir. */
export const PENDING_APPROVAL_TYPES = {
  destructiveMigration: 'destructive_migration',
  accessElevation: 'access_elevation',
  capabilityGrant: 'capability_grant',
  dataAccess: 'data_access',
  baselineReview: 'baseline_review',
  captureReview: 'capture_review',
} as const
export type PendingApprovalType =
  (typeof PENDING_APPROVAL_TYPES)[keyof typeof PENDING_APPROVAL_TYPES]

/** Orden de los filtros por tipo en pantalla. */
export const PENDING_APPROVAL_TYPE_LIST: readonly PendingApprovalType[] = [
  PENDING_APPROVAL_TYPES.destructiveMigration,
  PENDING_APPROVAL_TYPES.accessElevation,
  PENDING_APPROVAL_TYPES.capabilityGrant,
  PENDING_APPROVAL_TYPES.dataAccess,
  PENDING_APPROVAL_TYPES.baselineReview,
  PENDING_APPROVAL_TYPES.captureReview,
]

/** Tipos que se pueden aprobar en lote (api-reference §26.3). El resto se decide de a uno. */
export const PENDING_BATCHABLE_TYPES: readonly PendingApprovalType[] = [
  PENDING_APPROVAL_TYPES.destructiveMigration,
  PENDING_APPROVAL_TYPES.baselineReview,
  PENDING_APPROVAL_TYPES.captureReview,
]

/** Tope de ítems por lote (`BATCH_MAX_ITEMS` del backend): más de esto responde 422. */
export const PENDING_BATCH_MAX_ITEMS = 50

/** 410 de un ítem: la prueba de la vista previa venció (15 min); hay que pedirla de nuevo. */
export const PENDING_BATCH_PROOF_EXPIRED_CODE = 'pending_batch.proof_expired'
/** 409 de un ítem de revisión: el SQL cambió después de la vista previa. */
export const REVIEW_CHECKSUM_CHANGED_CODE = 'migration.review_checksum_changed'

/** Código del 409 cuando el SQL cambió entre que se leyó el detalle y se aprobó. */
export const PENDING_SQL_CHANGED_CODE = 'destructive_approval.sql_changed'
/** Código del 409 de una segunda aprobación del mismo SQL. */
export const PENDING_DUPLICATE_CODE = 'destructive_approval.duplicate'
/** Código del 409 al rechazar un acceso a datos que ya no estaba pendiente (nada se revocó). */
export const DATA_ACCESS_ALREADY_RESOLVED_CODE = 'data_access.already_resolved'

export const personRefSchema = z.object({
  id: z.number().int().nullish(),
  username: z.string().nullish(),
})

/** Un endpoint existente que decide el pendiente. */
export const pendingActionSchema = z.object({
  method: z.string(),
  path: z.string(),
  /** Los `null` los completa la persona (p. ej. `reason`); el resto se envía tal cual. */
  body_template: z.record(z.string(), z.unknown()).nullish(),
  requires_step_up: z.boolean(),
})
export type PendingAction = z.infer<typeof pendingActionSchema>

export const pendingActionsSchema = z.object({
  approve: pendingActionSchema.nullish(),
  /** `null` si el flujo no permite rechazar (migraciones destructivas hoy). */
  reject: pendingActionSchema.nullish(),
})

export const pendingApprovalSchema = z.object({
  key: z.string(),
  type: z.string(),
  title: z.string(),
  summary: z.string(),
  requested_by: personRefSchema.nullish(),
  created_at: z.string().nullish(),
  expires_at: z.string().nullish(),
  can_decide: z.boolean(),
  blocked_reason: z.string().nullish(),
  reinforced_confirmation: z.boolean(),
  /** Si viene, hay que leer ese detalle ANTES de aprobar. */
  detail_path: z.string().nullish(),
  actions: pendingActionsSchema,
  detail: z.record(z.string(), z.unknown()),
})
export type PendingApproval = z.infer<typeof pendingApprovalSchema>

export const pendingApprovalCountSchema = z.object({
  total: z.number().int(),
  by_type: z.record(z.string(), z.number().int()),
  /** Distingue «nada pendiente» (lista vacía con tipos) de «no lo ves» (sin tipos). */
  types_visible: z.array(z.string()),
})
export type PendingApprovalCount = z.infer<typeof pendingApprovalCountSchema>

export const affectedDatabaseSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  environment_slug: z.string().nullish(),
  cached_version: z.string().nullish(),
})

/** El SQL y los motivos de una migración destructiva pendiente, con la huella a aprobar. */
export const destructiveMigrationDetailSchema = z.object({
  migration_id: z.number().int(),
  model_id: z.number().int(),
  model_name: z.string(),
  version: z.string(),
  name: z.string(),
  direction: z.string(),
  /** Es el `expected_sql_hash` al aprobar. */
  sql_hash: z.string(),
  sql: z.string(),
  sql_mysql: z.string().nullish(),
  sql_postgresql: z.string().nullish(),
  reasons_by_engine: z.record(z.string(), z.array(z.string())),
  approval_status: z.string(),
  author: personRefSchema,
  last_sql_editor: personRefSchema,
  affected_databases: z.array(affectedDatabaseSchema),
  affected_databases_total: z.number().int(),
  can_decide: z.boolean(),
  blocked_reason: z.string().nullish(),
  actions: pendingActionsSchema,
})
export type DestructiveMigrationDetail = z.infer<typeof destructiveMigrationDetailSchema>

/** `detail` de un ítem `data_access`: lo único que hace falta para decidir. */
export const dataAccessDetailSchema = z.object({
  managed_database_id: z.number().int(),
  database_name: z.string().nullish(),
  environment_slug: z.string().nullish(),
})
export type DataAccessDetail = z.infer<typeof dataAccessDetailSchema>

/** Una sentencia del SQL de una versión; `is_select` marca lo que una captura guardaría. */
export const unreviewedStatementSchema = z.object({
  index: z.number().int(),
  text: z.string(),
  is_select: z.boolean(),
})

/**
 * Detalle de una versión sin revisar (`baseline_review` / `capture_review`). `checksum` es el
 * `expected_checksum` al aprobar. Es también el `detail` de un ítem `ready` de la vista previa.
 */
export const unreviewedVersionDetailSchema = z.object({
  migration_id: z.number().int(),
  model_id: z.number().int(),
  model_name: z.string(),
  version: z.string(),
  name: z.string(),
  type: z.string(),
  captures_selects: z.boolean(),
  is_baseline: z.boolean(),
  checksum: z.string(),
  sql: z.string(),
  sql_mysql: z.string().nullish(),
  sql_postgresql: z.string().nullish(),
  down_sql: z.string().nullish(),
  /** Por origen (`up`, `up_mysql`, `up_postgresql`, `down`). */
  statements: z.record(z.string(), z.array(unreviewedStatementSchema)),
  select_count: z.number().int(),
  /** Qué queda bloqueado mientras no se apruebe: apply, rollback, stamp, release_channel. */
  blocks: z.array(z.string()),
  author: personRefSchema,
  last_sql_editor: personRefSchema,
  can_decide: z.boolean(),
  blocked_reason: z.string().nullish(),
  actions: pendingActionsSchema,
})
export type UnreviewedVersionDetail = z.infer<typeof unreviewedVersionDetailSchema>

/** Estados de un ítem de la vista previa. Se leen como `string` (ver nota de vocabularios). */
export const BATCH_PREVIEW_READY = 'ready'
export const BATCH_PREVIEW_ALREADY_DONE = 'already_done'
export const BATCH_PREVIEW_BLOCKED = 'blocked'

export const batchPreviewItemSchema = z.object({
  migration_id: z.number().int(),
  status: z.string(),
  blocked_code: z.string().nullish(),
  version: z.string().nullish(),
  model_id: z.number().int().nullish(),
  model_name: z.string().nullish(),
  expected_hash: z.string().nullish(),
  review_proof: z.string().nullish(),
  /** El mismo detalle de la pantalla individual; se valida según el tipo al mostrarlo. */
  detail: z.record(z.string(), z.unknown()).nullish(),
})
export type BatchPreviewItem = z.infer<typeof batchPreviewItemSchema>

export const batchPreviewSchema = z.object({
  type: z.string(),
  proof_expires_at: z.string(),
  ready_count: z.number().int(),
  already_done_count: z.number().int(),
  blocked_count: z.number().int(),
  items: z.array(batchPreviewItemSchema),
})
export type BatchPreview = z.infer<typeof batchPreviewSchema>

export const BATCH_RESULT_APPROVED = 'approved'
export const BATCH_RESULT_ALREADY_DONE = 'already_done'
export const BATCH_RESULT_FAILED = 'failed'

export const pendingBatchItemErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  status_code: z.number().int(),
})

export const pendingBatchResultItemSchema = z.object({
  migration_id: z.number().int(),
  version: z.string().nullish(),
  model_id: z.number().int().nullish(),
  status: z.string(),
  error: pendingBatchItemErrorSchema.nullish(),
})
export type PendingBatchResultItem = z.infer<typeof pendingBatchResultItemSchema>

/** Resultado PARCIAL: llega con 200 aunque algún ítem falle; lo aprobado queda aprobado. */
export const pendingBatchResultSchema = z.object({
  batch_id: z.string(),
  type: z.string(),
  total: z.number().int(),
  approved_count: z.number().int(),
  already_done_count: z.number().int(),
  failed_count: z.number().int(),
  results: z.array(pendingBatchResultItemSchema),
})
export type PendingBatchResult = z.infer<typeof pendingBatchResultSchema>

/** Un ítem a aprobar: la huella y la prueba que devolvió la vista previa. */
export interface PendingBatchApproveItemInput {
  migrationId: number
  expectedHash: string
  reviewProof: string
}
