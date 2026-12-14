import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/utils'
import { CATALOG_FIXTURE, meFixture, pageOf } from '@/test/fixtures/authz-catalog'
import { ApiTokenFormModal } from './ApiTokenFormModal'

const API = 'http://localhost/api/v1'

/** Los siete del techo de agente que publica el backend (api-reference-v30). */
const AGENT_SCOPES = [
  'blueprints.read',
  'catalogs.read',
  'clones.read',
  'databases.read',
  'environments.read',
  'exports.read',
  'schema_diff.read',
]

function mockBackend() {
  server.use(
    http.get(`${API}/auth/me`, () => HttpResponse.json({ data: meFixture() })),
    http.get(`${API}/authz/catalog`, () => HttpResponse.json({ data: CATALOG_FIXTURE })),
    http.get(`${API}/projects`, () => HttpResponse.json(pageOf([]))),
  )
}

describe('ApiTokenFormModal — scopes de agente', () => {
  it('ofrece de entrada los scopes `agent_allowed` del catálogo, sin esperar al 422', async () => {
    mockBackend()
    renderWithProviders(<ApiTokenFormModal open onClose={() => {}} onCreated={() => {}} />)

    const title = await screen.findByText('Permisos disponibles para agentes')
    const box = title.closest('div') ?? document.body
    const offered = within(box)
      .getAllByRole('button')
      .map((button) => button.textContent ?? '')
      .sort()
    expect(offered).toEqual(AGENT_SCOPES)
  })

  it('tocar un scope lo agrega como chip y deja de ofrecerlo', async () => {
    mockBackend()
    const user = userEvent.setup()
    renderWithProviders(<ApiTokenFormModal open onClose={() => {}} onCreated={() => {}} />)

    const chip = await screen.findByRole('button', { name: 'catalogs.read' })
    await user.click(chip)

    expect(screen.getByRole('button', { name: 'Quitar catalogs.read' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'catalogs.read' })).toBeDisabled()
  })
})

describe('ApiTokenFormModal — bases sin proyecto asignado', () => {
  const LABEL = 'Ver bases de datos sin proyecto asignado'

  it('nace apagada y, con access.admin, se puede encender', async () => {
    server.use(
      http.get(`${API}/auth/me`, () =>
        HttpResponse.json({ data: meFixture({ global_capabilities: ['access_admin'] }) }),
      ),
      http.get(`${API}/authz/catalog`, () => HttpResponse.json({ data: CATALOG_FIXTURE })),
      http.get(`${API}/projects`, () => HttpResponse.json(pageOf([]))),
    )
    const user = userEvent.setup()
    renderWithProviders(<ApiTokenFormModal open onClose={() => {}} onCreated={() => {}} />)

    const checkbox = await screen.findByRole('checkbox', { name: LABEL })
    expect(checkbox).not.toBeChecked()
    await waitFor(() => expect(checkbox).toBeEnabled())
    await user.click(checkbox)
    expect(checkbox).toBeChecked()
  })

  it('sin environments.write ni access.admin queda bloqueada con el motivo visible', async () => {
    server.use(
      http.get(`${API}/auth/me`, () =>
        HttpResponse.json({
          data: meFixture({ role: 'viewer', capabilities: ['tokens.own'] }),
        }),
      ),
      http.get(`${API}/authz/catalog`, () => HttpResponse.json({ data: CATALOG_FIXTURE })),
      http.get(`${API}/projects`, () => HttpResponse.json(pageOf([]))),
    )
    renderWithProviders(<ApiTokenFormModal open onClose={() => {}} onCreated={() => {}} />)

    const checkbox = await screen.findByRole('checkbox', { name: LABEL })
    await waitFor(() => expect(checkbox).toBeDisabled())
    expect(screen.getByText(/requiere el permiso/)).toBeVisible()
  })
})

describe('ApiTokenFormModal — estado de la lista de permisos', () => {
  const LIST_TITLE = 'Permisos disponibles para agentes'
  const ERROR_TITLE = 'No se pudo cargar la lista de permisos disponibles'

  it('si el catálogo falla lo avisa y «Reintentar» trae la lista', async () => {
    let catalogCalls = 0
    server.use(
      http.get(`${API}/auth/me`, () => HttpResponse.json({ data: meFixture() })),
      http.get(`${API}/authz/catalog`, () => {
        catalogCalls += 1
        return catalogCalls === 1
          ? HttpResponse.json({ detail: { msg: 'boom', type: 'internal' } }, { status: 500 })
          : HttpResponse.json({ data: CATALOG_FIXTURE })
      }),
      http.get(`${API}/projects`, () => HttpResponse.json(pageOf([]))),
    )
    const user = userEvent.setup()
    renderWithProviders(<ApiTokenFormModal open onClose={() => {}} onCreated={() => {}} />)

    expect(await screen.findByText(ERROR_TITLE)).toBeInTheDocument()
    expect(screen.queryByText(LIST_TITLE)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByText(LIST_TITLE)).toBeInTheDocument()
    expect(screen.queryByText(ERROR_TITLE)).not.toBeInTheDocument()
  })

  it('un 403 del catálogo no ofrece «Reintentar»', async () => {
    server.use(
      http.get(`${API}/auth/me`, () => HttpResponse.json({ data: meFixture() })),
      http.get(`${API}/authz/catalog`, () =>
        HttpResponse.json(
          {
            detail: {
              msg: 'Sin permiso',
              type: 'AppHttpException',
              public_context: { code: 'access.forbidden' },
            },
          },
          { status: 403 },
        ),
      ),
      http.get(`${API}/projects`, () => HttpResponse.json(pageOf([]))),
    )
    renderWithProviders(<ApiTokenFormModal open onClose={() => {}} onCreated={() => {}} />)

    expect(await screen.findByText(ERROR_TITLE)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument()
  })

  it('sin `catalog_version` en /auth/me explica que hay que escribir el permiso', async () => {
    server.use(
      http.get(`${API}/auth/me`, () =>
        HttpResponse.json({ data: { ...meFixture(), catalog_version: null } }),
      ),
      http.get(`${API}/projects`, () => HttpResponse.json(pageOf([]))),
    )
    renderWithProviders(<ApiTokenFormModal open onClose={() => {}} onCreated={() => {}} />)

    expect(
      await screen.findByText(/El servidor no publica la lista de permisos/),
    ).toBeInTheDocument()
    expect(screen.queryByText(LIST_TITLE)).not.toBeInTheDocument()
  })
})
