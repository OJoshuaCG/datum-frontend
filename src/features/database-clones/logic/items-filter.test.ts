import { describe, expect, it } from 'vitest'
import { parsePage, parsePageSize, parsePhaseFilter, parseStatusFilter } from './items-filter'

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
