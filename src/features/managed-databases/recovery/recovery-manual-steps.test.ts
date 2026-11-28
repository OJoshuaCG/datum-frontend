import { describe, expect, it } from 'vitest'
import { buildReadOnlyQueries, parseDuplicateObject } from './recovery-manual-steps'

describe('parseDuplicateObject', () => {
  it('reconoce columna, índice y tabla de MySQL/MariaDB', () => {
    expect(parseDuplicateObject("(1060) Duplicate column name 'tenant_id'")).toEqual({
      kind: 'column',
      name: 'tenant_id',
    })
    expect(parseDuplicateObject("(1061) Duplicate key name 'idx_pedidos'")).toEqual({
      kind: 'key',
      name: 'idx_pedidos',
    })
    expect(parseDuplicateObject("(1050) Table 'pedidos' already exists")).toEqual({
      kind: 'table',
      name: 'pedidos',
    })
  })

  it('devuelve null si no hay error o no se reconoce', () => {
    expect(parseDuplicateObject(null)).toBeNull()
    expect(parseDuplicateObject('otra cosa')).toBeNull()
  })

  it('no arma SQL con un nombre que no sea un identificador simple (inyección)', () => {
    // Solo cuenta el primer literal entre comillas y debe ser un identificador simple: lo que
    // venga después (`; DROP TABLE …`) nunca llega al SQL.
    expect(parseDuplicateObject("(1060) Duplicate column name 'a'; DROP TABLE x; --'")).toEqual({
      kind: 'column',
      name: 'a',
    })
    expect(parseDuplicateObject("(1060) Duplicate column name 'a`; DROP TABLE x; --'")).toBeNull()
    expect(parseDuplicateObject("(1060) Duplicate column name 'a b'")).toBeNull()
    expect(parseDuplicateObject(`(1060) Duplicate column name '${'a'.repeat(65)}'`)).toBeNull()
  })
})

describe('buildReadOnlyQueries', () => {
  it('son solo lectura: SELECT/SHOW, nunca DDL ni escritura', () => {
    for (const kind of ['column', 'key', 'table'] as const) {
      const sql = buildReadOnlyQueries({ kind, name: 'x' })
        .filter((line) => !line.startsWith('--'))
        .join(' ')
      expect(sql).toMatch(/^(SELECT|SHOW)\b/)
      expect(sql).not.toMatch(
        /\b(ALTER|DROP|INSERT|UPDATE|DELETE|TRUNCATE)\b|(?<!SHOW )\bCREATE\b/i,
      )
    }
  })

  it('apunta al objeto que chocó dentro de la base actual', () => {
    const column = buildReadOnlyQueries({ kind: 'column', name: 'tenant_id' }).join('\n')
    expect(column).toContain("TABLE_SCHEMA = DATABASE() AND COLUMN_NAME = 'tenant_id'")
    expect(buildReadOnlyQueries({ kind: 'table', name: 'pedidos' }).join('\n')).toContain(
      'SHOW CREATE TABLE `pedidos`',
    )
  })
})
