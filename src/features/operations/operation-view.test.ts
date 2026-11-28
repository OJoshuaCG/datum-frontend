import { describe, expect, it } from 'vitest'
import type { ActiveOperation } from '@/lib/contracts'
import {
  describeOperation,
  elapsedText,
  minutesSince,
  operationHref,
  operationKey,
} from './operation-view'

function op(over: Partial<ActiveOperation>): ActiveOperation {
  return {
    kind: 'apply_all',
    id: 7,
    status: 'running',
    last_progress_at: '2026-11-28T10:00:00',
    stalled: false,
    cancel_requested: false,
    ...over,
  }
}

describe('describeOperation', () => {
  it('apply-all: nombra el blueprint y la versión, y cuenta bases y fallidas', () => {
    const view = describeOperation(
      op({
        model_id: 19,
        model_name: 'cirox-tenant',
        target_version: '0158',
        done: 3,
        total: 18,
        failed: 1,
      }),
    )
    expect(view.kindLabel).toBe('Aplicando migraciones')
    expect(view.target).toBe('cirox-tenant → 0158')
    expect(view.progress).toBe('3 de 18 bases · 1 fallida')
    expect(view.percent).toBe(17)
  })

  it('en cola se dice, y no inventa porcentaje si no hay total', () => {
    const view = describeOperation(op({ status: 'pending', done: 0, total: 0 }))
    expect(view.progress).toBe('en cola')
    expect(view.percent).toBeNull()
  })

  it('clonado: origen → destino y la fase en lenguaje claro', () => {
    const view = describeOperation(
      op({
        kind: 'clone',
        source_database_name: 'a',
        target_database_name: 'a_copy',
        phase: 'data',
      }),
    )
    expect(view.target).toBe('a → a_copy')
    expect(view.progress).toBe('datos')
    expect(view.percent).toBeNull()
  })

  it('lote: cuenta clonados terminados', () => {
    const view = describeOperation(op({ kind: 'clone_batch', id: 4, done: 2, total: 3 }))
    expect(view.target).toBe('lote #4')
    expect(view.progress).toBe('2 de 3 clonados')
  })

  it('avisa si se pidió cancelar', () => {
    expect(
      describeOperation(op({ kind: 'export', database_name: 'x', cancel_requested: true }))
        .progress,
    ).toContain('cancelación pedida')
  })

  it('una fase desconocida se muestra tal cual en vez de esconderse', () => {
    expect(
      describeOperation(op({ kind: 'export', database_name: 'x', phase: 'nueva' })).progress,
    ).toBe('nueva')
  })

  it('nunca pasa de 100 %', () => {
    expect(describeOperation(op({ done: 9, total: 3 })).percent).toBe(100)
  })
})

describe('operationHref', () => {
  it('lleva a la pantalla donde ya se sigue cada tipo', () => {
    expect(operationHref(op({ model_id: 19, id: 5 }))).toBe('/database-models/19/migrations?job=5')
    expect(operationHref(op({ kind: 'clone', id: 8 }))).toBe('/database-clones/8')
    expect(operationHref(op({ kind: 'clone_batch', id: 2 }))).toBe('/database-clones/lotes/2')
    expect(operationHref(op({ kind: 'export', id: 3, server_id: 1, database_name: 'a b' }))).toBe(
      '/database-exports?serverId=1&database=a%20b&jobId=3',
    )
    expect(operationHref(op({ kind: 'collation', id: 6, server_id: 2, database_name: 'db' }))).toBe(
      '/collation-conversions?serverId=2&database=db&jobId=6',
    )
  })

  it('sin los datos para armar la ruta no inventa un enlace', () => {
    expect(operationHref(op({ model_id: null }))).toBeNull()
    expect(operationHref(op({ kind: 'export', server_id: null }))).toBeNull()
  })
})

describe('tiempo', () => {
  const now = new Date('2026-11-28T10:30:00Z').getTime()

  it('interpreta la fecha del backend (UTC sin zona) como UTC', () => {
    expect(minutesSince('2026-11-28T10:00:00', now)).toBe(30)
    expect(minutesSince('2026-11-28T10:00:00Z', now)).toBe(30)
    expect(minutesSince(null, now)).toBeNull()
    expect(minutesSince('basura', now)).toBeNull()
  })

  it('lo dice en lenguaje claro', () => {
    expect(elapsedText('2026-11-28T10:29:40', now)).toBe('hace menos de 1 min')
    expect(elapsedText('2026-11-28T10:26:00', now)).toBe('hace 4 min')
    expect(elapsedText('2026-11-28T09:25:00', now)).toBe('hace 1 h 5 min')
    expect(elapsedText('2026-11-28T08:30:00', now)).toBe('hace 2 h')
  })

  it('el mismo id en dos tipos distintos no choca', () => {
    expect(operationKey({ kind: 'clone', id: 1 })).not.toBe(operationKey({ kind: 'export', id: 1 }))
  })
})
