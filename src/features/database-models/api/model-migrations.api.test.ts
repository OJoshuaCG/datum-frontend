import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '@/test/server'
import { FETCH_ALL_MIGRATIONS_MAX_PAGES, fetchAllModelMigrations } from './model-migrations.api'

/**
 * `fetchAllModelMigrations` trae el catálogo completo. Lo que se fija acá: devuelve TODAS las
 * versiones en orden, pide la página 1 primero y las demás sin esperar una a otra, y avisa
 * (`truncated`) cuando topa el límite en vez de devolver una lista corta en silencio.
 */

function summary(version: number) {
  const padded = String(version).padStart(4, '0')
  return {
    id: version,
    model_id: 1,
    version: padded,
    name: `v${padded}`,
    has_mysql_override: false,
    has_postgresql_override: false,
    has_rollback: false,
    checksum: 'c'.repeat(64),
    created_at: '2026-11-01T10:00:00',
  }
}

function mockCatalog(total: number, size = 50) {
  const requested: number[] = []
  const inFlight = { current: 0, peak: 0 }
  server.use(
    http.get('*/api/v1/database-models/1/migrations', async ({ request }) => {
      const page = Number(new URL(request.url).searchParams.get('page') ?? '1')
      requested.push(page)
      inFlight.current += 1
      inFlight.peak = Math.max(inFlight.peak, inFlight.current)
      await new Promise((resolve) => setTimeout(resolve, 20))
      inFlight.current -= 1
      const pages = Math.ceil(total / size)
      const from = (page - 1) * size
      const items = Array.from({ length: Math.max(0, Math.min(size, total - from)) }, (_, i) =>
        summary(from + i + 1),
      )
      return HttpResponse.json({
        data: items,
        pagination: {
          page,
          size,
          total,
          pages,
          has_next: page < pages,
          has_prev: page > 1,
        },
      })
    }),
  )
  return { requested, inFlight }
}

describe('fetchAllModelMigrations', () => {
  it('devuelve las 158 versiones completas y en orden', async () => {
    mockCatalog(158)
    const { items, truncated } = await fetchAllModelMigrations(1)
    expect(items).toHaveLength(158)
    expect(items.map((item) => item.version)).toEqual(
      Array.from({ length: 158 }, (_, i) => String(i + 1).padStart(4, '0')),
    )
    expect(truncated).toBe(false)
  })

  it('pide la página 1 primero y las demás en paralelo', async () => {
    const { requested, inFlight } = mockCatalog(158)
    await fetchAllModelMigrations(1)
    expect(requested[0]).toBe(1)
    expect([...requested].sort()).toEqual([1, 2, 3, 4])
    // Las páginas 2..4 estaban en vuelo a la vez: en serie el pico habría sido 1.
    expect(inFlight.peak).toBeGreaterThan(1)
  })

  it('una sola página no hace pedidos de más', async () => {
    const { requested } = mockCatalog(10)
    const { items } = await fetchAllModelMigrations(1)
    expect(items).toHaveLength(10)
    expect(requested).toEqual([1])
  })

  it('avisa `truncated` al topar el límite de páginas', async () => {
    const total = 50 * (FETCH_ALL_MIGRATIONS_MAX_PAGES + 2)
    const { requested } = mockCatalog(total)
    const { items, truncated } = await fetchAllModelMigrations(1)
    expect(truncated).toBe(true)
    expect(requested).toHaveLength(FETCH_ALL_MIGRATIONS_MAX_PAGES)
    expect(items).toHaveLength(50 * FETCH_ALL_MIGRATIONS_MAX_PAGES)
  })
})
