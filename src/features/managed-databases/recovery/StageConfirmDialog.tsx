import { useState } from 'react'
import { Checkbox, ConfirmDialog } from '@/components/ui'

interface StageConfirmDialogProps {
  onClose: () => void
  onConfirm: () => void
  title: string
  description: string
  confirmLabel: string
  databaseName: string
  /** `true` si el entorno protege las destructivas: se teclea el nombre de la base. */
  typedNameRequired: boolean
  ackLabel: string
  isLoading?: boolean
}

/**
 * Confirmación proporcional de una etapa de la recuperación que no tiene diálogo propio.
 *
 * Entorno protegido: teclear el nombre de la base (`ConfirmDialog` con `confirmWord`, lo mismo que
 * hace el resto del repo para operaciones sobre el motor). Los demás: una casilla. Se monta solo
 * mientras está abierto, así que el nombre tecleado y la casilla nacen limpios cada vez.
 */
export function StageConfirmDialog({
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  databaseName,
  typedNameRequired,
  ackLabel,
  isLoading,
}: StageConfirmDialogProps) {
  const [acknowledged, setAcknowledged] = useState(false)
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={onConfirm}
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      tone={typedNameRequired ? 'danger' : 'primary'}
      confirmWord={typedNameRequired ? databaseName : undefined}
      confirmDisabled={!typedNameRequired && !acknowledged}
      isLoading={isLoading}
    >
      {!typedNameRequired && (
        <Checkbox
          label={ackLabel}
          checked={acknowledged}
          onChange={(event) => setAcknowledged(event.target.checked)}
        />
      )}
    </ConfirmDialog>
  )
}
