import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/utils'
import { RecoveryPanel } from './RecoveryPanel'
import { makeRecovery } from './recovery-fixtures'

const URL = 'http://localhost/api/v1/managed-databases/7/migrations/recovery'

function mockRecovery(data: unknown) {
  server.use(http.get(URL, () => HttpResponse.json({ data })))
}

function renderPanel(route = '/', overrides: Partial<Parameters<typeof RecoveryPanel>[0]> = {}) {
  const handlers = {
    onReconcile: vi.fn(),
    onClearState: vi.fn(),
    onApply: vi.fn(),
    onApplyForce: vi.fn(),
    onSkipStatement: vi.fn(),
    onMarkApplied: vi.fn(),
  }
  renderWithProviders(
    <RecoveryPanel databaseId={7} canExecute isApplying={false} {...handlers} {...overrides} />,
    { route },
  )
  return handlers
}

describe('RecoveryPanel', () => {
  it('pinta todos los bloques del diagnóstico', async () => {
    mockRecovery(makeRecovery())
    renderPanel()

    // El título vive en el cascarón y aparece antes que los datos: se espera por un bloque.
    const summary = await screen.findByRole('textbox', { name: 'Qué pasó y dónde falló' })
    expect(screen.getByRole('heading', { name: 'Recuperar' })).toBeInTheDocument()
    expect((summary as HTMLTextAreaElement).value).toContain('Versión: 0150 «índice de pedidos»')
    expect(summary).toHaveAttribute('readonly')

    const statements = screen.getByRole('region', { name: 'Sentencia por sentencia' })
    expect(within(statements).getAllByRole('listitem')).toHaveLength(4)
    expect(within(statements).getByText('Falló aquí')).toBeInTheDocument()
    expect(within(statements).getByText('destructiva')).toBeInTheDocument()
    // No se afirma nada del esquema real.
    expect(screen.queryByText('Esquema')).not.toBeInTheDocument()

    expect(screen.getByRole('heading', { name: 'Intentos y acciones' })).toBeInTheDocument()
    // El resumen de las otras bases está siempre visible (no colapsado).
    expect(screen.getByText(/3 bases · 1 al día/)).toBeVisible()
    const ai = screen.getByRole('textbox', { name: 'Texto para una IA' })
    expect((ai as HTMLTextAreaElement).value).toContain('SOLO LECTURA')
  })

  it('genera las etapas desde las acciones y dispara el flujo existente', async () => {
    mockRecovery(makeRecovery())
    const user = userEvent.setup()
    const handlers = renderPanel()

    const stages = await screen.findByRole('region', { name: 'Qué hacer, en este orden' })
    await user.click(within(stages).getByRole('button', { name: 'Deshacer lo aplicado…' }))
    expect(handlers.onReconcile).toHaveBeenCalledWith('0150')

    // Bloqueadas: la razón en lenguaje claro va visible y enlazada, no solo en un tooltip.
    const markFailed = within(stages).getByRole('button', {
      name: 'Marcar la versión que falló…',
    })
    expect(markFailed).toBeDisabled()
    expect(markFailed).toHaveAccessibleDescription(/exige comprobar el esquema real/)
    const apply = within(stages).getByRole('button', { name: /Aplicar de nuevo/ })
    expect(apply).toBeDisabled()
    expect(apply).toHaveAccessibleDescription(/sigue en cuarentena/)
  })

  it('deshabilita las etapas que ejecutan si la pantalla no lo permite', async () => {
    mockRecovery(makeRecovery())
    renderPanel('/', { canExecute: false, blockedNote: 'Base archivada: es de solo lectura.' })

    const button = await screen.findByRole('button', { name: 'Deshacer lo aplicado…' })
    expect(button).toBeDisabled()
    expect(screen.getByText('Base archivada: es de solo lectura.')).toBeInTheDocument()
  })

  it('con ?fix= y ?job= ofrece volver a la ejecución y avisa si la versión cambió', async () => {
    mockRecovery(makeRecovery())
    renderPanel('/?fix=0148&job=12')

    const back = await screen.findByRole('link', { name: /Volver a la ejecución #12/ })
    expect(back).toHaveAttribute('href', '/database-models/11/migrations?tab=ejecuciones&job=12')
    expect(screen.getByText('El estado cambió desde el enlace')).toBeInTheDocument()
  })

  it('sin manifiesto muestra el vacío del detalle por sentencia', async () => {
    mockRecovery(makeRecovery({ statements: [] }))
    renderPanel()
    const statements = await screen.findByRole('region', { name: 'Sentencia por sentencia' })
    expect(within(statements).getByText(/No hay detalle por sentencia/)).toBeInTheDocument()
  })

  it('con otra causa de cuarentena muestra un aviso y no el panel', async () => {
    mockRecovery(makeRecovery({ state: 'quarantined_other', failure: null, progress: null }))
    renderPanel()
    expect(await screen.findByText('La cuarentena no viene de una migración')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Recuperar' })).not.toBeInTheDocument()
  })

  it('con la base ya sana avisa que salió de cuarentena', async () => {
    mockRecovery(makeRecovery({ state: 'healthy', failure: null, progress: null }))
    renderPanel()
    expect(await screen.findByText('La base ya no está en cuarentena')).toBeInTheDocument()
  })

  it('si la base no tiene blueprint explica el 409 sin ofrecer reintentar', async () => {
    server.use(
      http.get(URL, () =>
        HttpResponse.json(
          {
            detail: {
              msg: 'sin blueprint',
              type: 'AppHttpException',
              public_context: { code: 'migration.recovery_no_blueprint' },
            },
          },
          { status: 409 },
        ),
      ),
    )
    renderPanel()
    expect(await screen.findByText(/no tiene un blueprint asignado/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Reintentar/i })).not.toBeInTheDocument()
  })
})
