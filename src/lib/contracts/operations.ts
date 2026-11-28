import { z } from 'zod'

/**
 * Operaciones en segundo plano en curso: `GET /operations/active` (la barra de actividad global).
 *
 * Solo ESTADO: el backend nunca manda tokens, resultados ni errores crudos. `kind` y `status` son
 * vocabularios cerrados del backend; un valor desconocido degrada a un tipo neutro en vez de tirar la
 * respuesta entera, porque esta barra vive en el layout y no puede romper toda la app.
 */
export const OPERATION_KINDS = ['apply_all', 'clone', 'clone_batch', 'export', 'collation'] as const
export type OperationKind = (typeof OPERATION_KINDS)[number]

export const activeOperationSchema = z.object({
  kind: z.enum(OPERATION_KINDS),
  id: z.number().int(),
  status: z.enum(['pending', 'running']).catch('running'),
  phase: z.string().nullish(),
  done: z.number().int().nullish(),
  total: z.number().int().nullish(),
  failed: z.number().int().nullish(),
  started_at: z.string().nullish(),
  last_progress_at: z.string(),
  stalled: z.boolean().optional().default(false),
  cancel_requested: z.boolean().optional().default(false),
  created_by_username: z.string().nullish(),
  model_id: z.number().int().nullish(),
  model_name: z.string().nullish(),
  server_id: z.number().int().nullish(),
  database_name: z.string().nullish(),
  source_server_id: z.number().int().nullish(),
  source_database_name: z.string().nullish(),
  target_server_id: z.number().int().nullish(),
  target_database_name: z.string().nullish(),
  target_version: z.string().nullish(),
  batch_id: z.number().int().nullish(),
})
export type ActiveOperation = z.infer<typeof activeOperationSchema>

export const activeOperationsSchema = z.object({
  operations: z.array(activeOperationSchema).default([]),
  kinds_visible: z.array(z.enum(OPERATION_KINDS)).default([]),
})
export type ActiveOperations = z.infer<typeof activeOperationsSchema>
