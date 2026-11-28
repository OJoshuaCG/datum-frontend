import { describe, expect, it } from 'vitest'
import { RECOVERY_ACTION_KEYS } from '@/lib/contracts'
import { ACTION_GUIDE, BLOCKED_REASON_TEXT } from './recovery-actions-guide'
import { buildAiPrompt, GUIDE_FACTS, MCP_TOOLS } from './recovery-ai-text'
import { buildFailureText } from './recovery-summary'
import { makeRecovery } from './recovery-fixtures'

describe('buildAiPrompt', () => {
  const data = makeRecovery()
  const text = buildAiPrompt(data)

  it('declara la tarea como solo lectura', () => {
    expect(text).toMatch(/SOLO LECTURA/)
    expect(text).toMatch(/no apliques, no hagas stamp, no deshagas y no edites/i)
  })

  it('incluye el bloque «qué pasó y dónde falló» tal cual lo muestra la pantalla', () => {
    expect(text).toContain(buildFailureText(data))
  })

  it('toma de la guía la etiqueta exacta de cada botón y su estado actual', () => {
    for (const key of RECOVERY_ACTION_KEYS) {
      expect(text).toContain(`### ${ACTION_GUIDE[key].buttonLabel}`)
    }
    expect(text).toContain('Estado: DISPONIBLE ahora')
    expect(text).toContain(
      `Estado: NO DISPONIBLE ahora: ${BLOCKED_REASON_TEXT.partial_progress_blocks_edit}`,
    )
    // La regla (clear_state bloqueado mientras exista deshacer) llega a la IA tal como la informa el servidor.
    expect(text).toContain(`NO DISPONIBLE ahora: ${BLOCKED_REASON_TEXT.reconcile_first}`)
  })

  it('recomienda el orden con el siguiente paso marcado', () => {
    expect(text).toContain('1. Deshacer lo aplicado… — DISPONIBLE ahora (siguiente paso)')
    expect(text).toContain('2. Editar la versión en el blueprint →')
  })

  it('describe los intentos y el resumen de las otras bases', () => {
    expect(text).toContain('Avanzó: de la sentencia 2 a la 3')
    expect(text).toContain('3 base(s) · 1 al día · 1 atrasada(s) · 0 sin aplicar · 1 con error')
  })

  it('pide guiar paso a paso y nombrar el botón exacto', () => {
    expect(text).toMatch(/paso a paso/)
    expect(text).toMatch(/botón exacto/)
    expect(text).toMatch(/Pide a la persona que confirme/)
  })

  it('lista las herramientas del MCP y prohíbe run_select sobre tablas de negocio', () => {
    for (const [tool] of MCP_TOOLS) expect(text).toContain(tool)
    expect(text).toMatch(/Nunca uses run_select sobre tablas de negocio/)
  })

  it('incluye todos los hechos del contrato', () => {
    for (const fact of GUIDE_FACTS) expect(text).toContain(fact)
    expect(text).toMatch(/REINTENTA la sentencia que falló/)
    expect(text).toMatch(/IF NOT EXISTS/)
  })

  it('no lleva credenciales ni el host del servidor', () => {
    expect(text).not.toContain('10.0.0.5')
    expect(text).not.toMatch(/password|contraseña/i)
  })

  it('sin manifiesto dice que no hay detalle por sentencia', () => {
    const noManifest = buildAiPrompt(
      makeRecovery({
        statements: [],
        progress: {
          version: '0150',
          applied_statements: 2,
          total_statements: 4,
          manifest_available: false,
          reconcilable: false,
          reconcilable_with_force: false,
          reason: 'no_manifest',
        },
      }),
    )
    expect(noManifest).toMatch(/No hay manifiesto de sentencias/)
  })
})

describe('buildAiPrompt · error «ya existe»', () => {
  const base = makeRecovery()
  const data = makeRecovery({ failure: { ...base.failure!, error_code: 'engine.duplicate_object' } })
  const text = buildAiPrompt(data)

  it('incluye la lectura del error y el aviso de la etapa que la pantalla marca', () => {
    expect(text).toContain('## Lo que falló ya existe en la base')
    expect(text).toMatch(/Repetir el mismo SQL falla/)
  })

  it('sin ese error no agrega la sección', () => {
    expect(buildAiPrompt(makeRecovery())).not.toContain('Lo que falló ya existe')
  })
})
