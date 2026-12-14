import { useContext } from 'react'
import { UNSAFE_DataRouterContext } from 'react-router-dom'
import { ConfirmDialog } from '@/components/ui'
import { useUnsavedChangesGuard } from './use-unsaved-changes-guard'

export const UNSAVED_CHANGES_TITLE = 'Tienes cambios sin guardar'
export const UNSAVED_CHANGES_DESCRIPTION =
  'Si sales ahora, perderás lo que escribiste. ¿Quieres quedarte para guardarlo?'
export const STAY_LABEL = 'Quedarme'
export const LEAVE_LABEL = 'Salir sin guardar'

function GuardWithDataRouter({ hasUnsavedChanges }: { hasUnsavedChanges: boolean }) {
  const blocker = useUnsavedChangesGuard(hasUnsavedChanges)
  return (
    <ConfirmDialog
      open={blocker.state === 'blocked'}
      onClose={() => blocker.reset?.()}
      onConfirm={() => blocker.proceed?.()}
      title={UNSAVED_CHANGES_TITLE}
      description={UNSAVED_CHANGES_DESCRIPTION}
      confirmLabel={LEAVE_LABEL}
      cancelLabel={STAY_LABEL}
    />
  )
}

/**
 * Protege la navegación de la SPA y el cierre de la pestaña mientras `hasUnsavedChanges` sea
 * verdadero, y pinta el diálogo «Quedarme / Salir sin guardar». Se monta junto al formulario.
 *
 * Sin data router (un test con `MemoryRouter`) no hay a qué engancharse y no hace nada: la app
 * siempre corre bajo `createBrowserRouter`, así que ahí el bloqueo está siempre activo.
 */
export function UnsavedChangesGuard({ hasUnsavedChanges }: { hasUnsavedChanges: boolean }) {
  const dataRouter = useContext(UNSAFE_DataRouterContext)
  if (dataRouter === null) return null
  return <GuardWithDataRouter hasUnsavedChanges={hasUnsavedChanges} />
}
