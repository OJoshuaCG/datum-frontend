import { MIGRATION_VERSION_PATTERN } from '@/lib/contracts'
import { serverDatabasePath } from '@/lib/routes'

/**
 * Enlaces de entrada y de salida del panel «Recuperar».
 *
 * El panel vive dentro de la pestaña de migraciones de la base y se llega con `?fix=<versión>`
 * (mismo patrón que `?reconcile=` y `?stamp=`). `job` es el id de la ejecución masiva desde la que
 * se vino: se conserva en la URL para poder volver al mismo detalle sin perder el sitio.
 */

export const RECOVERY_FIX_PARAM = 'fix'
export const RECOVERY_JOB_PARAM = 'job'

/**
 * `?fix=` validado contra el patrón del backend: la URL la escribe cualquiera, y una versión
 * inventada no debe llegar a ningún texto ni a ninguna comparación.
 */
export function parseFixParam(value: string | null): string | null {
  const trimmed = value?.trim() ?? ''
  return MIGRATION_VERSION_PATTERN.test(trimmed) ? trimmed : null
}

export function parseJobParam(value: string | null): number | null {
  const id = Number(value)
  return Number.isInteger(id) && id > 0 ? id : null
}

export interface RecoveryLinkTarget {
  managedDatabaseId: number
  /** Con servidor y nombre se entra por la ficha unificada; sin ellos, por la ruta de compatibilidad. */
  serverId?: number | null
  databaseName?: string | null
  version?: string | null
  jobId?: number | null
}

/** Ruta al panel de recuperación de una base, con la versión y la ejecución de origen. */
export function recoveryPath({
  managedDatabaseId,
  serverId,
  databaseName,
  version,
  jobId,
}: RecoveryLinkTarget): string {
  const query = new URLSearchParams()
  if (version) query.set(RECOVERY_FIX_PARAM, version)
  if (jobId) query.set(RECOVERY_JOB_PARAM, String(jobId))
  const base =
    serverId != null && databaseName
      ? serverDatabasePath(serverId, databaseName, 'migrations')
      : `/managed-databases/${managedDatabaseId}/migrations`
  const extra = query.toString()
  if (extra === '') return base
  return `${base}${base.includes('?') ? '&' : '?'}${extra}`
}

/** Vuelta al detalle de la ejecución masiva (pestaña «Ejecuciones» del blueprint). */
export function jobReturnPath(blueprintId: number, jobId: number): string {
  return `/database-models/${blueprintId}/migrations?tab=ejecuciones&job=${jobId}`
}

/** Pantalla de migraciones del blueprint. */
export function blueprintPath(blueprintId: number): string {
  return `/database-models/${blueprintId}/migrations`
}

/** Editor de la versión en el blueprint (pestaña «Versiones», con la versión abierta). */
export function editVersionPath(blueprintId: number, version: string): string {
  const base = blueprintPath(blueprintId)
  return version === '' ? base : `${base}?version=${encodeURIComponent(version)}`
}
