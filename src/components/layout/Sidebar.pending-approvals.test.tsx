import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/utils'
import { meFixture } from '@/test/fixtures/authz-catalog'
import { Sidebar } from './Sidebar'

const API = 'http://localhost/api/v1'

function mockSession() {
  server.use(
    http.get(`${API}/auth/me`, () => HttpResponse.json({ data: meFixture({ role: 'owner' }) })),
  )
}

describe('Sidebar — «Pendientes»', () => {
  it('muestra el contador y lo anuncia a lectores de pantalla', async () => {
    mockSession()
    server.use(
      http.get(`${API}/pending-approvals/count`, () =>
        HttpResponse.json({
          data: { total: 3, by_type: { access_elevation: 3 }, types_visible: ['access_elevation'] },
        }),
      ),
    )
    renderWithProviders(<Sidebar />)
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('3 pendientes de aprobación'),
    )
    expect(screen.getByRole('link', { name: /Pendientes/ })).toHaveTextContent('3')
  })

  it('con cero pendientes la entrada queda sin contador y sin anuncio', async () => {
    mockSession()
    server.use(
      http.get(`${API}/pending-approvals/count`, () =>
        HttpResponse.json({
          data: { total: 0, by_type: {}, types_visible: ['access_elevation'] },
        }),
      ),
    )
    renderWithProviders(<Sidebar />)
    const link = await screen.findByRole('link', { name: /Pendientes/ })
    await waitFor(() => expect(screen.getByRole('status')).toBeEmptyDOMElement())
    expect(link).toHaveTextContent(/^Pendientes$/)
  })

  it('si el contador responde 403 esconde la entrada', async () => {
    mockSession()
    server.use(
      http.get(`${API}/pending-approvals/count`, () =>
        HttpResponse.json({ detail: 'forbidden' }, { status: 403 }),
      ),
    )
    renderWithProviders(<Sidebar />)
    await screen.findByRole('link', { name: 'Servidores' })
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: /Pendientes/ })).not.toBeInTheDocument(),
    )
  })
})
