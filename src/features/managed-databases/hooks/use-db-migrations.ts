import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '@/lib/api/query-keys'
import { toApiError } from '@/lib/api/errors'
import { useToast } from '@/lib/toast/use-toast'
import { operationMeta } from '@/features/operations/operation-meta'
import type { QueryParams } from '@/lib/api/client'
import {
  isDryRunResult,
  type MigrationStatusOut,
  type ReconcilePartialResult,
} from '@/lib/contracts'
import {
  applyMigrations,
  getMigrationRecovery,
  verifyMigrationRecovery,
  getRecoveryDatabases,
  skipRecoveryStatement,
  markRecoveryApplied,
  getMigrationStatus,
  listMigrationHistory,
  reconcilePartial,
  rollbackMigration,
  stampMigration,
  type ApplyOptions,
  type ReconcilePartialOptions,
  type RollbackOptions,
  type StampOptions,
} from '../api/db-migrations.api'
import { getSelectResults, purgeSelectResults } from '../api/select-results.api'
import { handleUncertainRun } from '../uncertain-run'
import { notifyMutationError } from '@/features/auth'
import { destructiveApprovalMessage } from '@/features/destructive-approvals/messages'

export function useMigrationStatus(dbId: number, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.managedDatabases.migrationStatus(dbId),
    queryFn: ({ signal }) => getMigrationStatus(dbId, signal),
    enabled,
  })
}

/**
 * Diagnóstico del panel «Recuperar»: UN solo query para todos sus bloques.
 *
 * - Sin refetch al reenfocar ni polling propio: cada acción de la recuperación (deshacer, stamp,
 *   apply) invalida el prefijo `managed-databases` y este query se relee solo, que es lo que
 *   recalcula las etapas. Un polling aparte repetiría trabajo que el backend ya hace en cada
 *   invalidación.
 * - `staleTime: 0`: volver de editar la versión en el blueprint monta el panel de nuevo y tiene
 *   que releer, no servir el diagnóstico de hace diez minutos como si siguiera siendo cierto.
 * - Sin `retry`: un 409 (`migration.recovery_no_blueprint`) o un 403 no cambian por reintentar.
 */
export function useMigrationRecovery(dbId: number, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.managedDatabases.migrationRecovery(dbId),
    queryFn: ({ signal }) => getMigrationRecovery(dbId, signal),
    enabled,
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  })
}

export function useMigrationHistory(dbId: number, params: QueryParams, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.managedDatabases.migrationHistory(dbId, params),
    queryFn: ({ signal }) => listMigrationHistory(dbId, params, signal),
    enabled,
    placeholderData: keepPreviousData,
  })
}

/**
 * Invalida todo lo que cuelga de `managed-databases` tras una operación que toca el motor:
 * estado/historial de migración (`['managed-databases', id, 'migrations', …]`), detalle y
 * listas. Un único prefijo los cubre a todos (mismo patrón que los demás mutadores).
 */
function invalidateAfterRun(queryClient: ReturnType<typeof useQueryClient>): void {
  void queryClient.invalidateQueries({ queryKey: queryKeys.managedDatabases.all })
}

export function useApplyMigrations(dbId: number) {
  const queryClient = useQueryClient()
  const toast = useToast()
  return useMutation({
    meta: operationMeta('Aplicando migraciones', dbId, {
      ignoreWhen: (variables) => (variables as { dryRun?: boolean }).dryRun === true,
    }),
    mutationFn: (options: ApplyOptions) => applyMigrations(dbId, options),
    onSuccess: (result) => {
      // Dry-run es una previsualización: no muta nada ni notifica.
      if (isDryRunResult(result)) return
      invalidateAfterRun(queryClient)
      if (result.failed || result.quarantined) {
        if (result.reconciliation?.fully_reconciled) {
          // Caso feliz de la reconciliación automática: el fallo se deshizo solo (§9).
          toast.push({
            variant: 'warning',
            title: 'La migración falló y se deshizo automáticamente',
            description:
              'La base volvió a la versión anterior sin intervención necesaria. Corregí la migración y reintentá.',
          })
          return
        }
        toast.error(
          'Migraciones aplicadas con errores',
          result.quarantined
            ? 'La BD quedó en cuarentena; revisala y reintentá con «forzar».'
            : undefined,
        )
      } else if (result.no_op || result.applied_count === 0) {
        toast.push({
          variant: 'info',
          title: 'La BD ya estaba al día',
          description: `Versión actual: ${result.to_version ?? '—'}`,
        })
      } else {
        const capture =
          result.select_results_available && result.captured_select_count > 0
            ? ` · ${result.captured_select_count} fila(s) capturada(s)`
            : ''
        toast.success(
          'Base de datos actualizada',
          `${result.applied_count} migración(es): ${result.from_version ?? '—'} → ${result.to_version ?? '—'}${capture}`,
        )
      }
    },
    onError: (error, options) => {
      // Un dry-run no escribe nada: si no llegó, no llegó, y se dice tal cual.
      if (
        !options.dryRun &&
        handleUncertainRun(error, toast, 'Sin respuesta del apply', () =>
          invalidateAfterRun(queryClient),
        )
      ) {
        return
      }
      const apiError = toApiError(error)
      notifyMutationError(
        toast,
        error,
        'No se pudieron aplicar las migraciones',
        destructiveApprovalMessage(apiError.code, apiError.selfApprovalRule) ?? undefined,
      )
    },
  })
}

export function useRollbackMigration(dbId: number) {
  const queryClient = useQueryClient()
  const toast = useToast()
  return useMutation({
    meta: operationMeta('Revirtiendo migraciones', dbId),
    mutationFn: (options: RollbackOptions) => rollbackMigration(dbId, options),
    onSuccess: (result) => {
      // Un dry-run planifica y no revierte nada: ni se invalida ni se anuncia un rollback.
      if (result.dry_run) return
      invalidateAfterRun(queryClient)
      if (result.failed || result.quarantined) {
        toast.error(
          'Rollback con errores',
          result.quarantined ? 'La BD quedó en cuarentena; revisala.' : undefined,
        )
      } else if (result.no_op || result.reverted_count === 0) {
        toast.push({
          variant: 'info',
          title: 'Nada que revertir',
          description: `Versión actual: ${result.to_version ?? '—'}`,
        })
      } else {
        const capture =
          result.select_results_available && result.captured_select_count > 0
            ? ` · ${result.captured_select_count} fila(s) capturada(s)`
            : ''
        toast.success(
          'Rollback ejecutado',
          `Revertida(s) ${result.reverted_count}: ${result.from_version ?? '—'} → ${result.to_version ?? '—'}${capture}`,
        )
      }
    },
    onError: (error, options) => {
      if (
        !options.dryRun &&
        handleUncertainRun(error, toast, 'Sin respuesta del rollback', () =>
          invalidateAfterRun(queryClient),
        )
      ) {
        return
      }
      const apiError = toApiError(error)
      notifyMutationError(
        toast,
        error,
        'No se pudo revertir la migración',
        destructiveApprovalMessage(apiError.code, apiError.selfApprovalRule) ?? undefined,
      )
    },
  })
}

export function useStampMigration(dbId: number) {
  const queryClient = useQueryClient()
  const toast = useToast()
  return useMutation({
    meta: operationMeta('Marcando versión (stamp)', dbId),
    mutationFn: (options: StampOptions) => stampMigration(dbId, options),
    onSuccess: (status, { version, force, purge }) => {
      invalidateAfterRun(queryClient)
      // Se siembra la respuesta en la caché del estado: desde v25 el stamp devuelve el
      // `MigrationStatusOut` recalculado, así que el banner de contabilidad huérfana se apaga en
      // el mismo instante en que se resuelve, sin la ventana en la que la pantalla sigue
      // afirmando un bloqueo que ya no existe.
      queryClient.setQueryData(
        queryKeys.managedDatabases.migrationStatus(dbId),
        (previous: MigrationStatusOut | undefined) =>
          previous === undefined ? previous : { ...previous, ...status },
      )
      toast.success(
        'Versión marcada',
        `La BD quedó marcada en ${version} (sin ejecutar SQL${force ? ', forzado' : ''}${
          purge ? ', con la tabla de versión vaciada antes de escribir' : ''
        })`,
      )
    },
    onError: (error) => notifyMutationError(toast, error, 'No se pudo marcar la versión'),
  })
}

/** Plan de reconciliación con el flag de si la ejecución exigirá `force` (§9). */
export interface ReconcilePreview {
  plan: ReconcilePartialResult
  /** El dry-run sin `force` respondió 409: hay sentencias sin reverso; ejecutar exige `force`. */
  requiresForce: boolean
}

/**
 * Dry-run de `reconcile-partial` como query (mismo patrón que `useClonePreview`: un POST de
 * previsualización sin efectos). El backend valida `force` ANTES de `dry_run`: si hay sentencias
 * sin reverso responde 409 incluso en dry-run; en ese caso reintentamos automáticamente con
 * `force=true` SOLO para mostrar el plan completo — la decisión de ejecutar con force es del
 * usuario (`requiresForce`). `retry: false` porque el endpoint es 10/min y un preview con 409
 * ya consume dos llamadas.
 */
export function useReconcilePreview(dbId: number, version: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.managedDatabases.reconcilePreview(dbId, version),
    queryFn: async ({ signal }): Promise<ReconcilePreview> => {
      try {
        const plan = await reconcilePartial(dbId, { confirmVersion: version, dryRun: true }, signal)
        return { plan, requiresForce: false }
      } catch (error) {
        const apiError = toApiError(error)
        if (apiError.status === 409 && apiError.unreversibleStatements) {
          const plan = await reconcilePartial(
            dbId,
            { confirmVersion: version, dryRun: true, force: true },
            signal,
          )
          return { plan, requiresForce: true }
        }
        throw error
      }
    },
    enabled: enabled && version.length > 0,
    retry: false,
  })
}

/**
 * Ejecución real de `reconcile-partial` (§9): deshace las sentencias aplicadas de la migración
 * parcial (de mayor `seq` a menor). El resultado detallado lo pinta el diálogo; aquí solo el
 * toast resumen + invalidación (estado/historial cambian).
 */
export function useReconcilePartial(dbId: number) {
  const queryClient = useQueryClient()
  const toast = useToast()
  return useMutation({
    meta: operationMeta('Deshaciendo lo aplicado a medias', dbId, {
      ignoreWhen: (variables) => (variables as { dryRun?: boolean }).dryRun === true,
    }),
    mutationFn: (options: Omit<ReconcilePartialOptions, 'dryRun'>) =>
      reconcilePartial(dbId, { ...options, dryRun: false }),
    onSuccess: (result) => {
      invalidateAfterRun(queryClient)
      if (result.failed) {
        toast.error(
          'Reconciliación incompleta',
          `Deshechas ${result.undone_count ?? 0} de ${result.statements_to_undo} sentencia(s); revisá el detalle.`,
        )
      } else if (result.fully_reconciled) {
        toast.success(
          'Reconciliación completada',
          `Se deshicieron ${result.undone_count ?? 0} sentencia(s); la BD volvió a la versión anterior.`,
        )
      } else {
        toast.push({
          variant: 'warning',
          title: 'Reconciliación parcial',
          description: `Deshechas ${result.undone_count ?? 0} sentencia(s); quedan ${
            result.remaining_applied_statements ?? '—'
          } aplicadas sin reverso.`,
        })
      }
    },
    onError: (error) => {
      if (
        handleUncertainRun(error, toast, 'Sin respuesta de la reconciliación', () =>
          invalidateAfterRun(queryClient),
        )
      ) {
        return
      }
      notifyMutationError(toast, error, 'No se pudo reconciliar')
    },
  })
}

/**
 * Lectura de la captura de resultados de SELECT (api-reference-v9 §3.5, nuevo). Sin `retry`:
 * el endpoint tiene rate limit propio (20/min) y `items: []` con `200` ya es una respuesta
 * válida (nunca capturado o expirado/purgado, §4.6) — no hay nada que reintentar por 4xx/404.
 */
export function useSelectResults(dbId: number, version: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.managedDatabases.selectResults(dbId, version),
    queryFn: ({ signal }) => getSelectResults(dbId, version, signal),
    enabled: enabled && version.length > 0,
    retry: false,
  })
}

/**
 * Purga a demanda las filas capturadas (api-reference-v9 §3.6, nuevo). Idempotente e
 * irreversible; la confirmación de dos pasos la exige la UI (`ConfirmDialog`), no el backend.
 */
export function usePurgeSelectResults(dbId: number, version: string) {
  const queryClient = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: () => purgeSelectResults(dbId, version),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.managedDatabases.selectResults(dbId, version),
      })
      toast.success('Resultados capturados eliminados')
    },
    onError: (error) => notifyMutationError(toast, error, 'No se pudieron purgar los resultados'),
  })
}

/**
 * Comprobación del esquema real contra las sentencias de una versión. Es una MUTACIÓN y no un
 * query a propósito: abre conexión al motor, tiene rate limit y se dispara a mano; un query la
 * repetiría al reenfocar o al volver a la pantalla. El resultado queda en `mutation.data` y se
 * descarta (`reset`) cuando cambia la versión o el estado de la base.
 */
export function useVerifyMigrationRecovery(dbId: number) {
  return useMutation({
    meta: operationMeta('Comprobando el esquema real', dbId),
    mutationFn: (version: string) => verifyMigrationRecovery(dbId, version),
  })
}

/**
 * «Dar por hecha la sentencia N»: avanza el checkpoint sin ejecutarla. Invalida el prefijo
 * `managed-databases` (como el resto de acciones de la recuperación) para que el panel recalcule
 * el avance y las etapas. El error del servidor (409 con la razón) se muestra tal cual en la UI.
 */
export function useSkipRecoveryStatement(dbId: number) {
  const queryClient = useQueryClient()
  const toast = useToast()
  return useMutation({
    meta: operationMeta('Dando por hecha una sentencia', dbId),
    mutationFn: ({ version, statement }: { version: string; statement: number }) =>
      skipRecoveryStatement(dbId, version, statement),
    onSuccess: (result) => {
      invalidateAfterRun(queryClient)
      toast.success(
        'Sentencia dada por hecha',
        `El avance quedó en la sentencia ${result.last_statement_index} de ${result.total_statements}. Sigue «Reintentar apply (force)».`,
      )
    },
  })
}

/** «Dar la versión que falló por aplicada»: stamp verificado por el servidor. */
export function useMarkRecoveryApplied(dbId: number) {
  const queryClient = useQueryClient()
  const toast = useToast()
  return useMutation({
    meta: operationMeta('Dando la versión por aplicada', dbId),
    mutationFn: (version: string) => markRecoveryApplied(dbId, version),
    onSuccess: (_result, version) => {
      invalidateAfterRun(queryClient)
      toast.success('Versión dada por aplicada', `La BD quedó marcada en ${version}.`)
    },
  })
}

/**
 * Lista paginada de las bases del blueprint dentro de la recuperación. Se habilita SOLO al abrir la
 * pestaña que la muestra (`enabled`): el diagnóstico ya trae el resumen y las primeras, y esta
 * llamada es la que escala con el parque. `keepPreviousData` evita el parpadeo al paginar, filtrar
 * o escribir en el buscador (`q` tiene que llegar YA amortiguado, con `useDebouncedValue`).
 */
export function useRecoveryDatabases(dbId: number, params: QueryParams, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.managedDatabases.migrationRecoveryDatabases(dbId, params),
    queryFn: ({ signal }) => getRecoveryDatabases(dbId, params, signal),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  })
}
