import { parseUtcInstant } from '@/features/auth/step-up'
import { type MigrationApplyJobOut } from '@/lib/contracts'

/**
 * Desde cuándo un job activo sin movimiento merece un aviso.
 *
 * Es MAYOR que el timeout de sentencia del gateway (1 h): una sola base con un `ALTER` legítimo
 * de casi una hora no debe marcarse. Aun así es un aviso y nunca una conclusión, porque el job
 * solo escribe su latido al terminar cada base y no hay forma de ver dentro de una sentencia.
 */
export const APPLY_JOB_IDLE_WARNING_MS = 90 * 60_000

/** Tiempo corto y legible: `45 s`, `12 min`, `3 h 12 min`. */
export function formatElapsed(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—'
  const totalMinutes = Math.floor(ms / 60_000)
  if (totalMinutes < 1) return `${Math.max(1, Math.floor(ms / 1000))} s`
  if (totalMinutes < 60) return `${totalMinutes} min`
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`
}

export interface ApplyJobActivity {
  /** Cuánto lleva en curso desde que arrancó, o `null` si el job aún no tiene `started_at`. */
  runningFor: number | null
  /** Cuánto pasó desde la última escritura del job, o `null` si el backend no la informa. */
  idleFor: number | null
  /** ¿Pasó el umbral sin movimiento? */
  idleWarning: boolean
}

/**
 * Qué se puede decir con honestidad de un job activo a partir de sus fechas.
 *
 * Las fechas llegan en UTC **sin zona**: `parseUtcInstant` evita que el navegador las lea como
 * hora local y desfase el cálculo por la zona del operador.
 */
export function describeApplyJobActivity(job: MigrationApplyJobOut, now: number): ApplyJobActivity {
  const startedAt = parseUtcInstant(job.started_at)
  const lastProgressAt = parseUtcInstant(job.last_progress_at)
  const idleFor = lastProgressAt === null ? null : Math.max(0, now - lastProgressAt)
  return {
    runningFor: startedAt === null ? null : Math.max(0, now - startedAt),
    idleFor,
    idleWarning: idleFor !== null && idleFor >= APPLY_JOB_IDLE_WARNING_MS,
  }
}
