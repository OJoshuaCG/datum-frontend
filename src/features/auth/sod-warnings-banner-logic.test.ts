import { beforeEach, describe, expect, it } from 'vitest'
import type { SodWarning } from '@/lib/contracts'
import {
  readDismissedSodSignature,
  sodWarningsSignature,
  summarizeSodWarnings,
  writeDismissedSodSignature,
} from './sod-warnings-banner-logic'

function warning(rule: string, status: string): SodWarning {
  return { rule, status, reason: null, since: null, expires_at: null } as SodWarning
}

describe('sodWarningsSignature', () => {
  it('no depende del orden y cambia si cambia el estado de una regla', () => {
    const a = warning('owner_security_officer', 'grandfathered')
    const b = warning('access_admin_security_officer', 'grandfathered')
    expect(sodWarningsSignature([a, b])).toBe(sodWarningsSignature([b, a]))
    expect(sodWarningsSignature([a])).not.toBe(
      sodWarningsSignature([warning('owner_security_officer', 'neutralized')]),
    )
  })
})

describe('summarizeSodWarnings', () => {
  it('avisos con el mismo texto comparten titular y suman combinaciones', () => {
    const summary = summarizeSodWarnings([
      warning('owner_security_officer', 'grandfathered'),
      warning('access_admin_security_officer', 'grandfathered'),
    ])
    expect(summary.headline).toBe('Tu cuenta combina funciones que deberían estar separadas')
    expect(summary.pairs).toHaveLength(2)
    expect(summary.tone).toBe('warning')
  })

  it('titulares distintos caen en uno genérico y una neutralizada marca peligro', () => {
    const summary = summarizeSodWarnings([
      warning('owner_security_officer', 'grandfathered'),
      warning('access_admin_security_officer', 'neutralized'),
    ])
    expect(summary.headline).toBe('Tu cuenta tiene avisos de separación de funciones')
    expect(summary.tone).toBe('danger')
  })
})

describe('descarte en sessionStorage', () => {
  beforeEach(() => window.sessionStorage.clear())

  it('guarda y lee la huella', () => {
    expect(readDismissedSodSignature()).toBeNull()
    writeDismissedSodSignature('x:y')
    expect(readDismissedSodSignature()).toBe('x:y')
  })
})
