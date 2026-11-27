import { describe, expect, it } from 'vitest'
import { type MigrationApplyJobOut } from '@/lib/contracts'
import {
  APPLY_JOB_IDLE_WARNING_MS,
  describeApplyJobActivity,
  formatElapsed,
} from './apply-job-activity'

const MINUTE = 60_000

function job(overrides: Partial<MigrationApplyJobOut>): MigrationApplyJobOut {
  return { started_at: null, last_progress_at: null, ...overrides } as MigrationApplyJobOut
}

describe('formatElapsed', () => {
  it('elige la unidad: segundos, minutos y horas con minutos', () => {
    expect(formatElapsed(20_000)).toBe('20 s')
    expect(formatElapsed(12 * MINUTE)).toBe('12 min')
    expect(formatElapsed(60 * MINUTE)).toBe('1 h')
    expect(formatElapsed(192 * MINUTE)).toBe('3 h 12 min')
  })

  it('un valor inválido no inventa una duración', () => {
    expect(formatElapsed(-1)).toBe('—')
    expect(formatElapsed(Number.NaN)).toBe('—')
  })
})

describe('describeApplyJobActivity', () => {
  // El backend manda UTC SIN zona: se tiene que leer como UTC aunque el navegador esté en otra.
  const now = Date.parse('2026-11-27T20:00:00Z')

  it('calcula cuánto lleva en curso y cuánto sin actividad, leyendo UTC sin zona', () => {
    const activity = describeApplyJobActivity(
      job({ started_at: '2026-11-27T19:00:00', last_progress_at: '2026-11-27T19:50:00' }),
      now,
    )
    expect(activity.runningFor).toBe(60 * MINUTE)
    expect(activity.idleFor).toBe(10 * MINUTE)
    expect(activity.idleWarning).toBe(false)
  })

  it('avisa solo al llegar al umbral', () => {
    const justUnder = new Date(now - (APPLY_JOB_IDLE_WARNING_MS - MINUTE)).toISOString()
    const atThreshold = new Date(now - APPLY_JOB_IDLE_WARNING_MS).toISOString()
    expect(describeApplyJobActivity(job({ last_progress_at: justUnder }), now).idleWarning).toBe(
      false,
    )
    expect(describeApplyJobActivity(job({ last_progress_at: atThreshold }), now).idleWarning).toBe(
      true,
    )
  })

  it('sin last_progress_at no afirma nada: ni inactividad ni aviso', () => {
    const activity = describeApplyJobActivity(job({ started_at: '2026-11-27T19:00:00' }), now)
    expect(activity.idleFor).toBeNull()
    expect(activity.idleWarning).toBe(false)
  })
})
