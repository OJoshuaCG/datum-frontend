import type { RecoveryAttempt } from '@/lib/contracts'

/**
 * Qué cambió entre un intento y el anterior de la MISMA versión.
 *
 * Lo que el operador necesita saber al reintentar es si el cambio que hizo movió algo: si el error
 * es otro o si la migración llegó más lejos, el arreglo fue en la dirección correcta; si es
 * exactamente el mismo, no. Se compara contra el intento inmediatamente anterior de esa versión,
 * no contra la lista entera.
 */
export type AttemptChange =
  /** Primer intento registrado de esa versión (o el anterior no fue un fallo). */
  | 'first'
  | 'same_error'
  | 'error_changed'
  | 'advanced'
  | 'regressed'
  /** Un intento que terminó bien: aplicada o deshecha, no hay error que comparar. */
  | 'succeeded'
  | 'reverted'

export interface AnnotatedAttempt {
  attempt: RecoveryAttempt
  change: AttemptChange
  /** Sentencia en la que falló el intento anterior, para decir «avanzó de la 3 a la 5». */
  previousIndex: number | null
}

/**
 * Anota cada intento. `attempts` llega con el más reciente primero (contrato), así que el
 * «anterior» de la posición `i` es el siguiente elemento de la lista que sea de su misma versión.
 */
export function annotateAttempts(attempts: readonly RecoveryAttempt[]): AnnotatedAttempt[] {
  return attempts.map((attempt, index) => {
    if (attempt.status === 'applied') {
      return {
        attempt,
        change: attempt.direction === 'down' ? 'reverted' : 'succeeded',
        previousIndex: null,
      }
    }
    const previous = attempts
      .slice(index + 1)
      .find((candidate) => (candidate.version ?? null) === (attempt.version ?? null))
    if (!previous || previous.status !== 'failed') {
      return { attempt, change: 'first', previousIndex: null }
    }

    const before = previous.failed_statement_index ?? null
    const now = attempt.failed_statement_index ?? null
    if (before !== null && now !== null && now !== before) {
      return { attempt, change: now > before ? 'advanced' : 'regressed', previousIndex: before }
    }
    // Mismo índice (o no registrado): decide el error. `error_code` es estable; el mensaje solo
    // se usa de reserva porque puede variar en el detalle sin que el error sea otro.
    const sameError =
      attempt.error_code != null || previous.error_code != null
        ? (attempt.error_code ?? null) === (previous.error_code ?? null)
        : (attempt.error ?? null) === (previous.error ?? null)
    return { attempt, change: sameError ? 'same_error' : 'error_changed', previousIndex: before }
  })
}

/** Frase corta del cambio, para la tabla y para el texto plano. */
export function describeAttemptChange({
  change,
  previousIndex,
  attempt,
}: AnnotatedAttempt): string {
  switch (change) {
    case 'first':
      return 'Primer fallo de esta versión'
    case 'same_error':
      return 'Mismo error que el intento anterior'
    case 'error_changed':
      return 'El error cambió'
    case 'advanced':
      return `Avanzó: de la sentencia ${previousIndex} a la ${attempt.failed_statement_index}`
    case 'regressed':
      return `Falló antes: de la sentencia ${previousIndex} a la ${attempt.failed_statement_index}`
    case 'succeeded':
      return 'Terminó bien'
    case 'reverted':
      return 'Se deshizo'
  }
}

/** Qué quedó tras el intento: el resultado en una frase. */
export function describeAttemptOutcome(attempt: RecoveryAttempt): string {
  if (attempt.status === 'failed') {
    return attempt.failed_statement_index != null
      ? `Falló en la sentencia ${attempt.failed_statement_index}`
      : 'Falló'
  }
  if (attempt.direction === 'down') return 'Deshecha'
  if (attempt.direction === 'up') return 'Aplicada'
  return 'Registrada (sentido no registrado)'
}
