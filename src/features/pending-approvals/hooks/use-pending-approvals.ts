import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '@/lib/api/query-keys'
import { toApiError } from '@/lib/api/errors'
import { useToast } from '@/lib/toast/use-toast'
import { notifyMutationError, useSession } from '@/features/auth'
import {
  type PendingBatchResult,
  DATA_ACCESS_ALREADY_RESOLVED_CODE,
  PENDING_DUPLICATE_CODE,
  PENDING_SQL_CHANGED_CODE,
  REVIEW_CHECKSUM_CHANGED_CODE,
} from '@/lib/contracts'
import {
  approvePendingBatch,
  decidePending,
  getDestructiveMigrationDetail,
  getUnreviewedVersionDetail,
  previewPendingBatch,
  getPendingApprovalCount,
  listPendingApprovals,
  type PendingDecision,
} from '../api/pending-approvals.api'

/**
 * Cada cuánto se vuelve a pedir el contador del menú. Constante y a propósito lenta: el contador
 * es una pista, no un canal en vivo, y cada pestaña abierta lo pide. Se detiene con la pestaña en
 * segundo plano (`refetchIntervalInBackground: false`) y se refresca al volver a ella.
 */
export const PENDING_COUNT_REFRESH_MS = 60_000

/**
 * Contador y tipos visibles para el menú. Solo se pide con sesión cargada. Un 403 (la persona no
 * ve ningún tipo) no se reintenta: el mismo pedido da el mismo 403, y el menú esconde la entrada.
 */
export function usePendingApprovalCount() {
  const { admin } = useSession()
  return useQuery({
    queryKey: queryKeys.pendingApprovals.count(),
    queryFn: ({ signal }) => getPendingApprovalCount(signal),
    enabled: admin !== null,
    retry: false,
    staleTime: PENDING_COUNT_REFRESH_MS / 2,
    refetchInterval: PENDING_COUNT_REFRESH_MS,
    refetchIntervalInBackground: false,
  })
}

export interface PendingListParams {
  type?: string
  page: number
  size: number
}

/** La lista, filtrada por tipo y paginada por el servidor. */
export function usePendingApprovals(params: PendingListParams, enabled = true) {
  return useQuery({
    queryKey: queryKeys.pendingApprovals.list({ ...params }),
    queryFn: ({ signal }) => listPendingApprovals(params, signal),
    placeholderData: keepPreviousData,
    enabled,
  })
}

/** El SQL, los motivos y la huella de una migración destructiva. Se pide al abrir el detalle. */
export function useDestructiveMigrationDetail(migrationId: number | null) {
  return useQuery({
    queryKey: queryKeys.pendingApprovals.destructiveDetail(migrationId ?? 0),
    queryFn: ({ signal }) => getDestructiveMigrationDetail(migrationId ?? 0, signal),
    enabled: migrationId !== null,
    // El detalle es lo que se firma: nunca se sirve uno viejo como si fuera de hoy.
    staleTime: 0,
    retry: false,
  })
}

/** El SQL, las sentencias y la huella de una versión sin revisar (baseline o captura). */
export function useUnreviewedVersionDetail(migrationId: number | null) {
  return useQuery({
    queryKey: queryKeys.pendingApprovals.unreviewedDetail(migrationId ?? 0),
    queryFn: ({ signal }) => getUnreviewedVersionDetail(migrationId ?? 0, signal),
    enabled: migrationId !== null,
    // Lo que se aprueba es el checksum de este detalle: nunca se sirve uno viejo.
    staleTime: 0,
    retry: false,
  })
}

/**
 * Vista previa del lote: trae el SQL de cada ítem y las pruebas para aprobar. Es una lectura, pero
 * emite pruebas de 15 min ligadas a la huella: por eso no se cachea ni se reintenta sola, y repetirla
 * (`refetch`) es la salida cuando la prueba venció.
 */
export function useBatchPreview(type: string, migrationIds: readonly number[], enabled = true) {
  return useQuery({
    queryKey: queryKeys.pendingApprovals.batchPreview(type, migrationIds),
    queryFn: ({ signal }) => previewPendingBatch(type, [...migrationIds], signal),
    // Apagada al llegar el resultado: invalidar la bandeja tras aprobar no debe pedir pruebas nuevas.
    enabled,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
}

/**
 * Aprobar el lote. El resultado es parcial (200 aunque algún ítem falle), así que la lista se
 * recarga siempre: lo aprobado sale de la pestaña y lo que falló sigue ahí.
 */
export function useApprovePendingBatch(onResult: (result: PendingBatchResult) => void) {
  const queryClient = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: approvePendingBatch,
    retry: false,
    onSuccess: (result) => {
      // La vista previa del lote queda fuera: refrescarla emitiría pruebas nuevas por nada y, con
      // lo aprobado ya como «ya hecho», pisaría lo que el diálogo está mostrando.
      void queryClient.invalidateQueries({
        queryKey: queryKeys.pendingApprovals.all,
        predicate: (query) => query.queryKey[1] !== 'batch-preview',
      })
      void queryClient.invalidateQueries({ queryKey: queryKeys.databaseModels.all })
      onResult(result)
    },
    onError: (error) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.pendingApprovals.all,
        predicate: (query) => query.queryKey[1] !== 'batch-preview',
      })
      notifyMutationError(toast, error, 'No se pudo aprobar el lote', toApiError(error).message)
    },
  })
}

/** Resultado de decidir, para que la pantalla elija el aviso sin mirar el error crudo. */
export type DecisionOutcome = 'done' | 'sql_changed' | 'already_resolved' | 'failed'

interface DecideCallbacks {
  onOutcome: (outcome: DecisionOutcome) => void
}

/**
 * Aprobar o rechazar. Un botón que se deshabilita con `isPending` evita el doble clic en pantalla;
 * el backend además es idempotente: la segunda aprobación responde 409 y acá no rompe nada.
 *
 * - `sql_changed`: el SQL cambió; se invalida el detalle para que se vuelva a leer.
 * - 409 `duplicate` / `data_access.already_resolved` / 404: otra persona ya decidió; se refresca la lista y el contador.
 * - Cualquier otro error va al toast compartido (`notifyMutationError`).
 */
export function useDecidePending({ onOutcome }: DecideCallbacks) {
  const queryClient = useQueryClient()
  const toast = useToast()

  const refreshEverythingAffected = (decision: PendingDecision) => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.pendingApprovals.all })
    switch (decision.type) {
      case 'access_elevation':
        void queryClient.invalidateQueries({ queryKey: queryKeys.accessRequests.all })
        void queryClient.invalidateQueries({ queryKey: queryKeys.gatewayUsers.all })
        void queryClient.invalidateQueries({ queryKey: queryKeys.authz.sodReport() })
        void queryClient.invalidateQueries({ queryKey: queryKeys.auth.me() })
        break
      case 'capability_grant':
        void queryClient.invalidateQueries({ queryKey: queryKeys.capabilityGrants.all })
        void queryClient.invalidateQueries({ queryKey: queryKeys.authz.sodReport() })
        void queryClient.invalidateQueries({ queryKey: queryKeys.auth.me() })
        break
      case 'data_access':
        void queryClient.invalidateQueries({
          queryKey: queryKeys.managedDatabases.dataCredential(decision.managedDatabaseId),
        })
        break
      case 'baseline_review':
      case 'capture_review':
        void queryClient.invalidateQueries({
          queryKey: queryKeys.databaseModels.migrations(decision.modelId),
        })
        break
      case 'destructive_migration':
        void queryClient.invalidateQueries({
          queryKey: queryKeys.destructiveApprovals.byModel(decision.modelId),
        })
        void queryClient.invalidateQueries({
          queryKey: queryKeys.databaseModels.migrations(decision.modelId),
        })
        break
    }
  }

  return useMutation<void, unknown, PendingDecision>({
    mutationFn: decidePending,
    retry: false,
    onSuccess: (_result, decision) => {
      refreshEverythingAffected(decision)
      toast.success(decision.kind === 'approve' ? 'Pendiente aprobado' : 'Pendiente rechazado')
      onOutcome('done')
    },
    onError: (error, decision) => {
      const apiError = toApiError(error)
      if (
        apiError.code === PENDING_SQL_CHANGED_CODE ||
        apiError.code === REVIEW_CHECKSUM_CHANGED_CODE
      ) {
        if (decision.type === 'destructive_migration') {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.pendingApprovals.destructiveDetail(decision.migrationId),
          })
        }
        if (decision.type === 'baseline_review' || decision.type === 'capture_review') {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.pendingApprovals.unreviewedDetail(decision.migrationId),
          })
        }
        void queryClient.invalidateQueries({ queryKey: queryKeys.pendingApprovals.all })
        onOutcome('sql_changed')
        return
      }
      if (
        apiError.code === PENDING_DUPLICATE_CODE ||
        apiError.code === DATA_ACCESS_ALREADY_RESOLVED_CODE ||
        apiError.status === 404
      ) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.pendingApprovals.all })
        if (decision.type === 'data_access') {
          // El estado real de la base ya cambió (alguien aprobó o canceló): que su sección lo relea.
          void queryClient.invalidateQueries({
            queryKey: queryKeys.managedDatabases.dataCredential(decision.managedDatabaseId),
          })
        }
        onOutcome('already_resolved')
        return
      }
      // Otro error (p. ej. un 409 de estado): la lista y el contador pueden estar viejos.
      void queryClient.invalidateQueries({ queryKey: queryKeys.pendingApprovals.all })
      notifyMutationError(
        toast,
        error,
        decision.kind === 'approve' ? 'No se pudo aprobar' : 'No se pudo rechazar',
        apiError.message,
      )
      onOutcome('failed')
    },
  })
}
