import type { BadgeTone } from '@/components/ui'
import type {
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
