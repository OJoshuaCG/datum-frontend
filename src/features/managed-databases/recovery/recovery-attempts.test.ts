import { describe, expect, it } from 'vitest'
import {
  annotateAttempts,
  describeAttemptChange,
  describeAttemptOutcome,
} from './recovery-attempts'
import { attempt } from './recovery-fixtures'

describe('annotateAttempts', () => {
  it('marca el primer fallo de la versión', () => {
    const [only] = annotateAttempts([
      attempt(1, '2026-10-14T10:00:00', { failed_statement_index: 2 }),
    ])
    expect(only?.change).toBe('first')
  })

  it('detecta que el intento avanzó de sentencia', () => {
    const rows = annotateAttempts([
      attempt(2, '2026-10-14T11:00:00', { failed_statement_index: 5, error_code: 'a' }),
      attempt(1, '2026-10-14T10:00:00', { failed_statement_index: 3, error_code: 'a' }),
    ])
    expect(rows[0]?.change).toBe('advanced')
    expect(rows[0]?.previousIndex).toBe(3)
    expect(describeAttemptChange(rows[0]!)).toBe('Avanzó: de la sentencia 3 a la 5')
  })

  it('detecta que falló antes', () => {
    const rows = annotateAttempts([
      attempt(2, '2026-10-14T11:00:00', { failed_statement_index: 1 }),
      attempt(1, '2026-10-14T10:00:00', { failed_statement_index: 3 }),
    ])
    expect(rows[0]?.change).toBe('regressed')
  })

  it('en la misma sentencia decide por el código de error', () => {
    const changed = annotateAttempts([
      attempt(2, '2026-10-14T11:00:00', { failed_statement_index: 3, error_code: 'b' }),
      attempt(1, '2026-10-14T10:00:00', { failed_statement_index: 3, error_code: 'a' }),
    ])
    expect(changed[0]?.change).toBe('error_changed')
    const same = annotateAttempts([
      attempt(2, '2026-10-14T11:00:00', { failed_statement_index: 3, error_code: 'a' }),
      attempt(1, '2026-10-14T10:00:00', { failed_statement_index: 3, error_code: 'a' }),
    ])
    expect(same[0]?.change).toBe('same_error')
  })

  it('sin código de error compara el mensaje', () => {
    const rows = annotateAttempts([
      attempt(2, '2026-10-14T11:00:00', { failed_statement_index: 3, error: 'x' }),
      attempt(1, '2026-10-14T10:00:00', { failed_statement_index: 3, error: 'x' }),
    ])
    expect(rows[0]?.change).toBe('same_error')
  })

  it('compara solo contra el intento anterior de la MISMA versión', () => {
    const rows = annotateAttempts([
      attempt(3, '2026-10-14T12:00:00', { version: '0150', failed_statement_index: 2 }),
      attempt(2, '2026-10-14T11:00:00', { version: '0149', failed_statement_index: 9 }),
      attempt(1, '2026-10-14T10:00:00', {
        version: '0150',
        failed_statement_index: 2,
        error_code: 'x',
      }),
    ])
    expect(rows[0]?.previousIndex).toBe(2)
    expect(rows[1]?.change).toBe('first')
  })

  it('un intento exitoso no se compara y distingue aplicar de deshacer', () => {
    const rows = annotateAttempts([
      attempt(2, '2026-10-14T11:00:00', { status: 'applied', direction: 'down' }),
      attempt(1, '2026-10-14T10:00:00', { status: 'applied', direction: 'up' }),
    ])
    expect(rows.map((r) => r.change)).toEqual(['reverted', 'succeeded'])
  })

  it('un fallo tras un intento que no fue fallo es un primer fallo', () => {
    const rows = annotateAttempts([
      attempt(2, '2026-10-14T11:00:00', { failed_statement_index: 3 }),
      attempt(1, '2026-10-14T10:00:00', { status: 'applied', direction: 'down' }),
    ])
    expect(rows[0]?.change).toBe('first')
  })
})

describe('describeAttemptOutcome', () => {
  it('dice qué quedó', () => {
    expect(describeAttemptOutcome(attempt(1, 'x', { failed_statement_index: 4 }))).toBe(
      'Falló en la sentencia 4',
    )
    expect(describeAttemptOutcome(attempt(1, 'x', { status: 'applied', direction: 'down' }))).toBe(
      'Deshecha',
    )
    expect(describeAttemptOutcome(attempt(1, 'x', { status: 'applied', direction: null }))).toMatch(
      /sentido no registrado/,
    )
  })
})
