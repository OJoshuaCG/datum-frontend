import type { BadgeTone } from '@/components/ui'
import type {
  RecoveryVerificationVerdict,
  RecoveryBlueprintDbState,
  RecoveryProgressState,
  RecoveryStatementKind,
} from '@/lib/contracts'

/**
 * Vocabulario de lo que el panel de recuperación pinta: UN mapa por enumeración, usado por las
 * tarjetas y por el texto plano. El estado nunca va solo en el color: cada uno trae su texto.
 */

export const STATEMENT_KIND_LABEL: Record<RecoveryStatementKind, string> = {
  column: 'columna',
  index: 'índice',
  table: 'tabla',
  view: 'vista',
  routine: 'rutina',
  trigger: 'trigger',
  constraint: 'restricción',
  data: 'datos',
  other: 'otro',
}

export interface ProgressStateSpec {
  label: string
  tone: BadgeTone
  /** Marca textual que acompaña al color, para que no dependa de él. */
  mark: string
}

export const PROGRESS_STATE_SPEC: Record<RecoveryProgressState, ProgressStateSpec> = {
  applied: { label: 'Aplicada', tone: 'success', mark: '✓' },
  failed_here: { label: 'Falló aquí', tone: 'error', mark: '✕' },
  pending: { label: 'Pendiente', tone: 'neutral', mark: '…' },
  unknown: { label: 'Sin avance guardado', tone: 'warning', mark: '?' },
}

export const BLUEPRINT_DB_STATE_SPEC: Record<
  RecoveryBlueprintDbState,
  { label: string; tone: BadgeTone }
> = {
  up_to_date: { label: 'Al día', tone: 'success' },
  behind: { label: 'Atrasada', tone: 'warning' },
  never_applied: { label: 'Sin aplicar', tone: 'neutral' },
  error: { label: 'Error', tone: 'error' },
}

/** Veredicto de la comprobación contra el esquema real: texto + tono (nunca solo color). */
export const VERIFICATION_SPEC: Record<
  RecoveryVerificationVerdict,
  { label: string; tone: BadgeTone; mark: string }
> = {
  present_same: { label: 'Coincide', tone: 'success', mark: '✓' },
  present_different: { label: 'Existe pero difiere', tone: 'warning', mark: '≠' },
  missing: { label: 'No existe', tone: 'neutral', mark: '∅' },
  not_verifiable: { label: 'No se pudo comprobar', tone: 'neutral', mark: '?' },
}

/** Por qué una sentencia es `not_verifiable` (códigos cerrados del backend). */
export const NOT_VERIFIABLE_REASON_TEXT: Record<string, string> = {
  unsupported_statement: 'El gateway no sabe comprobar este tipo de sentencia.',
  unsupported_engine: 'La comprobación solo existe para MySQL y MariaDB.',
  parse_error: 'No se pudo interpretar la sentencia.',
  schema_qualified: 'La sentencia nombra la base explícitamente y no se comprueba.',
}

/** Nombres de lo comparado, en lenguaje claro. */
export const COMPARED_FIELD_LABEL: Record<string, string> = {
  type: 'tipo',
  nullable: 'nulabilidad',
  default: 'valor por omisión',
  comment: 'comentario',
  collation: 'collation',
  columns: 'columnas',
  unique: 'unicidad',
  position: 'posición',
  indexes: 'índices',
  foreign_keys: 'claves foráneas',
  table_options: 'opciones de la tabla',
}

export function labelCompared(fields: readonly string[]): string {
  return fields.map((f) => COMPARED_FIELD_LABEL[f] ?? f).join(', ')
}

/** Filtros de la lista de bases: el orden en que se ofrecen (primero lo que pide atención) y su rótulo. */
export const DB_FILTER_OPTIONS: ReadonlyArray<{
  state: RecoveryBlueprintDbState | null
  label: string
}> = [
  { state: null, label: 'Todas' },
  { state: 'error', label: 'Con error' },
  { state: 'behind', label: 'Atrasadas' },
  { state: 'never_applied', label: 'Sin aplicar' },
  { state: 'up_to_date', label: 'Al día' },
]
