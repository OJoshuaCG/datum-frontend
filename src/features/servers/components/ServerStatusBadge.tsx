import { Badge, type BadgeTone } from '@/components/ui'
import type { ServerStatus } from '@/lib/contracts'

const MAP: Record<ServerStatus, { tone: BadgeTone; label: string }> = {
  active: { tone: 'success', label: 'Activo' },
  inactive: { tone: 'neutral', label: 'Inactivo' },
  unreachable: { tone: 'error', label: 'Inalcanzable' },
}

interface ServerStatusBadgeProps {
  status: ServerStatus
  /**
   * Antepone un punto de estado. Solo en la ficha del servidor: en la tabla, un punto por fila
   * (y latiendo) sería ruido. El texto sigue siendo lo que comunica; el punto es refuerzo.
   */
  showIndicator?: boolean
}

export function ServerStatusBadge({ status, showIndicator = false }: ServerStatusBadgeProps) {
  const { tone, label } = MAP[status]
  return (
    <Badge tone={tone}>
      {showIndicator && <StatusDot isLive={status === 'active'} />}
      {label}
    </Badge>
  )
}

/**
 * Punto del color del texto del badge (`bg-current`). Late solo cuando el servidor está activo: es
 * la única animación de la ficha y subraya que está en servicio; se apaga con `prefers-reduced-motion`.
 */
function StatusDot({ isLive }: { isLive: boolean }) {
  return (
    <span className="relative inline-flex h-1.5 w-1.5" aria-hidden>
      {isLive && (
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-60 motion-reduce:animate-none" />
      )}
      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
    </span>
  )
}
