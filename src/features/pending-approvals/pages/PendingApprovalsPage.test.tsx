import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/utils'
import { meFixture } from '@/test/fixtures/authz-catalog'
import {
  DATA_ACCESS_ALREADY_RESOLVED_CODE,
  PENDING_DUPLICATE_CODE,
  PENDING_SQL_CHANGED_CODE,
} from '@/lib/contracts'
import { PendingApprovalsPage } from './PendingApprovalsPage'

const API = 'http://localhost/api/v1'
const PAGINATION = { page: 1, size: 20, total: 1, pages: 1, has_next: false, has_prev: false }
const REASON = 'Revisé el SQL con el equipo de datos y es seguro.'
const SQL_HASH = 'hash-visto-por-la-persona'

const NO_ACTIONS = { approve: null, reject: null }

const DESTRUCTIVE_ITEM = {
  key: 'destructive_migration:7',
  type: 'destructive_migration',
  title: 'Migración 0007 «quitar columna»',
  summary: 'Borra la columna legacy_code de customers.',
  requested_by: { id: 3, username: 'ana' },
  created_at: '2026-12-01T10:00:00',
  expires_at: null,
  can_decide: true,
  blocked_reason: null,
  reinforced_confirmation: true,
  detail_path: '/api/v1/pending-approvals/destructive-migrations/7',
  actions: NO_ACTIONS,
  detail: { migration_id: 7 },
}

const ACCESS_ITEM_BLOCKED = {
  key: 'access_elevation:12',
  type: 'access_elevation',
  title: 'Elevar a beto a owner',
  summary: 'Pide el rol owner.',
  requested_by: { id: 5, username: 'beto' },
  created_at: '2026-12-01T09:00:00',
  expires_at: null,
  can_decide: false,
  blocked_reason: 'self_approval',
  reinforced_confirmation: false,
  detail_path: null,
  actions: {
    approve: { method: 'POST', path: '/api/v1/access-requests/12/approve', requires_step_up: true },
    reject: { method: 'POST', path: '/api/v1/access-requests/12/reject', requires_step_up: true },
  },
  detail: {},
}

const DATA_ACCESS_ITEM = {
  key: 'data_access:21',
  type: 'data_access',
  title: 'Lectura de datos en crm_prod',
  summary: 'Pide leer datos de crm_prod.',
  requested_by: { id: 5, username: 'beto' },
  created_at: '2026-12-01T08:00:00',
  expires_at: null,
  can_decide: true,
  blocked_reason: null,
  reinforced_confirmation: false,
  detail_path: null,
  actions: {
    approve: {
      method: 'POST',
      path: '/api/v1/managed-databases/21/data-access/approve',
      requires_step_up: true,
    },
    reject: {
      method: 'POST',
      path: '/api/v1/managed-databases/21/data-access/reject',
      requires_step_up: true,
    },
  },
  detail: { managed_database_id: 21, database_name: 'crm_prod', environment_slug: 'prod' },
}

/** Respuesta de `POST .../data-access/reject`: la credencial de datos, con el acceso ya cerrado. */
const REJECTED_DATA_CREDENTIAL = {
  managed_database_id: 21,
  has_data_credential: true,
  data_access_allowed: false,
  data_access_state: 'closed',
  data_access_second_approver_required: true,
}

function destructiveDetail(overrides: Record<string, unknown> = {}) {
  return {
    migration_id: 7,
    model_id: 4,
    model_name: 'crm-core',
    version: '0007',
    name: 'quitar columna',
    direction: 'up',
    sql_hash: SQL_HASH,
    sql: 'ALTER TABLE customers DROP COLUMN legacy_code;',
    sql_mysql: null,
    sql_postgresql: null,
    reasons_by_engine: { mysql: ['drop_column'] },
    approval_status: 'pending',
    author: { id: 3, username: 'ana' },
    last_sql_editor: { id: 3, username: 'ana' },
    affected_databases: [
      { id: 1, name: 'crm_prod', environment_slug: 'prod', cached_version: '0006' },
    ],
    affected_databases_total: 1,
    can_decide: true,
    blocked_reason: null,
    actions: {
      approve: {
        method: 'POST',
        path: '/api/v1/database-models/4/migrations/0007/destructive-approvals',
        requires_step_up: true,
      },
      reject: null,
    },
    ...overrides,
  }
}

const APPROVAL_RESPONSE = {
  id: 90,
  model_migration_id: 7,
  database_model_id: 4,
  version: '0007',
  direction: 'up',
  scope: 'blueprint',
  managed_database_id: null,
  sql_hash: SQL_HASH,
  hash_basis: 'sql',
  author: { admin_id: 3, username: 'ana' },
  last_sql_editor: { admin_id: 3, username: 'ana' },
  author_unknown: false,
  reason: REASON,
  approved_by: { admin_id: 9, username: 'yo' },
  approved_at: '2026-12-02T10:00:00',
  is_live: true,
}

function mockList(items: unknown[]) {
  server.use(
    http.get(`${API}/auth/me`, () => HttpResponse.json({ data: meFixture({ role: 'owner' }) })),
    http.get(`${API}/pending-approvals/count`, () =>
      HttpResponse.json({
        data: {
          total: items.length,
          by_type: { destructive_migration: items.length },
          types_visible: ['destructive_migration', 'access_elevation'],
        },
      }),
    ),
    http.get(`${API}/pending-approvals`, () =>
      HttpResponse.json({
        data: items,
        pagination: { ...PAGINATION, total: items.length },
      }),
    ),
  )
}

function renderOpen(itemKey: string) {
  return renderWithProviders(<PendingApprovalsPage />, {
    route: `/pending-approvals?item=${encodeURIComponent(itemKey)}`,
  })
}

async function fillApproval(user: ReturnType<typeof userEvent.setup>) {
  const dialog = await screen.findByRole('dialog', { name: /Aprobar:/ })
  await user.type(within(dialog).getByLabelText(/Motivo de la aprobación/), REASON)
  await user.type(within(dialog).getByLabelText(/Escribí «crm-core»/), 'crm-core')
  return dialog
}

describe('PendingApprovalsPage', () => {
  it('lista vacía: explica qué es la bandeja en vez de mostrar una tabla en blanco', async () => {
    mockList([])
    renderWithProviders(<PendingApprovalsPage />, { route: '/pending-approvals' })
    // DataTable pinta el estado vacío en la tabla y en las tarjetas: puede aparecer más de una vez.
    expect((await screen.findAllByText('No hay nada pendiente de aprobar')).length).toBeGreaterThan(
      0,
    )
  })

  it('si la lista falla, muestra el error con «Reintentar» y no una tabla', async () => {
    mockList([])
    server.use(
      http.get(`${API}/pending-approvals`, () =>
        HttpResponse.json({ detail: 'boom' }, { status: 500 }),
      ),
    )
    renderWithProviders(<PendingApprovalsPage />, { route: '/pending-approvals' })
    expect(await screen.findByText('No se pudieron cargar los pendientes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Reintentar/ })).toBeInTheDocument()
  })

  it('con can_decide=false no hay botones de decidir y se explica el motivo', async () => {
    mockList([ACCESS_ITEM_BLOCKED])
    renderOpen(ACCESS_ITEM_BLOCKED.key)
    const dialog = await screen.findByRole('dialog', { name: /Elevar a beto a owner/ })
    expect(within(dialog).getByText('No podés decidir este pendiente')).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Aprobar' })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Rechazar' })).not.toBeInTheDocument()
  })

  it('una destructiva muestra el SQL exacto y no ofrece «Rechazar» (el backend no lo tiene)', async () => {
    mockList([DESTRUCTIVE_ITEM])
    server.use(
      http.get(`${API}/pending-approvals/destructive-migrations/7`, () =>
        HttpResponse.json({ data: destructiveDetail() }),
      ),
    )
    renderOpen(DESTRUCTIVE_ITEM.key)
    // El SQL resaltado se reparte en un <span> por token: se compara el texto del documento.
    await waitFor(() =>
      expect(document.body.textContent).toContain('ALTER TABLE customers DROP COLUMN legacy_code;'),
    )
    expect(screen.getByText(/drop_column/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Aprobar' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Rechazar' })).not.toBeInTheDocument()
  })

  it('aprobar pide repetir el nombre del blueprint y envía el expected_sql_hash visto', async () => {
    const user = userEvent.setup()
    mockList([DESTRUCTIVE_ITEM])
    let sentBody: Record<string, unknown> | null = null
    server.use(
      http.get(`${API}/pending-approvals/destructive-migrations/7`, () =>
        HttpResponse.json({ data: destructiveDetail() }),
      ),
      http.post(
        `${API}/database-models/4/migrations/0007/destructive-approvals`,
        async ({ request }) => {
          sentBody = (await request.json()) as Record<string, unknown>
          return HttpResponse.json({ data: APPROVAL_RESPONSE })
        },
      ),
    )
    renderOpen(DESTRUCTIVE_ITEM.key)
    await user.click(await screen.findByRole('button', { name: 'Aprobar' }))

    const dialog = await screen.findByRole('dialog', { name: /Aprobar:/ })
    const confirm = within(dialog).getByRole('button', { name: 'Aprobar' })
    expect(confirm).toBeDisabled()
    await user.type(within(dialog).getByLabelText(/Motivo de la aprobación/), REASON)
    expect(confirm).toBeDisabled()
    await user.type(within(dialog).getByLabelText(/Escribí «crm-core»/), 'crm-core')
    expect(confirm).toBeEnabled()
    await user.click(confirm)

    await waitFor(() => expect(sentBody).not.toBeNull())
    expect(sentBody).toMatchObject({
      direction: 'up',
      expected_sql_hash: SQL_HASH,
      reason: REASON,
    })
  })

  it('doble clic en confirmar envía una sola petición', async () => {
    const user = userEvent.setup()
    mockList([DESTRUCTIVE_ITEM])
    let posts = 0
    server.use(
      http.get(`${API}/pending-approvals/destructive-migrations/7`, () =>
        HttpResponse.json({ data: destructiveDetail() }),
      ),
      http.post(`${API}/database-models/4/migrations/0007/destructive-approvals`, async () => {
        posts += 1
        // La respuesta tarda: el segundo clic llega con la primera aún en vuelo.
        await new Promise((resolve) => setTimeout(resolve, 150))
        return HttpResponse.json({ data: APPROVAL_RESPONSE })
      }),
    )
    renderOpen(DESTRUCTIVE_ITEM.key)
    await user.click(await screen.findByRole('button', { name: 'Aprobar' }))
    const dialog = await fillApproval(user)
    const confirm = within(dialog).getByRole('button', { name: 'Aprobar' })
    await user.dblClick(confirm)

    await waitFor(() => expect(posts).toBe(1))
    await new Promise((resolve) => setTimeout(resolve, 250))
    expect(posts).toBe(1)
  })

  it('409 sql_changed: avisa que el SQL cambió, recarga el detalle y no aprueba nada', async () => {
    const user = userEvent.setup()
    mockList([DESTRUCTIVE_ITEM])
    let detailReads = 0
    server.use(
      http.get(`${API}/pending-approvals/destructive-migrations/7`, () => {
        detailReads += 1
        return HttpResponse.json({
          data:
            detailReads === 1
              ? destructiveDetail()
              : destructiveDetail({
                  sql: 'ALTER TABLE customers DROP COLUMN otra;',
                  sql_hash: 'h2',
                }),
        })
      }),
      http.post(`${API}/database-models/4/migrations/0007/destructive-approvals`, () =>
        HttpResponse.json(
          {
            detail: {
              msg: 'El SQL cambió.',
              type: 'AppHttpException',
              public_context: { code: PENDING_SQL_CHANGED_CODE },
            },
          },
          { status: 409 },
        ),
      ),
    )
    renderOpen(DESTRUCTIVE_ITEM.key)
    await user.click(await screen.findByRole('button', { name: 'Aprobar' }))
    const dialog = await fillApproval(user)
    await user.click(within(dialog).getByRole('button', { name: 'Aprobar' }))

    expect(await screen.findByText('El SQL cambió')).toBeInTheDocument()
    await waitFor(() =>
      expect(document.body.textContent).toContain('ALTER TABLE customers DROP COLUMN otra;'),
    )
    expect(detailReads).toBeGreaterThanOrEqual(2)
    expect(screen.queryByRole('dialog', { name: /Aprobar:/ })).not.toBeInTheDocument()
  })

  it('409 duplicado: cierra el detalle con un aviso y la pantalla sigue funcionando', async () => {
    const user = userEvent.setup()
    mockList([DESTRUCTIVE_ITEM])
    server.use(
      http.get(`${API}/pending-approvals/destructive-migrations/7`, () =>
        HttpResponse.json({ data: destructiveDetail() }),
      ),
      http.post(`${API}/database-models/4/migrations/0007/destructive-approvals`, () =>
        HttpResponse.json(
          {
            detail: {
              msg: 'Ya aprobada.',
              type: 'AppHttpException',
              public_context: { code: PENDING_DUPLICATE_CODE },
            },
          },
          { status: 409 },
        ),
      ),
    )
    renderOpen(DESTRUCTIVE_ITEM.key)
    await user.click(await screen.findByRole('button', { name: 'Aprobar' }))
    const dialog = await fillApproval(user)
    await user.click(within(dialog).getByRole('button', { name: 'Aprobar' }))

    expect(await screen.findByText('Lista actualizada')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Pendientes' })).toBeInTheDocument()
  })

  it('un 403 sin código también es «sin acceso»: no ofrece «Reintentar»', async () => {
    mockList([])
    server.use(
      http.get(`${API}/pending-approvals/count`, () =>
        HttpResponse.json({ detail: 'forbidden' }, { status: 403 }),
      ),
      http.get(`${API}/pending-approvals`, () =>
        HttpResponse.json({ detail: 'forbidden' }, { status: 403 }),
      ),
    )
    renderWithProviders(<PendingApprovalsPage />, { route: '/pending-approvals' })
    expect(await screen.findByText('No tenés pendientes para ver')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Reintentar/ })).not.toBeInTheDocument()
  })

  it('aprobar una versión «down» envía direction down con la huella de ese SQL', async () => {
    const user = userEvent.setup()
    mockList([DESTRUCTIVE_ITEM])
    let sentBody: Record<string, unknown> | null = null
    server.use(
      http.get(`${API}/pending-approvals/destructive-migrations/7`, () =>
        HttpResponse.json({ data: destructiveDetail({ direction: 'down', sql_hash: 'h-down' }) }),
      ),
      http.post(
        `${API}/database-models/4/migrations/0007/destructive-approvals`,
        async ({ request }) => {
          sentBody = (await request.json()) as Record<string, unknown>
          return HttpResponse.json({ data: APPROVAL_RESPONSE })
        },
      ),
    )
    renderOpen(DESTRUCTIVE_ITEM.key)
    await user.click(await screen.findByRole('button', { name: 'Aprobar' }))
    const dialog = await fillApproval(user)
    await user.click(within(dialog).getByRole('button', { name: 'Aprobar' }))
    await waitFor(() => expect(sentBody).not.toBeNull())
    expect(sentBody).toMatchObject({ direction: 'down', expected_sql_hash: 'h-down' })
  })

  it('acceso a datos: ofrece «Rechazar» cuando el backend manda actions.reject', async () => {
    mockList([DATA_ACCESS_ITEM])
    renderOpen(DATA_ACCESS_ITEM.key)
    const dialog = await screen.findByRole('dialog', { name: /Lectura de datos en crm_prod/ })
    expect(within(dialog).getByRole('button', { name: 'Aprobar' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Rechazar' })).toBeInTheDocument()
    // Ya no se manda a otra pantalla.
    expect(
      within(dialog).queryByText(/sección de acceso a datos de la base/),
    ).not.toBeInTheDocument()
  })

  it('acceso a datos sin actions.reject: no hay «Rechazar»', async () => {
    const withoutReject = {
      ...DATA_ACCESS_ITEM,
      actions: { approve: DATA_ACCESS_ITEM.actions.approve, reject: null },
    }
    mockList([withoutReject])
    renderOpen(withoutReject.key)
    const dialog = await screen.findByRole('dialog', { name: /Lectura de datos en crm_prod/ })
    expect(within(dialog).queryByRole('button', { name: 'Rechazar' })).not.toBeInTheDocument()
  })

  it('acceso a datos: rechazar pide confirmación, llama al POST nuevo y avisa el éxito', async () => {
    const user = userEvent.setup()
    mockList([DATA_ACCESS_ITEM])
    let rejectCalls = 0
    server.use(
      http.post(`${API}/managed-databases/21/data-access/reject`, () => {
        rejectCalls += 1
        return HttpResponse.json({ data: REJECTED_DATA_CREDENTIAL })
      }),
    )
    renderOpen(DATA_ACCESS_ITEM.key)
    await user.click(await screen.findByRole('button', { name: 'Rechazar' }))
    const dialog = await screen.findByRole('dialog', { name: /Rechazar:/ })
    // Aún no se envió nada: falta la confirmación final.
    expect(rejectCalls).toBe(0)
    await user.click(within(dialog).getByRole('button', { name: 'Rechazar' }))
    expect(await screen.findByText('Pendiente rechazado')).toBeInTheDocument()
    expect(rejectCalls).toBe(1)
  })

  it('acceso a datos: 409 already_resolved avisa «ya fue resuelta» y no muestra éxito', async () => {
    const user = userEvent.setup()
    mockList([DATA_ACCESS_ITEM])
    server.use(
      http.post(`${API}/managed-databases/21/data-access/reject`, () =>
        HttpResponse.json(
          {
            detail: {
              msg: 'El pedido ya no estaba pendiente.',
              type: 'AppHttpException',
              public_context: { code: DATA_ACCESS_ALREADY_RESOLVED_CODE },
            },
          },
          { status: 409 },
        ),
      ),
    )
    renderOpen(DATA_ACCESS_ITEM.key)
    await user.click(await screen.findByRole('button', { name: 'Rechazar' }))
    const dialog = await screen.findByRole('dialog', { name: /Rechazar:/ })
    await user.click(within(dialog).getByRole('button', { name: 'Rechazar' }))
    expect(await screen.findByText(/ya fue resuelta por otra persona/)).toBeInTheDocument()
    expect(screen.queryByText('Pendiente rechazado')).not.toBeInTheDocument()
  })

  it('acceso a datos: el doble clic en «Rechazar» envía una sola petición', async () => {
    const user = userEvent.setup()
    mockList([DATA_ACCESS_ITEM])
    let rejectCalls = 0
    server.use(
      http.post(`${API}/managed-databases/21/data-access/reject`, async () => {
        rejectCalls += 1
        await new Promise((resolve) => setTimeout(resolve, 50))
        return HttpResponse.json({ data: REJECTED_DATA_CREDENTIAL })
      }),
    )
    renderOpen(DATA_ACCESS_ITEM.key)
    await user.click(await screen.findByRole('button', { name: 'Rechazar' }))
    const dialog = await screen.findByRole('dialog', { name: /Rechazar:/ })
    await user.dblClick(within(dialog).getByRole('button', { name: 'Rechazar' }))
    await screen.findByText('Pendiente rechazado')
    expect(rejectCalls).toBe(1)
  })

  it('403 al aprobar: error visible, el diálogo sigue abierto y no hay mensaje de éxito', async () => {
    const user = userEvent.setup()
    mockList([DESTRUCTIVE_ITEM])
    server.use(
      http.get(`${API}/pending-approvals/destructive-migrations/7`, () =>
        HttpResponse.json({ data: destructiveDetail() }),
      ),
      http.post(`${API}/database-models/4/migrations/0007/destructive-approvals`, () =>
        HttpResponse.json({ detail: 'forbidden' }, { status: 403 }),
      ),
    )
    renderOpen(DESTRUCTIVE_ITEM.key)
    await user.click(await screen.findByRole('button', { name: 'Aprobar' }))
    const dialog = await fillApproval(user)
    await user.click(within(dialog).getByRole('button', { name: 'Aprobar' }))

    expect(await screen.findByText('No se pudo aprobar')).toBeInTheDocument()
    expect(screen.queryByText('Pendiente aprobado')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: /Aprobar:/ })).toBeInTheDocument()
  })
})
