import { describe, expect, it } from 'vitest'
import type { CloneItemOut } from '@/lib/contracts'
import {
  countFailedItems,
  filterCloneItems,
  paginateInMemory,
  parsePage,
  parsePageSize,
  parsePhaseFilter,
  parseStatusFilter,
} from './items-filter'

function item(
  seq: number,
  kind: CloneItemOut['kind'],
  status: CloneItemOut['status'],
): CloneItemOut {
  return {
    id: seq,
    job_id: 110,
    seq,
    kind,
    object_type: 'table',
    object_name: `t${seq}`,
    status,
    error: status === 'failed' ? 'boom' : null,
    rows_copied: null,
    execution_ms: null,
    executed_at: null,
  }
}

const ITEMS = [
  item(1, 'clean', 'applied'),
  item(2, 'structure', 'failed'),
  item(3, 'structure', 'skipped'),
  item(4, 'data', null),
  item(5, 'data', 'failed'),
]

describe('filterCloneItems', () => {
  it('sin filtros devuelve todo', () => {
    expect(filterCloneItems(ITEMS, 'all', 'all')).toHaveLength(5)
  })
  it('filtra por estado y por fase combinados', () => {
    expect(filterCloneItems(ITEMS, 'failed', 'data').map((i) => i.seq)).toEqual([5])
  })
  it('un paso sin estado no cuenta como aplicado', () => {
    expect(filterCloneItems(ITEMS, 'applied', 'all').map((i) => i.seq)).toEqual([1])
  })
})

describe('countFailedItems', () => {
  it('cuenta solo los fallidos', () => {
    expect(countFailedItems(ITEMS)).toBe(2)
  })
})

describe('parsers de URL', () => {
  it('valores desconocidos caen en el valor neutro', () => {
    expect(parseStatusFilter('zzz')).toBe('all')
    expect(parsePhaseFilter(null)).toBe('all')
    expect(parseStatusFilter('failed')).toBe('failed')
    expect(parsePage('-3')).toBe(1)
    expect(parsePage('abc')).toBe(1)
    expect(parsePage('4')).toBe(4)
  })
  it('un tamaño no ofrecido vuelve al por defecto', () => {
    expect(parsePageSize('7')).toBe(parsePageSize(null))
    expect(parsePageSize('25')).toBe(25)
  })
})

describe('paginateInMemory', () => {
  it('corta la página y ajusta una página fuera de rango', () => {
    const result = paginateInMemory([1, 2, 3, 4, 5], 9, 2)
    expect(result.page).toBe(3)
    expect(result.rows).toEqual([5])
    expect(result.hasNext).toBe(false)
    expect(result.hasPrev).toBe(true)
  })
  it('lista vacía tiene una página', () => {
    expect(paginateInMemory([], 1, 25).pages).toBe(1)
  })
})
