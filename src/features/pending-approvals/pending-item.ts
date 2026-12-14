import type { PendingApproval } from '@/lib/contracts'

/** `migration_id` de un ítem de revisión o destructivo (viene en el `detail` de la lista). */
export function migrationIdOf(item: PendingApproval): number | null {
  const raw = item.detail.migration_id
  return typeof raw === 'number' && Number.isInteger(raw) ? raw : null
}
