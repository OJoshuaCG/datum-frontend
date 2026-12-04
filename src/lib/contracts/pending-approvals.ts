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
} as const
export type PendingApprovalType =
  (typeof PENDING_APPROVAL_TYPES)[keyof typeof PENDING_APPROVAL_TYPES]

/** Orden de los filtros por tipo en pantalla. */
export const PENDING_APPROVAL_TYPE_LIST: readonly PendingApprovalType[] = [
  PENDING_APPROVAL_TYPES.destructiveMigration,
  PENDING_APPROVAL_TYPES.accessElevation,
  PENDING_APPROVAL_TYPES.capabilityGrant,
  PENDING_APPROVAL_TYPES.dataAccess,
]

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
