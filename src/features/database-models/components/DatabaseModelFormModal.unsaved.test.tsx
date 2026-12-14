import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { server } from '@/test/server'
import { createTestQueryClient } from '@/test/utils'
import { CATALOG_FIXTURE, meFixture } from '@/test/fixtures/authz-catalog'
import { ThemeProvider } from '@/lib/theme/ThemeProvider'
import { ToastProvider } from '@/lib/toast/ToastProvider'
import { DatabaseModelFormModal } from './DatabaseModelFormModal'

const API = 'http://localhost/api/v1'

function BlueprintsScreen() {
  const [open, setOpen] = useState(true)
  return (
    <>
      <p>{open ? 'Formulario abierto' : 'Formulario cerrado'}</p>
      <DatabaseModelFormModal open={open} onClose={() => setOpen(false)} />
    </>
  )
}

/** El guard usa `useBlocker`, que solo existe bajo un data router. */
function renderScreen() {
  server.use(
    http.get(`${API}/auth/me`, () => HttpResponse.json({ data: meFixture({ role: 'owner' }) })),
    http.get(`${API}/authz/catalog`, () => HttpResponse.json({ data: CATALOG_FIXTURE })),
  )
  const router = createMemoryRouter(
    [
      { path: '/blueprints', element: <BlueprintsScreen /> },
      { path: '/otra', element: <p>Otra pantalla</p> },
    ],
    { initialEntries: ['/blueprints'] },
  )
  render(
    <ThemeProvider>
      <QueryClientProvider client={createTestQueryClient()}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  )
  return router
}

function mockCreate() {
  server.use(
    http.post(`${API}/database-models`, () =>
      HttpResponse.json({
        data: {
          id: 9,
          name: 'Facturación',
          slug: 'facturacion',
          description: null,
          current_version: '0.0.0',
          is_active: true,
          created_at: '2026-07-01T10:00:00Z',
          updated_at: '2026-07-01T10:00:00Z',
        },
      }),
    ),
  )
}

function fireBeforeUnload(): Event {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event
}

describe('DatabaseModelFormModal — salir del alta con cambios sin guardar', () => {
  it('sin cambios no pregunta: ni al navegar ni al cerrar la pestaña', async () => {
    const router = renderScreen()
    await screen.findByRole('dialog', { name: 'Crear blueprint' })

    expect(fireBeforeUnload().defaultPrevented).toBe(false)
    await router.navigate('/otra')
    expect(await screen.findByText('Otra pantalla')).toBeInTheDocument()
  })

  it('con texto escrito, navegar pide confirmación; «Quedarme» conserva lo escrito', async () => {
    const user = userEvent.setup()
    const router = renderScreen()
    await user.type(await screen.findByLabelText(/Nombre/), 'Facturación')

    await router.navigate('/otra')
    const confirm = await screen.findByRole('dialog', { name: 'Tienes cambios sin guardar' })
    expect(confirm).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/blueprints')

    await user.click(screen.getByRole('button', { name: 'Quedarme' }))
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Tienes cambios sin guardar' }),
      ).not.toBeInTheDocument(),
    )
    expect(screen.getByLabelText(/Nombre/)).toHaveValue('Facturación')
    expect(router.state.location.pathname).toBe('/blueprints')
  })

  it('«Salir sin guardar» completa la navegación', async () => {
    const user = userEvent.setup()
    const router = renderScreen()
    await user.type(await screen.findByLabelText(/Nombre/), 'Facturación')

    await router.navigate('/otra')
    await user.click(await screen.findByRole('button', { name: 'Salir sin guardar' }))
    expect(await screen.findByText('Otra pantalla')).toBeInTheDocument()
  })

  it('con cambios, cerrar o recargar la pestaña dispara el aviso del navegador', async () => {
    const user = userEvent.setup()
    renderScreen()
    await user.type(await screen.findByLabelText(/Nombre/), 'Facturación')

    expect(fireBeforeUnload().defaultPrevented).toBe(true)
  })

  it('«Cancelar» con texto escrito pide confirmar antes de descartar', async () => {
    const user = userEvent.setup()
    renderScreen()
    await user.type(await screen.findByLabelText(/Nombre/), 'Facturación')

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await screen.findByRole('dialog', { name: 'Tienes cambios sin guardar' })
    expect(screen.getByText('Formulario abierto')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Salir sin guardar' }))
    expect(await screen.findByText('Formulario cerrado')).toBeInTheDocument()
  })

  it('«Cancelar» sin cambios cierra directo', async () => {
    const user = userEvent.setup()
    renderScreen()
    await screen.findByRole('dialog', { name: 'Crear blueprint' })

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('Formulario cerrado')).toBeInTheDocument()
  })

  it('tras guardar con éxito el formulario se cierra sin preguntar', async () => {
    mockCreate()
    const user = userEvent.setup()
    const router = renderScreen()
    await user.type(await screen.findByLabelText(/Nombre/), 'Facturación')
    await user.type(screen.getByLabelText(/Slug/), 'facturacion')
    await user.click(screen.getByRole('button', { name: 'Crear blueprint' }))

    expect(await screen.findByText('Formulario cerrado')).toBeInTheDocument()
    expect(fireBeforeUnload().defaultPrevented).toBe(false)
    await router.navigate('/otra')
    expect(await screen.findByText('Otra pantalla')).toBeInTheDocument()
  })
})
