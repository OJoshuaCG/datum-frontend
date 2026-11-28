import { z } from 'zod'
import { engineTypeSchema } from './common'

/**
 * Recuperación de una BD con migración fallida: `GET /managed-databases/{id}/migrations/recovery`.
 *
 * Es de SOLO LECTURA y sale entero de la BD del gateway (no abre conexión al motor destino), así
 * que describe lo que el gateway SABE, no el esquema real. Por eso `verification` es siempre
 * `not_checked` en esta fase: el campo existe para que el contrato no cambie cuando se lea el
 * esquema por objeto, y la pantalla no debe afirmar nada que el servidor no comprobó.
 *
 * Los textos de `blocked_reason` son CÓDIGOS cerrados, no prosa: la traducción a lenguaje claro
 * vive en un solo sitio (`recovery/recovery-actions-guide.ts`). Los campos de enumeración que solo
 * decoran (`kind`, `progress_state`) degradan a un valor neutro en vez de tirar la respuesta
 * entera: un valor nuevo del backend no debe dejar la pantalla de recuperación en blanco.
 *
 * Los `null` anidados llegan como `null` (solo el envelope filtra claves vacías), de ahí el
 * `.nullish()` generalizado, igual que en `applyAllItemSchema`.
 */

export const RECOVERY_STATES = ['quarantined_by_migration', 'quarantined_other', 'healthy'] as const
export const recoveryStateSchema = z.enum(RECOVERY_STATES)
export type RecoveryState = z.infer<typeof recoveryStateSchema>

/** Acciones que el backend evalúa, en el orden en que el contrato las enumera. */
export const RECOVERY_ACTION_KEYS = [
  'reconcile',
  'edit_version',
  'clear_state',
  'skip_statement',
  'mark_failed_version',
  'apply',
  'apply_force',
] as const
export type RecoveryActionKey = (typeof RECOVERY_ACTION_KEYS)[number]

export function isRecoveryActionKey(value: string): value is RecoveryActionKey {
  return (RECOVERY_ACTION_KEYS as readonly string[]).includes(value)
}

/** Razones cerradas de `actions[].blocked_reason` (`migration_recovery_catalog.py`). */
export const RECOVERY_BLOCKED_REASONS = [
  'no_partial_progress',
  'no_manifest',
  'manifest_mismatch',
  'no_reverses',
  'partial_progress_blocks_edit',
  'not_quarantined',
  'reconcile_first',
  'no_previous_version',
  'schema_not_verified',
  'unsupported_engine',
  'last_statement',
  'quarantined',
] as const
export type RecoveryBlockedReason = (typeof RECOVERY_BLOCKED_REASONS)[number]

/** `error_code` de una base de `apply-all` que se saltó por estar en cuarentena. */
export const DATABASE_QUARANTINED_CODE = 'migration.database_quarantined'

/** Código de error del endpoint cuando la BD no tiene blueprint (409). */
export const RECOVERY_NO_BLUEPRINT_CODE = 'migration.recovery_no_blueprint'

export const RECOVERY_STATEMENT_KINDS = [
  'column',
  'index',
  'table',
  'view',
  'routine',
  'trigger',
  'constraint',
  'data',
  'other',
] as const
export type RecoveryStatementKind = (typeof RECOVERY_STATEMENT_KINDS)[number]

export const RECOVERY_PROGRESS_STATES = ['applied', 'failed_here', 'pending', 'unknown'] as const
export type RecoveryProgressState = (typeof RECOVERY_PROGRESS_STATES)[number]

export const RECOVERY_BLUEPRINT_DB_STATES = [
  'up_to_date',
  'behind',
  'never_applied',
  'error',
] as const
export type RecoveryBlueprintDbState = (typeof RECOVERY_BLUEPRINT_DB_STATES)[number]

/** Filtro de `GET .../recovery/databases?state=`. */
export type RecoveryDatabaseStateFilter = RecoveryBlueprintDbState

const versionRefSchema = z.object({
  version: z.string(),
  name: z.string().nullish(),
})

export const recoveryFailureSchema = z.object({
  // Nulo en eventos anteriores a la columna `applied_version` cuya versión ya se borró del blueprint.
  version: z.string().nullish(),
  version_name: z.string().nullish(),
  failed_at: z.string(),
  actor_username: z.string().nullish(),
  execution_ms: z.number().nullish(),
  error: z.string().nullish(),
  error_code: z.string().nullish(),
  request_id: z.string().nullish(),
  failed_statement_index: z.number().int().nullish(),
  total_statements: z.number().int().nullish(),
  applied_checksum: z.string().nullish(),
  engine_version: z.string().nullish(),
})
export type RecoveryFailure = z.infer<typeof recoveryFailureSchema>

export const recoveryProgressSchema = z.object({
  version: z.string(),
  applied_statements: z.number().int(),
  total_statements: z.number().int(),
  manifest_available: z.boolean(),
  reconcilable: z.boolean(),
  reconcilable_with_force: z.boolean(),
  reason: z.string().nullish(),
})
export type RecoveryProgress = z.infer<typeof recoveryProgressSchema>

export const recoveryStatementSchema = z.object({
  seq: z.number().int(),
  kind: z.enum(RECOVERY_STATEMENT_KINDS).catch('other'),
  object_type: z.string().nullish(),
  object_name: z.string().nullish(),
  sql_preview: z.string(),
  progress_state: z.enum(RECOVERY_PROGRESS_STATES).catch('unknown'),
  reversible: z.boolean(),
  destructive: z.boolean(),
  down_confirmed: z.boolean(),
  op_group: z.string().nullish(),
  /**
   * SQL completo de la sentencia (recortado a 8000 caracteres con `sql_truncated`). Nulo en un
   * gateway anterior a que el diagnóstico numerara las sentencias sin manifiesto.
   */
  sql: z.string().nullish(),
  sql_truncated: z.boolean().optional().default(false),
  /** `manifest`: fila del manifiesto (con tipo de objeto y reverso). `sql`: versión sin manifiesto. */
  source: z.enum(['manifest', 'sql']).catch('sql').optional().default('sql'),
  /** `not_checked` en el diagnóstico: la comprobación contra el esquema real se pide aparte. */
  verification: z.string().optional().default('not_checked'),
})
export type RecoveryStatement = z.infer<typeof recoveryStatementSchema>

export const recoveryAttemptSchema = z.object({
  id: z.number().int(),
  at: z.string(),
  actor_username: z.string().nullish(),
  version: z.string().nullish(),
  version_name: z.string().nullish(),
  direction: z.enum(['up', 'down']).nullish().catch(null),
  status: z.enum(['applied', 'failed']),
  applied_checksum: z.string().nullish(),
  error: z.string().nullish(),
  error_code: z.string().nullish(),
  request_id: z.string().nullish(),
  failed_statement_index: z.number().int().nullish(),
})
export type RecoveryAttempt = z.infer<typeof recoveryAttemptSchema>

export const recoveryBlueprintDbSchema = z.object({
  managed_database_id: z.number().int(),
  name: z.string(),
  environment_slug: z.string().nullish(),
  server_name: z.string(),
  engine: z.string(),
  engine_version: z.string().nullish(),
  version: z.string().nullish(),
  version_name: z.string().nullish(),
  state: z.enum(RECOVERY_BLUEPRINT_DB_STATES),
})
export type RecoveryBlueprintDb = z.infer<typeof recoveryBlueprintDbSchema>

export const recoveryBlueprintDatabasesSchema = z.object({
  source: z.string(),
  summary: z.object({
    total: z.number().int(),
    up_to_date: z.number().int(),
    behind: z.number().int(),
    never_applied: z.number().int(),
    error: z.number().int(),
  }),
  /** Vacío si el solicitante no tiene `databases.read`: entonces solo vale el `summary`. */
  items: z.array(recoveryBlueprintDbSchema).optional().default([]),
  /** Hay más bases que las de `items`: la lista completa es `GET .../recovery/databases`. */
  items_truncated: z.boolean().optional().default(false),
})
export type RecoveryBlueprintDatabases = z.infer<typeof recoveryBlueprintDatabasesSchema>

export const recoveryActionSchema = z.object({
  /** `string` y no enum: una acción nueva del backend se ignora, no rompe la respuesta. */
  key: z.string(),
  available: z.boolean(),
  blocked_reason: z.string().nullish(),
})
export type RecoveryAction = z.infer<typeof recoveryActionSchema>

export const migrationRecoverySchema = z.object({
  managed_database_id: z.number().int(),
  database_name: z.string(),
  environment: z.object({ id: z.number().int(), slug: z.string(), name: z.string() }).nullish(),
  server: z.object({
    id: z.number().int(),
    name: z.string(),
    host: z.string(),
    port: z.number().int(),
    engine: engineTypeSchema,
    engine_version: z.string().nullish(),
  }),
  blueprint: z.object({
    id: z.number().int(),
    slug: z.string(),
    name: z.string(),
    latest_version: z.string().nullish(),
    latest_version_name: z.string().nullish(),
  }),
  state: recoveryStateSchema,
  current_version: versionRefSchema.nullish(),
  failure: recoveryFailureSchema.nullish(),
  progress: recoveryProgressSchema.nullish(),
  sql_frozen: z.boolean(),
  statements: z.array(recoveryStatementSchema).optional().default([]),
  /** La versión tiene más sentencias de las listadas (tope de 200). */
  statements_truncated: z.boolean().optional().default(false),
  attempts: z.array(recoveryAttemptSchema).optional().default([]),
  blueprint_databases: recoveryBlueprintDatabasesSchema,
  actions: z.array(recoveryActionSchema).optional().default([]),
})
export type MigrationRecovery = z.infer<typeof migrationRecoverySchema>

/**
 * Causa real de una base que cayó por cuarentena dentro de un `apply-all` (`results[].last_failure`).
 * Misma forma que `failure`, abreviada, para que el modal de la ejecución la muestre sin otra llamada.
 */
export const applyAllLastFailureSchema = z.object({
  version: z.string().nullish(),
  version_name: z.string().nullish(),
  error: z.string().nullish(),
  error_code: z.string().nullish(),
  request_id: z.string().nullish(),
})
export type ApplyAllLastFailure = z.infer<typeof applyAllLastFailureSchema>

// ── Verificación contra el esquema real: `POST .../migrations/recovery/verify` ──────────────────
/**
 * Veredictos de una sentencia contra el esquema REAL. `present_same` significa «lo comparado
 * coincide» (ver `compared`/`not_compared`), no «idéntico». `not_verifiable` nunca se trata como
 * presente. Un valor desconocido degrada a `not_verifiable` en vez de tirar la respuesta.
 */
export const RECOVERY_VERIFICATION_VERDICTS = [
  'present_same',
  'present_different',
  'missing',
  'not_verifiable',
] as const
export type RecoveryVerificationVerdict = (typeof RECOVERY_VERIFICATION_VERDICTS)[number]

export const recoveryVerifyStatementSchema = z.object({
  seq: z.number().int(),
  sql_preview: z.string(),
  verification: z.enum(RECOVERY_VERIFICATION_VERDICTS).catch('not_verifiable'),
  reason: z.string().nullish(),
  objects: z.array(z.string()).default([]),
  differences: z
    .array(
      z.object({
        object: z.string(),
        field: z.string(),
        expected: z.string(),
        actual: z.string(),
      }),
    )
    .default([]),
  compared: z.array(z.string()).default([]),
  not_compared: z.array(z.string()).default([]),
  checkpoint_applied: z.boolean().nullish(),
})
export type RecoveryVerifyStatement = z.infer<typeof recoveryVerifyStatementSchema>

export const recoveryVerifySchema = z.object({
  managed_database_id: z.number().int(),
  database_name: z.string(),
  version: z.string(),
  engine: engineTypeSchema,
  verified_at: z.string(),
  truncated: z.boolean().default(false),
  all_present_same: z.boolean(),
  /**
   * Sentencias que YA están en el esquema real más allá de la que toca según el avance guardado:
   * delatan que el avance va atrasado (el DDL no es transaccional y un intento previo pudo ejecutar
   * más de lo que registró).
   */
  beyond_checkpoint: z.array(z.number().int()).optional().default([]),
  summary: z.object({
    total: z.number().int(),
    present_same: z.number().int(),
    present_different: z.number().int(),
    missing: z.number().int(),
    not_verifiable: z.number().int(),
  }),
  statements: z.array(recoveryVerifyStatementSchema),
})
export type RecoveryVerify = z.infer<typeof recoveryVerifySchema>

// ── Cerrar una deriva: `skip-statement` y `mark-applied` ─────────────────────────────────────────
/** `POST .../recovery/skip-statement`: avanza el checkpoint SIN ejecutar la sentencia (verificada). */
export const recoverySkipResultSchema = z.object({
  managed_database_id: z.number().int(),
  version: z.string(),
  statement: z.number().int(),
  total_statements: z.number().int(),
  last_statement_index: z.number().int(),
  remaining_statements: z.number().int(),
  next_action: z.string(),
})
export type RecoverySkipResult = z.infer<typeof recoverySkipResultSchema>

/** `POST .../recovery/mark-applied`: la versión entera por aplicada, tras comprobar TODAS sus sentencias. */
export const recoveryMarkAppliedResultSchema = z.object({
  verification: recoveryVerifySchema.shape.summary,
  // El estado recalculado de la BD; la pantalla lo relee, así que no se interpreta acá.
  status: z.unknown(),
})
export type RecoveryMarkAppliedResult = z.infer<typeof recoveryMarkAppliedResultSchema>

