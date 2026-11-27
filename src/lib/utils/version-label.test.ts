import { describe, expect, it } from 'vitest'
import { formatVersionLabel } from './version-label'

describe('formatVersionLabel', () => {
  it('une la versión y el nombre entre comillas angulares', () => {
    expect(formatVersionLabel('0150', 'índice de pedidos')).toBe('0150 «índice de pedidos»')
  })

  it('muestra solo el número si no hay nombre', () => {
    expect(formatVersionLabel('0150')).toBe('0150')
    expect(formatVersionLabel('0150', null)).toBe('0150')
    expect(formatVersionLabel('0150', '   ')).toBe('0150')
  })

  it('no inventa una versión cuando falta', () => {
    expect(formatVersionLabel(null)).toBe('—')
    expect(formatVersionLabel(undefined, 'solo nombre')).toBe('«solo nombre»')
  })
})
