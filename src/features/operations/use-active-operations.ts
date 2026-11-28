import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '@/lib/api/query-keys'
import { getActiveOperations } from './operations.api'

/** Con algo en curso el avance cambia rápido; sin nada, solo hace falta enterarse de que algo empezó. */
export const ACTIVE_POLL_MS = 5_000
export const IDLE_POLL_MS = 60_000

/**
 * Operaciones en segundo plano en curso, para la barra de actividad del layout.
 *
 * Polling ADAPTATIVO: 5 s mientras haya algo en curso y 60 s cuando no, y en pausa con la pestaña
 * oculta (`refetchIntervalInBackground: false`). Una sola consulta cubre los cinco tipos de job, en
 * vez de un polling por pantalla. Es una barra de contexto, no una pantalla de trabajo: si falla, no
 * reintenta ni molesta (`retry: false`), y el siguiente ciclo lo vuelve a intentar.
 */
export function useActiveOperations() {
  return useQuery({
    queryKey: queryKeys.operations.active(),
    queryFn: ({ signal }) => getActiveOperations(signal),
    refetchInterval: (query) =>
      (query.state.data?.operations.length ?? 0) > 0 ? ACTIVE_POLL_MS : IDLE_POLL_MS,
    refetchIntervalInBackground: false,
    staleTime: 0,
    retry: false,
  })
}
