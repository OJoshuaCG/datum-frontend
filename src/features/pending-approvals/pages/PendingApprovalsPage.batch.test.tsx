import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/utils'
import { meFixture } from '@/test/fixtures/authz-catalog'
import { PENDING_BATCH_MAX_ITEMS } from '@/lib/contracts'
import { PendingApprovalsPage } from './PendingApprovalsPage'

const API = 'http://localhost/api/v1'
const HASH = 'a'.repeat(64)
const SELECT_SQL = 'SELECT id, email FROM customers WHERE active = 1'

function reviewItem(id: number, type: 'baseline_review' | 'capture_review', canDecide = true) {
  return {
    key: `${type}:${id}`,
    type,
    title: `Versión ${id} de crm-core`,
    summary: `Sin revisar ${id}`,
    requested_by: { id: 3, username: 'ana' },
    created_at: '2026-12-01T10:00:00',
    expires_at: null,
    can_decide: canDecide,
    blocked_reason: canDecide ? null : 'access.self_approval_forbidden',
    reinforced_confirmation: type === 'capture_review',
    detail_path: `/api/v1/pending-approvals/unreviewed-versions/${id}`,
    actions: { approve: null, reject: null },
    detail: { migration_id: id, model_id: 4, model_name: 'crm-core', version: `V${id}` },
  }
}

function unreviewedDetail(id: number, type: 'baseline_review' | 'capture_review') {
  const isCapture = type === 'capture_review'
  return {
    migration_id: id,
    model_id: 4,
    model_name: 'crm-core',
    version: `V${id}`,
    name: `cambio ${id}`,
    type,
    captures_selects: isCapture,
    is_baseline: !isCapture,
    checksum: HASH,
    sql: isCapture ? SELECT_SQL : 'CREATE TABLE t (id INT);',
    sql_mysql: null,
    sql_postgresql: null,
    down_sql: null,
    statements: {
      up: [
        {
          index: 0,
          text: isCapture ? SELECT_SQL : 'CREATE TABLE t (id INT);',
          is_select: isCapture,
        },
      ],
    },
    select_count: isCapture ? 1 : 0,
    blocks: ['apply', 'release_channel'],
    author: { id: 3, username: 'ana' },
    last_sql_editor: { id: 3, username: 'ana' },
    can_decide: true,
    blocked_reason: null,
    actions: {
      approve: {
        method: 'PATCH',
        path: `/api/v1/database-models/4/migrations/V${id}`,
        body_template: { reviewed: true, expected_checksum: HASH },
        requires_step_up: false,
      },
      reject: null,
    },
  }
}

function mockPending(items: ReturnType<typeof reviewItem>[], totalOverride?: number) {
  server.use(
    http.get(`${API}/auth/me`, () => HttpResponse.json({ data: meFixture({ role: 'owner' }) })),
    http.get(`${API}/pending-approvals/count`, () =>
      HttpResponse.json({
        data: {
          total: items.length,
          by_type: { baseline_review: items.length, capture_review: items.length },
          types_visible: ['baseline_review', 'capture_review'],
        },
      }),
    ),
    http.get(`${API}/pending-approvals`, () =>
      HttpResponse.json({
        data: items,
        pagination: {
          page: 1,
          size: 50,
          total: totalOverride ?? items.length,
          pages: 1,
          has_next: false,
          has_prev: false,
        },
      }),
    ),
  )
}

function renderTab(type: 'baseline_review' | 'capture_review') {
  return renderWithProviders(<PendingApprovalsPage />, { route: `/pending-approvals?tipo=${type}` })
}

/** DataTable pinta tabla y tarjetas: se acota a la tabla para no duplicar los controles. */
async function tableScope() {
  return within(await screen.findByRole('table'))
}

describe('PendingApprovalsPage — pestañas nuevas y lote', () => {
  it('las pestañas nuevas muestran su conteo', async () => {
    mockPending([reviewItem(1, 'baseline_review')])
    renderWithProviders(<PendingApprovalsPage />, { route: '/pending-approvals' })
    expect(
      await screen.findByRole('tab', { name: /Baseline sin revisar \(1\)/ }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('tab', { name: /Captura de SELECT sin revisar \(1\)/ }),
    ).toBeInTheDocument()
  })

  it('en «Todos» no hay casillas ni botones de selección', async () => {
    mockPending([reviewItem(1, 'baseline_review')])
    renderWithProviders(<PendingApprovalsPage />, { route: '/pending-approvals' })
    await screen.findByRole('table')
    expect(screen.queryByRole('button', { name: 'Seleccionar todo' })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('cada casilla lleva el nombre de su fila; el ítem bloqueado no se puede marcar y dice por qué', async () => {
    mockPending([reviewItem(1, 'baseline_review'), reviewItem(2, 'baseline_review', false)])
    renderTab('baseline_review')
    const table = await tableScope()
    expect(
      await table.findByRole('checkbox', { name: 'Seleccionar Versión 1 de crm-core' }),
    ).toBeEnabled()
    const blocked = table.getByRole('checkbox', { name: 'Seleccionar Versión 2 de crm-core' })
    expect(blocked).toBeDisabled()
    expect(blocked).toHaveAccessibleDescription(/otra persona/)
  })

  it('«Seleccionar todo» marca solo los aprobables y «Deseleccionar todo» vacía', async () => {
    const user = userEvent.setup()
    mockPending([
      reviewItem(1, 'baseline_review'),
      reviewItem(2, 'baseline_review'),
      reviewItem(3, 'baseline_review', false),
    ])
    renderTab('baseline_review')
    await user.click(await screen.findByRole('button', { name: 'Seleccionar todo' }))
    expect(await screen.findByText(/2 seleccionados/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Aprobar seleccionados (2)' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Deseleccionar todo' }))
    expect(screen.getByRole('button', { name: 'Aprobar seleccionados (0)' })).toBeDisabled()
  })

  it('con más de 50: marca 50, avisa «50 de 60» y deshabilita el resto de casillas', async () => {
    const user = userEvent.setup()
    const items = Array.from({ length: 51 }, (_, index) => reviewItem(index + 1, 'baseline_review'))
    mockPending(items, 60)
    renderTab('baseline_review')
    await user.click(await screen.findByRole('button', { name: 'Seleccionar todo' }))
    expect(
      await screen.findByText(
        `Se seleccionaron ${PENDING_BATCH_MAX_ITEMS} de 60. Los demás están bloqueados, en otra página o no caben en el lote.`,
      ),
    ).toBeInTheDocument()
    const table = await tableScope()
    const last = table.getByRole('checkbox', { name: 'Seleccionar Versión 51 de crm-core' })
    expect(last).toBeDisabled()
    expect(last).toHaveAccessibleDescription(/máximo de 50/)
    // Desmarcar una libera el cupo.
    await user.click(table.getByRole('checkbox', { name: 'Seleccionar Versión 1 de crm-core' }))
    expect(last).toBeEnabled()
  })

  it('cambiar de pestaña vacía la selección', async () => {
    const user = userEvent.setup()
    mockPending([reviewItem(1, 'baseline_review')])
    renderTab('baseline_review')
    await user.click(await screen.findByRole('button', { name: 'Seleccionar todo' }))
    expect(await screen.findByText(/1 seleccionado /)).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /Captura de SELECT sin revisar/ }))
    expect(await screen.findByText(/Marcá hasta 50 pendientes/)).toBeInTheDocument()
  })

  it('capture_review: la vista previa muestra el SELECT, exige revisar y repetir la cantidad, y envía huella y prueba', async () => {
    const user = userEvent.setup()
    mockPending([reviewItem(1, 'capture_review')])
    let previewBody: Record<string, unknown> | null = null
    let approveBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/pending-approvals/batch/preview`, async ({ request }) => {
        previewBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          data: {
            type: 'capture_review',
            proof_expires_at: '2026-12-14T12:00:00',
            ready_count: 1,
            already_done_count: 0,
            blocked_count: 0,
            items: [
              {
                migration_id: 1,
                status: 'ready',
                blocked_code: null,
                version: 'V1',
                model_id: 4,
                model_name: 'crm-core',
                expected_hash: HASH,
                review_proof: 'prueba-1',
                detail: unreviewedDetail(1, 'capture_review'),
              },
            ],
          },
        })
      }),
      http.post(`${API}/pending-approvals/batch/approve`, async ({ request }) => {
        approveBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          data: {
            batch_id: 'b1',
            type: 'capture_review',
            total: 1,
            approved_count: 1,
            already_done_count: 0,
            failed_count: 0,
            results: [
              { migration_id: 1, version: 'V1', model_id: 4, status: 'approved', error: null },
            ],
          },
        })
      }),
    )
    renderTab('capture_review')
    await user.click(await screen.findByRole('button', { name: 'Seleccionar todo' }))
    await user.click(screen.getByRole('button', { name: 'Aprobar seleccionados (1)' }))

    const dialog = await screen.findByRole('dialog', { name: /Aprobar en lote/ })
    expect(previewBody).toEqual({ type: 'capture_review', migration_ids: [1] })
    await user.click(await within(dialog).findByText(/Ver el SQL/))
    await waitFor(() => expect(dialog.textContent).toContain(SELECT_SQL))

    const confirm = within(dialog).getByRole('button', { name: 'Aprobar 1' })
    expect(confirm).toBeDisabled()
    await user.click(within(dialog).getByLabelText(/Revisé las 1 consultas de estas 1 versiones/))
    expect(confirm).toBeDisabled()
    await user.type(within(dialog).getByLabelText(/Escribí 1 para confirmar/), '1')
    expect(confirm).toBeEnabled()
    await user.click(confirm)

    await waitFor(() => expect(approveBody).not.toBeNull())
    expect(approveBody).toEqual({
      type: 'capture_review',
      items: [{ migration_id: 1, expected_hash: HASH, review_proof: 'prueba-1' }],
    })
    expect(await within(dialog).findByText('Lote aprobado')).toBeInTheDocument()
  })

  it('resultado parcial con prueba vencida: lista el error y ofrece repetir la vista previa', async () => {
    const user = userEvent.setup()
    mockPending([reviewItem(1, 'baseline_review'), reviewItem(2, 'baseline_review')])
    const previewItem = (id: number) => ({
      migration_id: id,
      status: 'ready',
      blocked_code: null,
      version: `V${id}`,
      model_id: 4,
      model_name: 'crm-core',
      expected_hash: HASH,
      review_proof: `prueba-${id}`,
      detail: unreviewedDetail(id, 'baseline_review'),
    })
    const previewBodies: unknown[] = []
    server.use(
      http.post(`${API}/pending-approvals/batch/preview`, async ({ request }) => {
        const body = (await request.json()) as { migration_ids: number[] }
        previewBodies.push(body.migration_ids)
        return HttpResponse.json({
          data: {
            type: 'baseline_review',
            proof_expires_at: '2026-12-14T12:00:00',
            ready_count: body.migration_ids.length,
            already_done_count: 0,
            blocked_count: 0,
            items: body.migration_ids.map(previewItem),
          },
        })
      }),
      http.post(`${API}/pending-approvals/batch/approve`, () =>
        HttpResponse.json({
          data: {
            batch_id: 'b2',
            type: 'baseline_review',
            total: 2,
            approved_count: 1,
            already_done_count: 0,
            failed_count: 1,
            results: [
              { migration_id: 1, version: 'V1', model_id: 4, status: 'approved', error: null },
              {
                migration_id: 2,
                version: 'V2',
                model_id: 4,
                status: 'failed',
                error: {
                  code: 'pending_batch.proof_expired',
                  message: 'vencida',
                  status_code: 410,
                },
              },
            ],
          },
        }),
      ),
    )
    renderTab('baseline_review')
    await user.click(await screen.findByRole('button', { name: 'Seleccionar todo' }))
    await user.click(screen.getByRole('button', { name: 'Aprobar seleccionados (2)' }))
    const dialog = await screen.findByRole('dialog', { name: /Aprobar en lote/ })
    await user.click(await within(dialog).findByLabelText(/Revisé el SQL de 2 pendientes/))
    await user.click(within(dialog).getByRole('button', { name: 'Aprobar 2' }))

    expect(await within(dialog).findByText('Lote aprobado en parte')).toBeInTheDocument()
    expect(within(dialog).getByText('La vista previa venció')).toBeInTheDocument()
    // El resultado solo trae model_id: el nombre del blueprint sale de la vista previa.
    expect(within(dialog).getAllByText(/crm-core · /).length).toBeGreaterThan(0)
    await user.click(
      within(dialog).getByRole('button', { name: 'Revisar de nuevo los que fallaron (1)' }),
    )
    // La nueva vista previa es solo de lo que falló.
    await waitFor(() => expect(previewBodies).toEqual([[1, 2], [2]]))
  })

  it('un ítem bloqueado en la vista previa no se aprueba y se explica', async () => {
    const user = userEvent.setup()
    mockPending([reviewItem(1, 'baseline_review')])
    server.use(
      http.post(`${API}/pending-approvals/batch/preview`, () =>
        HttpResponse.json({
          data: {
            type: 'baseline_review',
            proof_expires_at: '2026-12-14T12:00:00',
            ready_count: 0,
            already_done_count: 0,
            blocked_count: 1,
            items: [
              {
                migration_id: 1,
                status: 'blocked',
                blocked_code: 'access.self_approval_forbidden',
                version: 'V1',
                model_id: 4,
                model_name: 'crm-core',
              },
            ],
          },
        }),
      ),
    )
    renderTab('baseline_review')
    await user.click(await screen.findByRole('button', { name: 'Seleccionar todo' }))
    await user.click(screen.getByRole('button', { name: 'Aprobar seleccionados (1)' }))
    const dialog = await screen.findByRole('dialog', { name: /Aprobar en lote/ })
    expect(
      await within(dialog).findByText('Ninguno de los seleccionados se puede aprobar ahora.', {
        exact: false,
      }),
    ).toBeInTheDocument()
    expect(within(dialog).getByText(/otra persona/)).toBeInTheDocument()
  })

  it('detalle individual de un baseline: aprueba con PATCH reviewed + expected_checksum', async () => {
    const user = userEvent.setup()
    const item = reviewItem(5, 'baseline_review')
    mockPending([item])
    let patchBody: Record<string, unknown> | null = null
    server.use(
      http.get(`${API}/pending-approvals/unreviewed-versions/5`, () =>
        HttpResponse.json({ data: unreviewedDetail(5, 'baseline_review') }),
      ),
      http.patch(`${API}/database-models/4/migrations/V5`, async ({ request }) => {
        patchBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { version: 'V5', reviewed: true } })
      }),
    )
    renderWithProviders(<PendingApprovalsPage />, {
      route: `/pending-approvals?tipo=baseline_review&item=${encodeURIComponent(item.key)}`,
    })
    await user.click(await screen.findByRole('button', { name: 'Aprobar' }))
    const dialog = await screen.findByRole('dialog', { name: /Aprobar:/ })
    await user.click(within(dialog).getByRole('button', { name: 'Aprobar' }))
    await waitFor(() => expect(patchBody).not.toBeNull())
    expect(patchBody).toEqual({ reviewed: true, expected_checksum: HASH })
  })
})
