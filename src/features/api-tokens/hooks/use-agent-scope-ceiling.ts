import { useState } from 'react'
import { useCapabilityCatalog } from '@/features/auth'

/**
 * De dónde está la lista de permisos para ofrecer, mientras no hay techo que mostrar:
 *
 * - `loading`: el catálogo se está pidiendo (o espera a `/auth/me` para saber su versión).
 * - `error`: el pedido falló. Se muestra con «Reintentar»: sin esto, la lista desaparecía sin
 *   aviso y el formulario parecía no tenerla, que es justo lo que se reportó.
 * - `unavailable`: el backend no publica catálogo (`/auth/me` sin `catalog_version`).
 * - `ready`: hay techo para ofrecer, o el catálogo llegó sin ningún scope de agente.
 */
export type AgentScopeCatalogStatus = 'loading' | 'error' | 'unavailable' | 'ready'

/** Techo de agente que ofrece el selector y de dónde salió. */
export interface AgentScopeCeiling {
  /** `null` cuando no hay catálogo ni techo informado: queda solo el campo libre. */
  offered: string[] | null
  /** `true` si lo informó un 422 `scope_not_allowed` en vez del catálogo en caché. */
  discovered: boolean
  /** Registra el techo que devolvió el servidor ante un 422 `scope_not_allowed`. */
  discover: (allowed: string[]) => void
  catalogStatus: AgentScopeCatalogStatus
  /** El error del catálogo cuando `catalogStatus` es `error`; `null` en cualquier otro caso. */
  catalogError: unknown
  /** Vuelve a pedir el catálogo. Solo tiene sentido con `catalogStatus === 'error'`. */
  retryCatalog: () => void
}

/**
 * Techo de agente (`agent_allowed`, `GET /authz/catalog`). Se ofrece desde el principio, así nadie
 * tiene que adivinar un scope ni provocar el 422 para conocerlos. El campo libre se conserva: con
 * un backend que no publica el catálogo es la única forma de pedir uno.
 *
 * El techo que informó un 422 manda sobre el del catálogo porque es la respuesta del servidor a
 * ESTE pedido: si el catálogo en caché quedó viejo, este no.
 */
export function useAgentScopeCeiling(): AgentScopeCeiling {
  const [discoveredCeiling, setDiscoveredCeiling] = useState<string[] | null>(null)
  const catalog = useCapabilityCatalog()
  const catalogCeiling = (catalog.data ?? [])
    .filter((capability) => capability.agent_allowed)
    .map((capability) => capability.id)
  return {
    offered: discoveredCeiling ?? (catalogCeiling.length > 0 ? catalogCeiling : null),
    discovered: discoveredCeiling !== null,
    discover: setDiscoveredCeiling,
    catalogStatus: catalogStatusOf(catalog),
    catalogError: catalog.isError ? catalog.error : null,
    retryCatalog: () => void catalog.refetch(),
  }
}

interface CatalogQueryState {
  isSuccess: boolean
  isError: boolean
  /** `idle` con la query pendiente = deshabilitada: `/auth/me` no trajo `catalog_version`. */
  fetchStatus: 'fetching' | 'paused' | 'idle'
}

function catalogStatusOf(catalog: CatalogQueryState): AgentScopeCatalogStatus {
  if (catalog.isSuccess) return 'ready'
  if (catalog.isError) return 'error'
  return catalog.fetchStatus === 'idle' ? 'unavailable' : 'loading'
}
