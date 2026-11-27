import { describe, expect, it } from 'vitest'
import { RECOVERY_ACTION_KEYS, RECOVERY_BLOCKED_REASONS } from '@/lib/contracts'
import {
  ACTION_GUIDE,
  BLOCKED_REASON_TEXT,
  buildRecoveryStages,
  describeBlockedReason,
  resolveActionStates,
} from './recovery-actions-guide'
import { makeRecovery } from './recovery-fixtures'

describe('guía de acciones', () => {
  it('define todas las acciones del contrato, con su etiqueta de botón', () => {
    for (const key of RECOVERY_ACTION_KEYS) {
      expect(ACTION_GUIDE[key].key).toBe(key)
      expect(ACTION_GUIDE[key].buttonLabel.length).toBeGreaterThan(0)
    }
    const labels = RECOVERY_ACTION_KEYS.map((key) => ACTION_GUIDE[key].buttonLabel)
    expect(new Set(labels).size).toBe(labels.length)
  })

  it('traduce cada razón cerrada del contrato a lenguaje claro', () => {
    for (const reason of RECOVERY_BLOCKED_REASONS) {
      expect(BLOCKED_REASON_TEXT[reason]).toBeTruthy()
      expect(describeBlockedReason(reason)).toBe(BLOCKED_REASON_TEXT[reason])
    }
  })

  it('nombra una razón desconocida en vez de esconderla', () => {
    expect(describeBlockedReason('algo_nuevo')).toContain('algo_nuevo')
    expect(describeBlockedReason(null)).toMatch(/no permite/)
  })
})

describe('resolveActionStates', () => {
  it('refleja clear_state bloqueado por reconcile_first tal como lo informa el servidor', () => {
    const states = resolveActionStates(makeRecovery())
    const clear = states.find((s) => s.key === 'clear_state')
    expect(clear).toEqual({ key: 'clear_state', available: false, reason: 'reconcile_first' })
  })

  it('deja clear_state disponible cuando el servidor lo informa disponible', () => {
    const data = makeRecovery({
      actions: [
        { key: 'reconcile', available: false, blocked_reason: 'no_manifest' },
        { key: 'clear_state', available: true, blocked_reason: null },
      ],
    })
    expect(resolveActionStates(data).find((s) => s.key === 'clear_state')?.available).toBe(true)
  })

  it('conserva la razón no_previous_version que informa el servidor', () => {
    const data = makeRecovery({
      current_version: null,
      actions: [
        { key: 'reconcile', available: false, blocked_reason: 'no_partial_progress' },
        { key: 'clear_state', available: false, blocked_reason: 'no_previous_version' },
      ],
    })
    expect(resolveActionStates(data).find((s) => s.key === 'clear_state')).toEqual({
      key: 'clear_state',
      available: false,
      reason: 'no_previous_version',
    })
  })

  it('ignora acciones desconocidas y marca como no informadas las ausentes', () => {
    const data = makeRecovery({ actions: [{ key: 'inventada', available: true }] })
    const states = resolveActionStates(data)
    expect(states).toHaveLength(RECOVERY_ACTION_KEYS.length)
    expect(states.every((s) => !s.available && s.reason === 'not_reported')).toBe(true)
  })
})

describe('buildRecoveryStages', () => {
  it('con vía de deshacer: deshacer, corregir y aplicar; el primero es el siguiente paso', () => {
    const stages = buildRecoveryStages(makeRecovery())
    expect(stages.map((s) => s.guide.key)).toEqual([
      'reconcile',
      'edit_version',
      'apply',
      'mark_failed_version',
    ])
    expect(stages.map((s) => s.step)).toEqual([1, 2, 3, null])
    expect(stages.filter((s) => s.isNext).map((s) => s.guide.key)).toEqual(['reconcile'])
  })

  it('sin manifiesto: muestra deshacer bloqueado y sigue por limpiar el estado', () => {
    const data = makeRecovery({
      progress: {
        version: '0150',
        applied_statements: 2,
        total_statements: 4,
        manifest_available: false,
        reconcilable: false,
        reconcilable_with_force: false,
        reason: 'no_manifest',
      },
      actions: [
        { key: 'reconcile', available: false, blocked_reason: 'no_manifest' },
        { key: 'edit_version', available: false, blocked_reason: 'partial_progress_blocks_edit' },
        { key: 'clear_state', available: true, blocked_reason: null },
        { key: 'mark_failed_version', available: false, blocked_reason: 'schema_not_verified' },
        { key: 'apply', available: false, blocked_reason: 'quarantined' },
      ],
    })
    const stages = buildRecoveryStages(data)
    expect(stages.map((s) => s.guide.key)).toEqual([
      'reconcile',
      'clear_state',
      'edit_version',
      'apply',
      'mark_failed_version',
    ])
    expect(stages.find((s) => s.isNext)?.guide.key).toBe('clear_state')
  })

  it('mark_failed_version nunca es el siguiente paso ni lleva número', () => {
    const data = makeRecovery({
      actions: RECOVERY_ACTION_KEYS.map((key) => ({ key, available: true })),
    })
    const marker = buildRecoveryStages(data).at(-1)
    expect(marker?.guide.key).toBe('mark_failed_version')
    expect(marker?.step).toBeNull()
    expect(marker?.isNext).toBe(false)
  })
})
