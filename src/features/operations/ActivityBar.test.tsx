import { describe, expect, it } from 'vitest'
import { useMutation } from '@tanstack/react-query'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/utils'
import { ActivityBar } from './ActivityBar'
import { operationMeta } from './operation-meta'

const URL = 'http://localhost/api/v1/operations/active'

function job(over: Record<string, unknown> = {}) {
  return {
    kind: 'apply_all',
    id: 50,
    status: 'running',
    done: 3,
    total: 18,
    failed: 1,
    started_at: new Date(Date.now() - 4 * 60_000).toISOString(),
    last_progress_at: new Date(Date.now() - 30_000).toISOString(),
    stalled: false,
    cancel_requested: false,
    created_by_username: 'ana',
    model_id: 19,
    model_name: 'cirox-tenant',
    target_version: '0158',
    ...over,
  }
}

function mockOps(operations: unknown[], kinds = ['apply_all', 'clone']) {
  server.use(http.get(URL, () => HttpResponse.json({ data: { operations, kinds_visible: kinds } })))
}

describe('ActivityBar', () => {
  it('sin nada en curso no ocupa espacio', async () => {
    mockOps([])
    const { container } = renderWithProviders(<ActivityBar />)
    // Se espera a que la consulta responda antes de afirmar la ausencia.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(container.querySelector('section')).toBeNull()
  })

  it('muestra qué corre, cuánto avanzó y quién la lanzó, con enlace a su pantalla', async () => {
    mockOps([job()])
    renderWithProviders(<ActivityBar />)
    const bar = await screen.findByRole('region', { name: 'Actividad en curso' })
    expect(within(bar).getByText('1 operación en curso')).toBeInTheDocument()
    expect(within(bar).getByText('Aplicando migraciones')).toBeInTheDocument()
    expect(within(bar).getByText('cirox-tenant → 0158')).toBeInTheDocument()
    expect(within(bar).getByText('3 de 18 bases · 1 fallida')).toBeInTheDocument()
    expect(within(bar).getByText(/lanzada por ana/)).toBeInTheDocument()
    expect(within(bar).getByRole('link', { name: 'Ver' })).toHaveAttribute(
      'href',
      '/database-models/19/migrations?job=50',
    )
    expect(within(bar).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '17')
  })

  it('queda fija bajo la barra superior', async () => {
    mockOps([job()])
    renderWithProviders(<ActivityBar />)
    const bar = await screen.findByRole('region', { name: 'Actividad en curso' })
    expect(bar.className).toContain('sticky')
    expect(bar.className).toContain('top-[var(--topbar-h)]')
  })

  it('avisa de una operación sin avance y cuenta cuántas hay así', async () => {
    mockOps([
      job({ stalled: true, last_progress_at: new Date(Date.now() - 12 * 60_000).toISOString() }),
    ])
    renderWithProviders(<ActivityBar />)
    expect(await screen.findByText(/Sin avance desde hace 12 min/)).toBeInTheDocument()
    expect(screen.getByText('1 sin avance')).toBeInTheDocument()
  })

  it('con varias, muestra dos y el resto detrás de «Ver todas»', async () => {
    mockOps([job({ id: 1 }), job({ id: 2 }), job({ id: 3 }), job({ id: 4 })])
    renderWithProviders(<ActivityBar />)
    const bar = await screen.findByRole('region', { name: 'Actividad en curso' })
    expect(within(bar).getByText('4 operaciones en curso')).toBeInTheDocument()
    expect(within(bar).getAllByRole('listitem')).toHaveLength(2)
    expect(within(bar).getByText(/y 2 más sin mostrar/)).toBeInTheDocument()

    await userEvent.click(within(bar).getByRole('button', { name: 'Ver todas (4)' }))
    expect(within(bar).getAllByRole('listitem')).toHaveLength(4)
    await userEvent.click(within(bar).getByRole('button', { name: 'Ver menos' }))
    expect(within(bar).getAllByRole('listitem')).toHaveLength(2)
  })

  it('no truena si el endpoint falla: la barra es contexto, no una pantalla de trabajo', async () => {
    server.use(http.get(URL, () => HttpResponse.json({ detail: { msg: 'x' } }, { status: 500 })))
    const { container } = renderWithProviders(<ActivityBar />)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(container.querySelector('section')).toBeNull()
  })
})

describe('ActivityBar · operaciones síncronas', () => {
  function SyncOp({ dryRun = false }: { dryRun?: boolean }) {
    const mutation = useMutation({
      meta: operationMeta('Aplicando migraciones', 7, {
        ignoreWhen: (variables) => (variables as { dryRun?: boolean }).dryRun === true,
      }),
      mutationFn: () => new Promise<void>(() => undefined), // en vuelo para siempre
    })
    return (
      <>
        <button type="button" onClick={() => mutation.mutate({ dryRun } as never)}>
          lanzar
        </button>
        <ActivityBar />
      </>
    )
  }

  it('aparece mientras la petición sigue en curso, con su enlace a la pantalla de la base', async () => {
    mockOps([])
    renderWithProviders(<SyncOp />)
    await userEvent.click(screen.getByRole('button', { name: 'lanzar' }))
    const bar = await screen.findByRole('region', { name: 'Actividad en curso' })
    expect(within(bar).getByText('Aplicando migraciones')).toBeInTheDocument()
    expect(within(bar).getByText('base #7')).toBeInTheDocument()
    expect(within(bar).getByText('en curso en el motor')).toBeInTheDocument()
    expect(within(bar).getByRole('link', { name: 'Ver' })).toHaveAttribute(
      'href',
      '/managed-databases/7/migrations',
    )
  })

  it('una previsualización (dry run) no es una operación y no aparece', async () => {
    mockOps([])
    const { container } = renderWithProviders(<SyncOp dryRun />)
    await userEvent.click(screen.getByRole('button', { name: 'lanzar' }))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(container.querySelector('section')).toBeNull()
  })
})
