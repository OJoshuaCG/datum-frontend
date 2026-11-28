import { describe, expect, it } from 'vitest'
import { RECOVERY_ACTION_KEYS, type RecoveryVerify } from '@/lib/contracts'
import { ACTION_GUIDE, BLOCKED_REASON_TEXT } from './recovery-actions-guide'
import {
  buildAiPrompt,
  GUIDE_FACTS,
  MCP_TOOLS,
  SCHEMA_NOT_READ_FACT,
  SCHEMA_READ_FACT,
} from './recovery-ai-text'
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
  const data = makeRecovery({
    failure: {
      ...base.failure!,
      error_code: 'engine.duplicate_object',
      error: "(1060) Duplicate column name 'automation_pause_when_assigned'",
    },
  })
  const text = buildAiPrompt(data)

  it('incluye la lectura del error y el aviso de la etapa que la pantalla marca', () => {
    expect(text).toContain('## Lo que falló ya existe en la base')
    expect(text).toMatch(/Repetir el mismo SQL falla/)
  })

  it('sin ese error no agrega la sección', () => {
    expect(buildAiPrompt(makeRecovery())).not.toContain('Lo que falló ya existe')
  })

  it('el primer paso es la reconciliación a mano y ninguna etapa sale como siguiente', () => {
    expect(text).toContain('1. Reconciliar la base A MANO')
    expect(text).not.toContain('(siguiente paso)')
    expect(text).toContain('Reintentar apply (force) 🔌 — DISPONIBLE ahora')
  })

  it('da las consultas de solo lectura a la medida del objeto que chocó', () => {
    expect(text).toContain('## Consultas de solo lectura para la persona')
    expect(text).toContain("COLUMN_NAME = 'automation_pause_when_assigned'")
    expect(text).toContain('## Reconciliación manual')
  })

  it('le dice a la IA qué hacer cuando la base está cerrada a agentes', () => {
    expect(text).toMatch(/mcp\.database_not_opted_in/)
    expect(text).toMatch(/Consola SQL/)
  })

  it('ya no recomienda volver repetible el SQL compartido', () => {
    expect(text).not.toMatch(/que sea repetible/)
    expect(text).toMatch(/NO es un defecto de la versión/)
  })
})

describe('buildAiPrompt · con la comprobación del esquema real', () => {
  const data = makeRecovery()
  const verification: RecoveryVerify = {
    managed_database_id: 7,
    database_name: 'pedidos_prod',
    version: '0150',
    engine: 'mariadb',
    verified_at: '2026-11-28T02:40:00',
    truncated: false,
    all_present_same: false,
    beyond_checkpoint: [],
    summary: { total: 2, present_same: 1, present_different: 1, missing: 0, not_verifiable: 0 },
    statements: [
      {
        seq: 2,
        sql_preview: 'ALTER TABLE t ADD COLUMN a INT',
        verification: 'present_same',
        objects: ['t.a'],
        differences: [],
        compared: ['type', 'nullable'],
        not_compared: ['position'],
        checkpoint_applied: false,
      },
      {
        seq: 3,
        sql_preview: "ALTER TABLE t MODIFY COLUMN k enum('a','b')",
        verification: 'present_different',
        objects: ['t.k'],
        differences: [
          { object: 't.k', field: 'type', expected: "enum('a','b')", actual: "enum('a')" },
        ],
        compared: ['type'],
        not_compared: [],
        checkpoint_applied: null,
      },
    ],
  }

  it('sin comprobación dice que el gateway no leyó el esquema', () => {
    const text = buildAiPrompt(data)
    expect(text).not.toContain('## Esquema real')
    expect(text).toContain(SCHEMA_NOT_READ_FACT)
  })

  it('con comprobación incluye el resultado por sentencia y cambia el hecho', () => {
    const text = buildAiPrompt(data, { verification })
    expect(text).toContain('## Esquema real (comprobado por la persona)')
    expect(text).toContain('- Sentencia 2: Coincide · t.a')
    expect(text).toContain("t.k · tipo: esperado enum('a','b'), hay enum('a')")
    expect(text).toContain('No se comparó: posición.')
    expect(text).toContain(SCHEMA_READ_FACT)
    expect(text).not.toContain(SCHEMA_NOT_READ_FACT)
  })

  it('no lleva credenciales ni host', () => {
    expect(buildAiPrompt(data, { verification })).not.toMatch(/password|10\.0\.0\.5/i)
  })
})
