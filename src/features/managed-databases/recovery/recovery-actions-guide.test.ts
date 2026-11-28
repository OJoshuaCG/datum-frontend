import { describe, expect, it } from 'vitest'
import {
  RECOVERY_ACTION_KEYS,
  RECOVERY_BLOCKED_REASONS,
  type RecoveryVerify,
} from '@/lib/contracts'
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
      'apply_force',
      'mark_failed_version',
    ])
    expect(stages.map((s) => s.step)).toEqual([1, 2, 3, 4, null])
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

describe('buildRecoveryStages · reconciliación manual primero', () => {
  it('pone «Reintentar apply (force)» primero y no marca ningún «siguiente paso»', () => {
    const stages = buildRecoveryStages(makeRecovery(), { manualReconcileFirst: true })
    expect(stages.map((s) => s.guide.key)[0]).toBe('apply_force')
    expect(stages.filter((s) => s.isNext)).toEqual([])
  })

  it('sin la opción, «Limpiar el estado» sigue siendo el siguiente paso cuando es el primero disponible', () => {
    const data = makeRecovery({
      actions: [
        { key: 'reconcile', available: false, blocked_reason: 'no_manifest' },
        { key: 'clear_state', available: true, blocked_reason: null },
        { key: 'apply_force', available: true, blocked_reason: null },
      ],
    })
    expect(buildRecoveryStages(data).find((s) => s.isNext)?.guide.key).toBe('clear_state')
  })

  it('fuera de cuarentena no ofrece «Reintentar apply (force)»', () => {
    const data = makeRecovery({
      actions: [{ key: 'apply_force', available: false, blocked_reason: 'not_quarantined' }],
    })
    expect(buildRecoveryStages(data).some((s) => s.guide.key === 'apply_force')).toBe(false)
  })
})

describe('compuerta de la verificación (skip_statement / mark_failed_version)', () => {
  // En la fixture el avance guardado es 2 de 4: la sentencia que se saltaría es la 3.
  const withActions = makeRecovery({
    actions: [
      { key: 'reconcile', available: false, blocked_reason: 'no_manifest' },
      { key: 'skip_statement', available: true, blocked_reason: null },
      { key: 'mark_failed_version', available: true, blocked_reason: null },
      { key: 'apply_force', available: true, blocked_reason: null },
    ],
  })
  const verdict = (
    seq: number,
    verification: RecoveryVerify['statements'][number]['verification'],
  ) => ({
    seq,
    sql_preview: 'SQL',
    verification,
    objects: [],
    differences: [],
    compared: [],
    not_compared: [],
  })
  const verification = (over: Partial<RecoveryVerify> = {}): RecoveryVerify => ({
    managed_database_id: 7,
    database_name: 'pedidos_prod',
    version: '0150',
    engine: 'mariadb',
    verified_at: '2026-11-28T02:40:00',
    truncated: false,
    all_present_same: false,
    beyond_checkpoint: [],
    summary: { total: 4, present_same: 0, present_different: 0, missing: 0, not_verifiable: 0 },
    statements: [verdict(3, 'present_same')],
    ...over,
  })
  const stateOf = (key: string, v?: RecoveryVerify) =>
    resolveActionStates(withActions, { verification: v }).find((s) => s.key === key)

  it('sin comprobación no ofrece ninguna de las dos y dice por qué', () => {
    expect(stateOf('skip_statement')).toMatchObject({ available: false, reason: 'verify_first' })
    expect(stateOf('mark_failed_version')).toMatchObject({
      available: false,
      reason: 'verify_first',
    })
  })

  it('ofrece «dar por hecha» solo si ESA sentencia coincide', () => {
    expect(stateOf('skip_statement', verification())?.available).toBe(true)
    const different = verification({ statements: [verdict(3, 'present_different')] })
    expect(stateOf('skip_statement', different)).toMatchObject({
      available: false,
      reason: 'not_same',
    })
    // Una sentencia distinta de la que se saltaría no cuenta.
    const other = verification({ statements: [verdict(2, 'present_same')] })
    expect(stateOf('skip_statement', other)?.reason).toBe('not_same')
  })

  it('ofrece «dar por aplicada» solo si TODAS coinciden', () => {
    expect(stateOf('mark_failed_version', verification())?.reason).toBe('not_same')
    expect(
      stateOf('mark_failed_version', verification({ all_present_same: true }))?.available,
    ).toBe(true)
  })

  it('una comprobación de OTRA versión no vale', () => {
    expect(stateOf('skip_statement', verification({ version: '0149' }))?.reason).toBe(
      'verify_first',
    )
  })

  it('lo que el servidor ya bloquea sigue bloqueado con su razón, aunque haya comprobación', () => {
    const data = makeRecovery({
      actions: [{ key: 'skip_statement', available: false, blocked_reason: 'last_statement' }],
    })
    expect(
      resolveActionStates(data, { verification: verification() }).find(
        (s) => s.key === 'skip_statement',
      ),
    ).toMatchObject({ available: false, reason: 'last_statement' })
  })

  it('en modo manual, «dar por hecha» comprobada es el siguiente paso y va antes de reintentar', () => {
    const stages = buildRecoveryStages(withActions, {
      manualReconcileFirst: true,
      verification: verification(),
    })
    expect(stages.map((s) => s.guide.key).slice(0, 2)).toEqual(['skip_statement', 'apply_force'])
    expect(stages.find((s) => s.isNext)?.guide.key).toBe('skip_statement')
  })

  it('en modo manual sin comprobación no hay «siguiente paso»', () => {
    const stages = buildRecoveryStages(withActions, { manualReconcileFirst: true })
    expect(stages.filter((s) => s.isNext)).toEqual([])
    // La tarjeta se lista (explica que falta comprobar) pero bloqueada.
    const skip = stages.find((s) => s.guide.key === 'skip_statement')
    expect(skip?.state).toMatchObject({ available: false, reason: 'verify_first' })
  })
})
