import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/utils'
import { RecoveryPanel } from './RecoveryPanel'
import { makeRecovery } from './recovery-fixtures'

const RECOVERY_URL = 'http://localhost/api/v1/managed-databases/7/migrations/recovery'
const VERIFY_URL = `${RECOVERY_URL}/verify`

const VERIFY_RESPONSE = {
  managed_database_id: 7,
  database_name: 'pedidos_prod',
  version: '0150',
  engine: 'mariadb',
  verified_at: '2026-11-28T02:40:00',
  truncated: false,
  all_present_same: false,
  summary: { total: 2, present_same: 1, present_different: 0, missing: 1, not_verifiable: 0 },
  statements: [
    {
      seq: 2,
      sql_preview: 'ALTER TABLE t ADD COLUMN a INT',
      verification: 'present_same',
      objects: ['t.a'],
      differences: [],
      compared: ['type', 'nullable'],
      not_compared: ['position'],
      checkpoint_applied: false,
    },
    {
      seq: 3,
      sql_preview: "ALTER TABLE t MODIFY COLUMN k enum('a','b')",
      verification: 'missing',
      objects: ['t.k'],
      differences: [],
      compared: [],
      not_compared: [],
      checkpoint_applied: null,
    },
  ],
}

function renderPanel(overrides: Partial<Parameters<typeof RecoveryPanel>[0]> = {}) {
  server.use(http.get(RECOVERY_URL, () => HttpResponse.json({ data: makeRecovery() })))
  renderWithProviders(
    <RecoveryPanel
      databaseId={7}
      canExecute
      isApplying={false}
      onReconcile={vi.fn()}
      onClearState={vi.fn()}
      onApply={vi.fn()}
      onApplyForce={vi.fn()}
      onSkipStatement={vi.fn()}
      onMarkApplied={vi.fn()}
      {...overrides}
    />,
  )
}

describe('Esquema real (comprobación bajo demanda)', () => {
  it('no abre conexión sola: solo al pulsar «Comprobar esquema real»', async () => {
    const verify = vi.fn(() => HttpResponse.json({ data: VERIFY_RESPONSE }))
    server.use(http.post(VERIFY_URL, verify))
    renderPanel()
    const button = await screen.findByRole('button', { name: 'Comprobar esquema real' })
    expect(verify).not.toHaveBeenCalled()

    await userEvent.click(button)
    const region = await screen.findByRole('region', { name: 'Esquema real' })
    expect(verify).toHaveBeenCalledTimes(1)
    expect(await within(region).findByText('Coincide')).toBeInTheDocument()
    expect(within(region).getByText('No existe')).toBeInTheDocument()
    expect(within(region).getByText(/1 coinciden · 0 difieren · 1 no existen/)).toBeInTheDocument()
  })

  it('manda la versión que falló y dice que «Coincide» es solo sobre lo comparado', async () => {
    let body: unknown
    server.use(
      http.post(VERIFY_URL, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ data: VERIFY_RESPONSE })
      }),
    )
    renderPanel()
    await userEvent.click(await screen.findByRole('button', { name: 'Comprobar esquema real' }))
    const region = await screen.findByRole('region', { name: 'Esquema real' })
    expect(body).toEqual({ version: '0150' })
    expect(await within(region).findByText(/«Coincide» es sobre lo comparado/)).toBeInTheDocument()
    expect(within(region).getByText(/No se compara: posición/)).toBeInTheDocument()
  })

  it('el resultado viaja al texto para la IA', async () => {
    server.use(http.post(VERIFY_URL, () => HttpResponse.json({ data: VERIFY_RESPONSE })))
    renderPanel()
    await userEvent.click(await screen.findByRole('button', { name: 'Comprobar esquema real' }))
    await screen.findByText('Coincide')
    await userEvent.click(screen.getByRole('tab', { name: 'Texto para una IA' }))
    const ai = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Texto para una IA' })
    expect(ai.value).toContain('## Esquema real (comprobado por la persona)')
  })

  it('avisa si el avance guardado va atrasado (sentencias ya presentes más allá del avance)', async () => {
    server.use(
      http.post(VERIFY_URL, () =>
        HttpResponse.json({ data: { ...VERIFY_RESPONSE, beyond_checkpoint: [3] } }),
      ),
    )
    renderPanel()
    await userEvent.click(await screen.findByRole('button', { name: 'Comprobar esquema real' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('El avance guardado va atrasado')
    expect(alert).toHaveTextContent('La sentencia 3 ya está en la base')
  })

  it('sin atraso no muestra esa alerta', async () => {
    server.use(http.post(VERIFY_URL, () => HttpResponse.json({ data: VERIFY_RESPONSE })))
    renderPanel()
    await userEvent.click(await screen.findByRole('button', { name: 'Comprobar esquema real' }))
    await screen.findByText('Coincide')
    expect(screen.queryByText(/va atrasado/)).not.toBeInTheDocument()
  })

  it('con un error del servidor lo muestra y no pinta resultados', async () => {
    server.use(
      http.post(VERIFY_URL, () =>
        HttpResponse.json(
          { detail: { msg: 'No se pudo conectar al servidor destino.' } },
          { status: 502 },
        ),
      ),
    )
    renderPanel()
    await userEvent.click(await screen.findByRole('button', { name: 'Comprobar esquema real' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText('Coincide')).not.toBeInTheDocument()
  })

  it('sin capacidad de ejecutar deshabilita el botón', async () => {
    renderPanel({ canExecute: false })
    expect(await screen.findByRole('button', { name: 'Comprobar esquema real' })).toBeDisabled()
  })
})

describe('Cerrar la deriva desde el panel', () => {
  const ACTIONS = [
    { key: 'reconcile', available: false, blocked_reason: 'no_manifest' },
    { key: 'skip_statement', available: true, blocked_reason: null },
    { key: 'mark_failed_version', available: true, blocked_reason: null },
    { key: 'apply_force', available: true, blocked_reason: null },
  ]

  function renderDrift(handlers: { onSkipStatement?: () => void; onMarkApplied?: () => void }) {
    const base = makeRecovery()
    server.use(
      http.get(RECOVERY_URL, () =>
        HttpResponse.json({
          data: makeRecovery({
            actions: ACTIONS,
            failure: { ...base.failure!, error_code: 'engine.duplicate_object' },
          }),
        }),
      ),
    )
    renderWithProviders(
      <RecoveryPanel
        databaseId={7}
        canExecute
        isApplying={false}
        onReconcile={vi.fn()}
        onClearState={vi.fn()}
        onApply={vi.fn()}
        onApplyForce={vi.fn()}
        onSkipStatement={handlers.onSkipStatement ?? vi.fn()}
        onMarkApplied={handlers.onMarkApplied ?? vi.fn()}
      />,
    )
  }

  // El avance de la fixture es 2 de 4: se saltaría la sentencia 3.
  const verifiedResponse = (over: Record<string, unknown> = {}) => ({
    ...VERIFY_RESPONSE,
    statements: [{ ...VERIFY_RESPONSE.statements[0], seq: 3 }],
    ...over,
  })

  it('antes de comprobar, «Dar por hecha la sentencia…» está bloqueada y lo explica', async () => {
    renderDrift({})
    const card = (await screen.findByText(/Dar por hecha la sentencia que falló/)).closest('li')!
    expect(within(card).getByRole('button', { name: 'Dar por hecha la sentencia…' })).toBeDisabled()
    expect(
      within(card).getByText(/Primero hay que pulsar «Comprobar esquema real»/),
    ).toBeInTheDocument()
  })

  it('tras comprobar que la sentencia coincide, se habilita y avisa con su número y versión', async () => {
    server.use(http.post(VERIFY_URL, () => HttpResponse.json({ data: verifiedResponse() })))
    const onSkipStatement = vi.fn()
    renderDrift({ onSkipStatement })
    await userEvent.click(await screen.findByRole('button', { name: 'Comprobar esquema real' }))
    await screen.findByText('Coincide')
    const button = screen.getByRole('button', { name: 'Dar por hecha la sentencia…' })
    expect(button).toBeEnabled()
    await userEvent.click(button)
    expect(onSkipStatement).toHaveBeenCalledWith(3, '0150')
  })

  it('si la sentencia no coincide, sigue bloqueada', async () => {
    server.use(
      http.post(VERIFY_URL, () =>
        HttpResponse.json({
          data: verifiedResponse({
            statements: [
              { ...VERIFY_RESPONSE.statements[0], seq: 3, verification: 'present_different' },
            ],
          }),
        }),
      ),
    )
    renderDrift({})
    await userEvent.click(await screen.findByRole('button', { name: 'Comprobar esquema real' }))
    await screen.findByText('Existe pero difiere')
    expect(screen.getByRole('button', { name: 'Dar por hecha la sentencia…' })).toBeDisabled()
  })

  it('«Marcar la versión que falló…» solo se habilita si TODAS coinciden', async () => {
    server.use(
      http.post(VERIFY_URL, () =>
        HttpResponse.json({ data: verifiedResponse({ all_present_same: true }) }),
      ),
    )
    const onMarkApplied = vi.fn()
    renderDrift({ onMarkApplied })
    const mark = await screen.findByRole('button', { name: 'Marcar la versión que falló…' })
    expect(mark).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Comprobar esquema real' }))
    await screen.findByText('Coincide')
    expect(screen.getByRole('button', { name: 'Marcar la versión que falló…' })).toBeEnabled()
    await userEvent.click(screen.getByRole('button', { name: 'Marcar la versión que falló…' }))
    expect(onMarkApplied).toHaveBeenCalledWith('0150')
  })
})
