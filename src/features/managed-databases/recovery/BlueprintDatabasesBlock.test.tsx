import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/utils'
import { BlueprintDatabasesBlock } from './BlueprintDatabasesBlock'
import { makeRecovery } from './recovery-fixtures'

const LIST_URL = 'http://localhost/api/v1/managed-databases/7/migrations/recovery/databases'

function db(id: number, name: string, state: 'error' | 'behind' | 'up_to_date' = 'behind') {
  return {
    managed_database_id: id,
    name,
    environment_slug: 'staging',
    server_name: 'srv',
    engine: 'mariadb',
    engine_version: '11.8',
    version: '0149',
    version_name: 'alta',
    state,
  }
}

/** Responde como el backend: filtra por `state` y `q`, y pagina. Registra cada petición. */
function mockList(all: ReturnType<typeof db>[], onRequest?: (url: URL) => void) {
  server.use(
    http.get(LIST_URL, ({ request }) => {
      const url = new URL(request.url)
      onRequest?.(url)
      const state = url.searchParams.get('state')
      const q = (url.searchParams.get('q') ?? '').toLowerCase()
      const page = Number(url.searchParams.get('page') ?? '1')
      const size = Number(url.searchParams.get('size') ?? '20')
      const rows = all.filter((d) => (!state || d.state === state) && d.name.includes(q))
      const pages = Math.max(1, Math.ceil(rows.length / size))
      return HttpResponse.json({
        data: rows.slice((page - 1) * size, page * size),
        pagination: {
          page,
          size,
          total: rows.length,
          pages,
          has_next: page < pages,
          has_prev: page > 1,
        },
      })
    }),
  )
}

const FLEET = [
  db(7, 'staging_cirox_test208_tenant', 'error'),
  ...Array.from({ length: 24 }, (_, i) =>
    db(100 + i, `cirox_${String(i).padStart(3, '0')}_tenant`),
  ),
  db(200, 'cirox_ok_tenant', 'up_to_date'),
]

function renderBlock(overrides: Parameters<typeof makeRecovery>[0] = {}) {
  const base = makeRecovery()
  const data = makeRecovery({
    blueprint_databases: {
      ...base.blueprint_databases,
      summary: { total: 26, up_to_date: 1, behind: 24, never_applied: 0, error: 1 },
      items: [FLEET[0]!],
      items_truncated: true,
    },
    ...overrides,
  })
  renderWithProviders(<BlueprintDatabasesBlock data={data} />)
}

describe('BlueprintDatabasesBlock · lista paginada', () => {
  it('pide la primera página y la pagina: 20 de 26 filas, no todas', async () => {
    mockList(FLEET)
    renderBlock()
    expect((await screen.findAllByText('staging_cirox_test208_tenant')).length).toBeGreaterThan(0)
    // La página 1 trae 20 filas (más la cabecera), no las 26 del blueprint.
    expect(screen.getAllByRole('row')).toHaveLength(21)
    expect(screen.queryByText('cirox_ok_tenant')).not.toBeInTheDocument()
    expect(screen.getByText(/Página 1 de 2 · 26 resultados/)).toBeInTheDocument()
  })

  it('el resumen y los contadores de los filtros se ven sin esperar la lista', () => {
    mockList(FLEET)
    renderBlock()
    expect(screen.getByText(/26 bases · 1 al día · 24 atrasadas/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Con error · 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Todas · 26' })).toBeInTheDocument()
  })

  it('filtrar por estado pide al servidor ese estado y vuelve a la página 1', async () => {
    const requests: URL[] = []
    mockList(FLEET, (url) => requests.push(url))
    renderBlock()
    await screen.findAllByText('staging_cirox_test208_tenant')
    await userEvent.click(screen.getByRole('button', { name: 'Con error · 1' }))
    await waitFor(() => expect(requests.at(-1)?.searchParams.get('state')).toBe('error'))
    expect(requests.at(-1)?.searchParams.get('page')).toBe('1')
    // Con una sola página no se pintan los controles de paginación.
    await waitFor(() => expect(screen.queryByText(/Página 1 de/)).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Con error · 1' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('escribir en el buscador amortigua: una sola petición con el texto final', async () => {
    const requests: URL[] = []
    mockList(FLEET, (url) => requests.push(url))
    renderBlock()
    await screen.findAllByText('staging_cirox_test208_tenant')
    const before = requests.length
    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar base' }), 'ok_')
    await waitFor(() => expect(requests.at(-1)?.searchParams.get('q')).toBe('ok_'))
    // Sin amortiguar habrían sido tres peticiones (una por tecla).
    expect(requests.length - before).toBeLessThanOrEqual(2)
    expect((await screen.findAllByText('cirox_ok_tenant')).length).toBeGreaterThan(0)
  })

  it('pasar de página pide esa página', async () => {
    const requests: URL[] = []
    mockList(FLEET, (url) => requests.push(url))
    renderBlock()
    await screen.findAllByText('staging_cirox_test208_tenant')
    await userEvent.click(screen.getByRole('button', { name: /siguiente/i }))
    await waitFor(() => expect(requests.at(-1)?.searchParams.get('page')).toBe('2'))
    expect(await screen.findByText(/Página 2 de 2/)).toBeInTheDocument()
  })

  it('sin coincidencias lo dice', async () => {
    mockList(FLEET)
    renderBlock()
    await screen.findAllByText('staging_cirox_test208_tenant')
    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar base' }), 'zzz')
    expect((await screen.findAllByText('Ninguna base coincide')).length).toBeGreaterThan(0)
  })

  it('sin databases.read (items vacío con bases) solo muestra el resumen y no pide la lista', () => {
    const requests = vi.fn()
    mockList(FLEET, requests)
    const base = makeRecovery()
    renderBlock({
      blueprint_databases: {
        ...base.blueprint_databases,
        summary: { total: 26, up_to_date: 1, behind: 24, never_applied: 0, error: 1 },
        items: [],
        items_truncated: false,
      },
    })
    expect(screen.getByText(/26 bases/)).toBeVisible()
    expect(screen.queryByRole('searchbox', { name: 'Buscar base' })).not.toBeInTheDocument()
    expect(requests).not.toHaveBeenCalled()
  })

  it('con un error del servidor lo dice en vez de quedarse cargando', async () => {
    server.use(
      http.get(LIST_URL, () => HttpResponse.json({ detail: { msg: 'x' } }, { status: 500 })),
    )
    renderBlock()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo cargar la lista de bases',
    )
    expect(within(screen.getByRole('alert')).queryByText('Cargando bases…')).not.toBeInTheDocument()
  })
})
