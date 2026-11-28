import { useMutationState } from '@tanstack/react-query'

/**
 * Operaciones SÍNCRONAS sobre una base (apply, rollback, stamp, reconciliar, verificar…): no son jobs,
 * son una petición que bloquea hasta terminar, así que el backend no las puede listar. Se hacen
 * visibles desde el cliente con el `meta` de su mutación de TanStack Query.
 *
 * Sin un registro propio: TanStack ya sabe qué mutaciones están en vuelo (`useMutationState`), y
 * una mutación que termina, falla o se desmonta sale sola de la lista. Solo hace falta etiquetarla.
 */

export interface OperationMeta {
  /** Qué se está haciendo, en gerundio: «Aplicando migraciones». */
  label: string
  /** Base afectada (id del inventario) para nombrarla y llevar a su pantalla. */
  databaseId: number
  /** Pantalla donde se ve completa. */
  href: string
  /** Si la base solo se conoce al lanzar la mutación (sus variables), la resuelve aquí. */
  resolve?: (variables: unknown) => { databaseId: number; href: string } | null
  /** Si devuelve `true` para las variables de la mutación, NO es una operación real (p. ej. un dry run). */
  ignoreWhen?: (variables: unknown) => boolean
}

export interface PendingOperation {
  mutationId: number
  meta: OperationMeta
  submittedAt: number
}

/** `meta` de mutación para una operación síncrona sobre la base `databaseId`. */
export function operationMeta(
  label: string,
  databaseId: number,
  options: {
    href?: string
    ignoreWhen?: (variables: unknown) => boolean
    resolve?: OperationMeta['resolve']
  } = {},
): { operation: OperationMeta } {
  return {
    operation: {
      label,
      databaseId,
      href: options.href ?? `/managed-databases/${databaseId}/migrations`,
      ignoreWhen: options.ignoreWhen,
      resolve: options.resolve,
    },
  }
}

function isOperationMeta(value: unknown): value is { operation: OperationMeta } {
  return typeof value === 'object' && value !== null && 'operation' in value
}

/** Mutaciones etiquetadas que están en vuelo ahora mismo, más antiguas primero. */
export function usePendingOperations(): PendingOperation[] {
  const pending = useMutationState({
    filters: { status: 'pending' },
    select: (mutation): PendingOperation | null => {
      const meta = mutation.meta
      if (!isOperationMeta(meta)) return null
      if (meta.operation.ignoreWhen?.(mutation.state.variables)) return null
      const resolved = meta.operation.resolve?.(mutation.state.variables)
      return {
        mutationId: mutation.mutationId,
        meta: resolved ? { ...meta.operation, ...resolved } : meta.operation,
        submittedAt: mutation.state.submittedAt,
      }
    },
  })
  return pending.filter((op): op is PendingOperation => op !== null)
}
