import { useId } from 'react'
import { Checkbox } from '@/components/ui'
import { useCapabilities } from '@/features/auth'
import { CAPABILITIES } from '@/lib/contracts'

export const UNASSIGNED_DATABASES_LABEL = 'Ver bases de datos sin proyecto asignado'

interface UnassignedDatabasesFieldProps {
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
}

/**
 * Casilla del flag `can_read_unassigned_databases`, compartida por el alta y la edición.
 *
 * Encenderla exige `environments.write` o `access.admin`; apagarla no exige nada. Por eso, sin esa
 * capacidad la casilla solo se bloquea cuando está APAGADA: si ya está encendida se puede
 * desmarcar. Es una PISTA (decide el servidor, que responde 403 `access.forbidden`).
 */
export function UnassignedDatabasesField({
  checked,
  onChange,
  disabled = false,
}: UnassignedDatabasesFieldProps) {
  const reasonId = useId()
  const { can } = useCapabilities()
  const mayEnable = can(CAPABILITIES.environmentsWrite) || can(CAPABILITIES.accessAdmin)
  const blockedByCapability = !mayEnable && !checked

  return (
    <div className="flex flex-col gap-1.5">
      <Checkbox
        label={UNASSIGNED_DATABASES_LABEL}
        hint="Deja que el agente lea las bases que no tienen blueprint, y por tanto ningún proyecto, en cualquier proyecto. Siguen rigiendo el entorno que admite agentes, el opt-in de la base y los vetos. Las bases con blueprint no cambian."
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        disabled={disabled || blockedByCapability}
      />
      {blockedByCapability && (
        <p id={reasonId} className="text-xs text-muted-foreground">
          Activarlo requiere el permiso <code className="font-mono">environments.write</code> o{' '}
          <code className="font-mono">access.admin</code>, que tu rol no tiene.
        </p>
      )}
    </div>
  )
}
