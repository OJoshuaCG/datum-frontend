import { describe, expect, it } from 'vitest'
import { makeRecovery } from './recovery-fixtures'
import { buildFailureLines, buildFailureText, plainTimestamp } from './recovery-summary'

describe('plainTimestamp', () => {
  it('no depende de la zona del navegador', () => {
    expect(plainTimestamp('2026-10-14T10:32:11')).toBe('2026-10-14 10:32:11')
    expect(plainTimestamp('2026-10-14T10:32:11.123456')).toBe('2026-10-14 10:32:11')
    expect(plainTimestamp('2026-10-14T10:32:11Z')).toBe('2026-10-14 10:32:11')
    expect(plainTimestamp('2026-10-14T10:32:11+02:00')).toBe('2026-10-14 10:32:11')
    expect(plainTimestamp(null)).toBe('—')
  })
})

describe('buildFailureLines', () => {
  it('arma las líneas del bloque lineal en el orden del diseño', () => {
    expect(buildFailureLines(makeRecovery())).toEqual([
      'Base: pedidos_prod (production)',
      'Servidor: mysql-01 · MySQL 8.0.36',
      'Blueprint: Pedidos (pedidos)',
      'Versión: 0150 «índice de pedidos»',
      'Falló: sentencia 3 de 4 · 2026-10-14 10:32:11 · ana · 842 ms',
      'Error: Duplicate key name idx_pedidos_fecha',
      'SQL (3): CREATE INDEX idx_pedidos_fecha ON pedidos (fecha)',
      'Última aplicada bien: 0149 «alta de clientes»',
      'Avance guardado: 2 de 4 sentencias · con manifiesto de sentencias',
      'Estado: en cuarentena por una migración fallida',
      'ID de solicitud: req-abc123',
    ])
  })

  it('muestra solo el número si la versión no tiene nombre', () => {
    const base = makeRecovery()
    const data = makeRecovery({ failure: { ...base.failure!, version_name: null } })
    expect(buildFailureText(data)).toContain('Versión: 0150\n')
  })

  it('dice lo que falta en vez de inventarlo', () => {
    const base = makeRecovery()
    const data = makeRecovery({
      environment: null,
      current_version: null,
      progress: null,
      statements: [],
      server: { ...base.server, engine_version: null },
      failure: {
        ...base.failure!,
        engine_version: null,
        failed_statement_index: null,
        execution_ms: null,
        actor_username: null,
        request_id: null,
        error: null,
      },
    })
    const text = buildFailureText(data)
    expect(text).toContain('Base: pedidos_prod (sin entorno)')
    expect(text).toContain('MySQL (versión del motor no registrada)')
    expect(text).toContain(
      'Falló: sentencia no registrada · 2026-10-14 10:32:11 · usuario no registrado',
    )
    expect(text).toContain('Error: sin mensaje registrado')
    expect(text).toContain('Última aplicada bien: ninguna')
    expect(text).toContain('Avance guardado: ninguno')
    expect(text).not.toContain('ID de solicitud')
    expect(text).not.toContain('\nSQL (')
  })
})

describe('buildFailureLines · blueprint', () => {
  it('no repite el nombre cuando coincide con el slug', () => {
    const data = makeRecovery()
    const lines = buildFailureLines({
      ...data,
      blueprint: { ...data.blueprint, name: 'pedidos', slug: 'pedidos' },
    })
    expect(lines).toContain('Blueprint: pedidos')
  })
})
