import { describe, expect, it } from 'vitest'
import { ACTION_GUIDE } from './recovery-actions-guide'
import {
  agentAccessLine,
  ALREADY_EXISTS_TREE,
  classifyError,
  DO_NOT_PROPOSE,
  engineErrorCode,
  ERROR_CLASSES,
  principles,
  THINGS_TO_CATCH,
} from './recovery-ai-playbook'
import { buildAiPrompt } from './recovery-ai-text'
import { makeRecovery } from './recovery-fixtures'

const DUPLICATE = "(1060) Duplicate column name 'automation_pause_when_assigned'"

function withError(error: string, code: string | null = null) {
  const base = makeRecovery()
  return makeRecovery({ failure: { ...base.failure!, error, error_code: code } })
}

describe('clasificación del error del motor', () => {
  it('lee el código numérico del texto', () => {
    expect(engineErrorCode(DUPLICATE)).toBe('1060')
    expect(engineErrorCode('sin código')).toBeNull()
    expect(engineErrorCode(null)).toBeNull()
  })

  it('cada código conocido cae en UNA sola clase', () => {
    const seen = new Map<string, string>()
    for (const klass of ERROR_CLASSES) {
      for (const code of klass.codes) {
        expect(seen.has(code), `el código ${code} está en dos clases`).toBe(false)
        seen.set(code, klass.title)
      }
    }
    expect(classifyError('(1060) x')?.title).toBe('El objeto ya existe')
    expect(classifyError('(1091) x')?.title).toMatch(/Falta algo/)
    expect(classifyError('(1062) x')?.title).toMatch(/UNIQUE/)
    expect(classifyError('(1213) x')?.title).toMatch(/Transitorio/)
    expect(classifyError('(1044) x')?.title).toBe('Permisos')
  })

  it('un código desconocido no se clasifica (no se inventa)', () => {
    expect(classifyError('(9999) algo raro')).toBeNull()
    expect(classifyError('sin código')).toBeNull()
  })
})

describe('el playbook nombra los botones tal como están en la interfaz', () => {
  const labels = Object.values(ACTION_GUIDE).map((g) => g.buttonLabel)
  const text = [...ALREADY_EXISTS_TREE, ...DO_NOT_PROPOSE, ...THINGS_TO_CATCH].join('\n')
  // Lo que va entre « » y termina en «…» o es una etiqueta de botón conocida.
  const quoted = [...text.matchAll(/«([^»]+)»/g)].map((m) => m[1]!)

  it('cada botón citado existe en la guía de acciones (con o sin los puntos suspensivos)', () => {
    const normalized = labels.map((l) => l.replace(/…|🔌/gu, '').trim())
    const buttonLike = quoted.filter((q) =>
      /^(Comprobar|Marcar|Dar por|Reintentar|Limpiar|Deshacer|Aplicar|Editar)/.test(q),
    )
    expect(buttonLike.length).toBeGreaterThan(0)
    for (const q of buttonLike) {
      const bare = q.replace(/…|🔌/gu, '').trim()
      const known =
        normalized.some((n) => n === bare || n.startsWith(bare) || bare.startsWith(n)) ||
        bare === 'Comprobar esquema real'
      expect(known, `«${q}» no coincide con ningún botón de la guía`).toBe(true)
    }
  })
})

describe('principios y acceso de agentes', () => {
  it('cerrada: prohíbe usar el MCP sobre esa base y manda a la Consola SQL', () => {
    const line = agentAccessLine('closed')
    expect(line).toMatch(/CERRADO/)
    expect(line).toMatch(/no intentes get_schema/)
    expect(line).toMatch(/Consola SQL/)
  })

  it('bloqueada y abierta dicen cosas distintas, y sin dato no afirma nada', () => {
    expect(agentAccessLine('blocked')).toMatch(/BLOQUEADO/)
    expect(agentAccessLine('open')).toMatch(/ABIERTO/)
    expect(agentAccessLine(undefined)).toMatch(/desconocido/)
  })

  it('los principios incluyen no editar versiones que otras bases aplicaron', () => {
    expect(principles('closed').join('\n')).toMatch(
      /Nunca recomiendes editar el SQL de una versión/,
    )
  })
})

describe('buildAiPrompt con el playbook', () => {
  it('abre con el rol y sigue el orden: rol, principios, hecho clave, procedimiento', () => {
    const text = buildAiPrompt(makeRecovery())
    const order = ['## Rol', '## Principios', '## Hecho clave', '## Procedimiento', '## Qué pasó']
    const positions = order.map((title) => text.indexOf(title))
    expect(positions.every((p) => p >= 0)).toBe(true)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
  })

  it('cierra con el formato de respuesta y la línea «needs input:»', () => {
    const text = buildAiPrompt(makeRecovery())
    expect(text.trimEnd().split('\n').slice(-6).join('\n')).toMatch(/needs input:/)
    expect(text).toContain('## Formato de respuesta')
  })

  it('con «ya existe» incluye la clasificación, el árbol de decisión y lo que no se propone', () => {
    const text = buildAiPrompt(withError(DUPLICATE, 'engine.duplicate_object'))
    expect(text).toContain('## Clasificación de este error')
    expect(text).toContain('El objeto ya existe.')
    expect(text).toContain('## Árbol de decisión para «ya existe»')
    expect(text).toContain('## Qué NO proponer')
    expect(text).toContain('## Cosas que debes cazar')
  })

  it('sin «ya existe» no incluye el árbol, pero sí clasifica el error', () => {
    const text = buildAiPrompt(withError('(1062) Duplicate entry', 'engine.duplicate_key'))
    expect(text).not.toContain('## Árbol de decisión')
    expect(text).toContain('Datos que violan una restricción UNIQUE')
  })

  it('el estado del acceso de agentes viaja en los principios', () => {
    const closed = buildAiPrompt(makeRecovery(), { agentAccess: 'closed' })
    expect(closed).toMatch(/Acceso de agentes a ESTA base: CERRADO/)
    const open = buildAiPrompt(makeRecovery(), { agentAccess: 'open' })
    expect(open).toMatch(/ABIERTO/)
    expect(open).not.toMatch(/CERRADO/)
  })

  it('no recomienda volver repetible el SQL ni editar la versión ante «ya existe»', () => {
    const text = buildAiPrompt(withError(DUPLICATE, 'engine.duplicate_object'))
    expect(text).not.toMatch(/que sea repetible/)
    expect(text).toMatch(/«Editar la versión en el blueprint →» ante «ya existe»: no es un defecto/)
  })

  it('no lleva credenciales ni el host del servidor', () => {
    const text = buildAiPrompt(makeRecovery(), { agentAccess: 'closed' })
    expect(text).not.toContain('10.0.0.5')
    expect(text).not.toMatch(/password|contraseña/i)
  })
})
