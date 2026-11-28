import { fetchData } from '@/lib/api/client'
import { activeOperationsSchema, type ActiveOperations } from '@/lib/contracts'

/** `GET /operations/active` — operaciones en segundo plano en curso, solo de los tipos que ves. */
export function getActiveOperations(signal?: AbortSignal): Promise<ActiveOperations> {
  return fetchData('/operations/active', activeOperationsSchema, { signal })
}
