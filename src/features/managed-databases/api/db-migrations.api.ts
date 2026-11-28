import { fetchData, fetchPage, mutateData, type QueryParams } from '@/lib/api/client'
import {
  migrationApplyResultSchema,
  migrationRecoverySchema,
  recoveryVerifySchema,
  recoveryBlueprintDbSchema,
  recoverySkipResultSchema,
  recoveryMarkAppliedResultSchema,
  migrationHistoryItemSchema,
  migrationRollbackResultSchema,
  migrationStampResultSchema,
  migrationStatusOutSchema,
  reconcilePartialResultSchema,
  type MigrationApplyResult,
  type MigrationRecovery,
  type RecoveryVerify,
  type RecoveryBlueprintDb,
  type RecoverySkipResult,
  type RecoveryMarkAppliedResult,
  type MigrationHistoryItem,
  type MigrationRollbackResult,
  type MigrationStampResult,
  type MigrationStatusOut,
  type OnFailureMode,
  type Page,
  type ReconcilePartialResult,
} from '@/lib/contracts'

const base = (dbId: number) => `/managed-databases/${dbId}/migrations`

/**
 * `GET .../migrations/recovery/databases` — las BDs del blueprint, paginadas y filtrables, con las
 * que tienen error primero. Sustituye a mandar la lista entera dentro del diagnóstico: crecía con
 * cada base. Lectura sobre el inventario (no abre conexión a ningún motor); exige `databases.read`.
 */
export function getRecoveryDatabases(
  dbId: number,
  params: QueryParams,
  signal?: AbortSignal,
): Promise<Page<RecoveryBlueprintDb>> {
  return fetchPage(`${base(dbId)}/recovery/databases`, recoveryBlueprintDbSchema, {
    query: params,
    signal,
  })
}

/**
 * `POST .../migrations/recovery/verify` 🔌 (solo lectura) — comprueba contra el esquema REAL de la
 * base lo que cada sentencia de la versión crea. Es lo único de la recuperación que abre conexión
 * al motor, por eso es una acción explícita y no parte del `GET` de diagnóstico. Rate limit 10/min.
 */
export function verifyMigrationRecovery(dbId: number, version: string): Promise<RecoveryVerify> {
  return mutateData('POST', `${base(dbId)}/recovery/verify`, recoveryVerifySchema, {
    body: { version },
  })
}

/**
 * `POST .../migrations/recovery/skip-statement` 🔌 — da por hecha la sentencia `statement` de la
 * versión que falló: avanza el checkpoint SIN ejecutarla. El servidor reverifica el esquema real
 * dentro del lock y rechaza (409) si no coincide. La SPA manda las confirmaciones iguales a lo
 * pedido DESPUÉS de que la persona confirma en el diálogo; son la defensa de quien use la API
 * directo. Rate limit 10/min.
 */
export function skipRecoveryStatement(
  dbId: number,
  version: string,
  statement: number,
): Promise<RecoverySkipResult> {
  return mutateData('POST', `${base(dbId)}/recovery/skip-statement`, recoverySkipResultSchema, {
    body: { version, statement, confirm_version: version, confirm_statement: statement },
  })
}

/**
 * `POST .../migrations/recovery/mark-applied` 🔌 — da la versión ENTERA por aplicada (stamp con
 * force) si el servidor comprueba presentes TODAS sus sentencias. Rate limit 10/min.
 */
export function markRecoveryApplied(
  dbId: number,
  version: string,
): Promise<RecoveryMarkAppliedResult> {
  return mutateData(
    'POST',
    `${base(dbId)}/recovery/mark-applied`,
    recoveryMarkAppliedResultSchema,
    {
      body: { version, confirm_version: version },
    },
  )
}

/** `GET .../migrations/status` 🔌 — versión actual vs. pendientes (§9). */
export function getMigrationStatus(
  dbId: number,
  signal?: AbortSignal,
): Promise<MigrationStatusOut> {
  return fetchData(`${base(dbId)}/status`, migrationStatusOutSchema, { signal })
}

/**
 * `GET .../migrations/recovery` — diagnóstico de una base con migración fallida. SOLO LECTURA y
 * sin conexión al motor destino: todo sale de la BD del gateway.
 */
export function getMigrationRecovery(
  dbId: number,
  signal?: AbortSignal,
): Promise<MigrationRecovery> {
  return fetchData(`${base(dbId)}/recovery`, migrationRecoverySchema, { signal })
}

export interface ApplyOptions {
  version?: string
  force?: boolean
  dryRun?: boolean
  /** Manejo del fallo a mitad de una migración multi-sentencia (solo MySQL/MariaDB). Default: `auto`. */
  onFailure?: OnFailureMode
  /**
   * Token del dry-run (TTL 300 s). Solo hace falta cuando el entorno bloquea lo destructivo y hay
   * versiones destructivas aprobadas por ejecutar; sin él, 409 `confirmation_required`.
   */
  confirmToken?: string
  /** Nombre de la base re-tipeado. Debe ser igual al `confirm_name_expected` del plan. */
  confirmName?: string
}

/** `POST .../migrations/apply` 🔌 — aplica las pendientes (o hasta `version`); dry-run opcional (§9). */
export function applyMigrations(
  dbId: number,
  options: ApplyOptions = {},
): Promise<MigrationApplyResult> {
  return mutateData('POST', `${base(dbId)}/apply`, migrationApplyResultSchema, {
    query: {
      version: options.version,
      force: options.force,
      dry_run: options.dryRun,
      on_failure: options.onFailure,
      confirm_token: options.confirmToken,
      confirm_name: options.confirmName,
    },
  })
}

export interface RollbackOptions {
  /**
   * Versión ACTUAL (doble confirmación de operación destructiva). Es opcional SOLO con `dryRun`:
   * planificar no revierte nada, así que no hay nada que confirmar todavía.
   */
  confirmVersion?: string
  /** Destino: revierte secuencialmente hasta esta versión. Omitir = solo la última. */
  targetVersion?: string
  /** Planifica sin revertir. Devuelve el plan destructivo y, si todo está aprobado, el token. */
  dryRun?: boolean
  /** Token del dry-run (TTL 300 s); ver `ApplyOptions.confirmToken`. */
  confirmToken?: string
  /** Nombre de la base re-tipeado; ver `ApplyOptions.confirmName`. */
  confirmName?: string
}

/**
 * `POST .../migrations/rollback` 🔌 — revierte secuencialmente hasta `target_version` en una sola
 * llamada (Plan 09 §7-bis). Si se omite `target_version`, revierte solo la última aplicada.
 */
export function rollbackMigration(
  dbId: number,
  options: RollbackOptions,
): Promise<MigrationRollbackResult> {
  return mutateData('POST', `${base(dbId)}/rollback`, migrationRollbackResultSchema, {
    query: {
      confirm_version: options.confirmVersion,
      target_version: options.targetVersion,
      dry_run: options.dryRun,
      confirm_token: options.confirmToken,
      confirm_name: options.confirmName,
    },
  })
}

export interface StampOptions {
  version: string
  /**
   * Marca la versión aunque el estado registrado no coincida. ⚠️ NO arregla un apply fallido a
   * mitad (afirmaría que la migración corrió completa); solo para "ya reconcilié a mano".
   */
  force?: boolean
  /**
   * Vacía la tabla de versión ANTES de escribir, en vez de pedirle a Alembic que resuelva el
   * puntero actual para moverlo (v25 §3.7).
   *
   * 🔴 **Exige `force`** (el backend responde 422 si no) porque descarta el puntero actual **sin
   * leerlo**: quien lo pide está afirmando que ya sabe en qué versión está esa base. Resuelve un
   * caso y solo uno: un puntero que nombra una revisión que ya no está en la cadena, donde
   * Alembic muere con `Can't locate revision identified by …` y la base queda sin apply, sin
   * rollback y sin stamp — o sea, sin salida.
   */
  purge?: boolean
}

/** `POST .../migrations/stamp` 🔌 — marca una versión sin ejecutar SQL (§9). Rate limit 10/min. */
export function stampMigration(dbId: number, options: StampOptions): Promise<MigrationStampResult> {
  return mutateData('POST', `${base(dbId)}/stamp`, migrationStampResultSchema, {
    query: { version: options.version, force: options.force, purge: options.purge },
  })
}

export interface ReconcilePartialOptions {
  /** Versión de `partial_application[]` a deshacer (doble confirmación, obligatoria). */
  confirmVersion: string
  dryRun?: boolean
  /** Permite continuar aunque haya sentencias sin reverso (quedarán aplicadas). */
  force?: boolean
}

/**
 * `POST .../migrations/reconcile-partial` 🔌 — deshace las sentencias aplicadas de una migración
 * que falló a mitad (§9). Rate limit 10/min. ⚠️ El backend valida `force` ANTES de `dry_run`: con
 * sentencias sin reverso y sin `force=true` responde 409 incluso en dry-run (con
 * `public_context.unreversible_statements`); ver `useReconcilePreview` para el auto-reintento.
 */
export function reconcilePartial(
  dbId: number,
  options: ReconcilePartialOptions,
  signal?: AbortSignal,
): Promise<ReconcilePartialResult> {
  return mutateData('POST', `${base(dbId)}/reconcile-partial`, reconcilePartialResultSchema, {
    query: {
      confirm_version: options.confirmVersion,
      dry_run: options.dryRun,
      force: options.force,
    },
    signal,
  })
}

/** `GET .../migrations/history` 🔌 — historial paginado de aplicaciones (§9). */
export function listMigrationHistory(
  dbId: number,
  params: QueryParams,
  signal?: AbortSignal,
): Promise<Page<MigrationHistoryItem>> {
  return fetchPage(`${base(dbId)}/history`, migrationHistoryItemSchema, { query: params, signal })
}
